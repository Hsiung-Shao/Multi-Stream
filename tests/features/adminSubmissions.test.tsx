// 後台「投稿審核」「資料回報」分頁：列表、團體標示與核准送出的覆蓋欄位（既有團體／新團體）、駁回、回報狀態更新、錯誤訊息
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ContributionsTab } from '../../src/features/admin/components/ContributionsTab';
import { ReportsTab } from '../../src/features/admin/components/ReportsTab';
import { resetRestConfigCache } from '../../src/features/schedule/restClient';

vi.mock('../../src/lib/supabase', () => ({
    getSupabase: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } }),
}));

type Call = { url: string; method: string; body: unknown };
let calls: Call[] = [];
let respond: (url: string, method: string) => Response;
/** vtuber_groups 查詢的回應（null＝讀取失敗） */
let groups: { name: string; kind: string; nationality: string | null }[] | null;
/** 設定後，團體清單等它 resolve 才回 */
let groupsGate: Promise<void> | null;

const contribution = {
    id: '11111111-1111-4111-8111-111111111111',
    action: 'add',
    status: 'pending',
    payload: { name: '新人', youtube_channel_id: 'UC' + 'a'.repeat(22), channel_title: '新人 Ch.', nationality: 'HK', affiliation_type: 'agency', group_name: '某公司', avatar_url: 'https://yt3.googleusercontent.com/a' },
    submitted_by: 'anon:abcd',
    submitter_contact: null,
    source_urls: ['https://x.com/a/status/1'],
    source_note: null,
    auto_check: { channel_title: '新人 Ch.', name_matches_title: true, avatar_is_channel_avatar: false },
    reviewer_notes: null,
    reviewed_at: null,
    created_at: '2026-10-01T00:00:00Z',
    youtube_channel_id: 'UC' + 'a'.repeat(22),
    target_vtuber_id: null,
};

const report = {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'vtuber_info',
    reasons: ['nationality'],
    vtuber_id: 'v1',
    group_id: null,
    stream_platform: null,
    stream_external_id: null,
    description: '其實是港V',
    source_urls: [],
    contact: null,
    page_url: '/schedule/a',
    status: 'open',
    admin_notes: null,
    resolved_at: null,
    created_at: '2026-10-01T00:00:00Z',
    vtuber: { name: '台一', slug: 'taione' },
    group: null,
};

const COMPANY = { name: '某公司', kind: 'agency', nationality: 'TW', parent_id: null };

beforeEach(() => {
    calls = [];
    groups = [COMPANY];
    groupsGate = null;
    resetRestConfigCache();
    // jsdom 缺的 Pointer／scrollIntoView，Radix Select 開啟時會用到
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
    respond = (url, method) => {
        if (url.startsWith('/api/admin/contributions') && method === 'GET') return new Response(JSON.stringify({ ok: true, contributions: [contribution] }));
        if (url.startsWith('/api/admin/reports') && method === 'GET') return new Response(JSON.stringify({ ok: true, reports: [report] }));
        if (url.includes('action=approve')) return new Response(JSON.stringify({ ok: true, result: { vtuber_id: 'v9', slug: 'newbie' } }));
        return new Response(JSON.stringify({ ok: true }));
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
        if (url.startsWith('/api/supabase-config')) return new Response(JSON.stringify({ url: 'https://db.example.co', anonKey: 'anon' }));
        if (url.includes('/rest/v1/vtuber_groups')) {
            await groupsGate;
            return groups ? new Response(JSON.stringify(groups)) : new Response('{}', { status: 500 });
        }
        return respond(url, method);
    }));
});
afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
});

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

describe('投稿審核', () => {
    it('顯示投稿與自動檢查提醒；核准送出既有團體名稱與帶 token', async () => {
        wrap(<ContributionsTab />);
        expect(await screen.findByText('新人')).toBeTruthy();
        expect(screen.getByText('頭像不是頻道頭像')).toBeTruthy();
        // 台灣以外又沒附證據：提醒人工確認
        expect(screen.getByText('沒有證據連結，需人工確認')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /核准/ }));
        await waitFor(() => expect(calls.some((c) => c.url.includes('action=approve'))).toBe(true));
        const call = calls.find((c) => c.url.includes('action=approve'))!;
        const overrides = (call.body as { overrides: Record<string, unknown> }).overrides;
        expect(overrides).toMatchObject({ name: '新人', nationality: 'HK', affiliation_type: 'agency', group_name: '某公司' });
        expect(overrides.new_group).toBeUndefined();
        expect(await screen.findByText('/schedule/newbie')).toBeTruthy();
    });

    /** 投稿列表回一筆（可改 payload、status），核准回 approveReply */
    const serve = (over: { payload?: Record<string, unknown>; status?: string } = {}, approveReply?: () => Response) => {
        const row = { ...contribution, status: over.status ?? 'pending', payload: { ...contribution.payload, ...over.payload } };
        const fallback = respond;
        respond = (url, method) => {
            if (url.startsWith('/api/admin/contributions') && method === 'GET') return new Response(JSON.stringify({ ok: true, contributions: [row] }));
            if (url.includes('action=approve') && approveReply) return approveReply();
            return fallback(url, method);
        };
    };
    const approveButton = () => screen.getByRole('button', { name: /核准/ }) as HTMLButtonElement;
    const approvedOverrides = async () => {
        await waitFor(() => expect(calls.some((c) => c.url.includes('action=approve'))).toBe(true));
        return (calls.find((c) => c.url.includes('action=approve'))!.body as { overrides: Record<string, unknown> }).overrides;
    };
    const choose = async (label: string, option: string) => {
        fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'ArrowDown' });
        fireEvent.click(await screen.findByRole('option', { name: option }));
    };
    const rename = (value: string) => fireEvent.change(screen.getByLabelText('團體名稱'), { target: { value } });
    const groupQueries = () => calls.filter((c) => c.url.includes('/rest/v1/vtuber_groups'));

    it('既有團體：有標示、沒有建立欄位；改名稱後標示跟著更新', async () => {
        wrap(<ContributionsTab />);
        expect(await screen.findByText('既有團體')).toBeTruthy();
        expect(screen.queryByRole('combobox', { name: '團體地區' })).toBeNull();
        rename('全新公司');
        expect(screen.getByText('新團體')).toBeTruthy();
        expect(screen.queryByText('既有團體')).toBeNull();
        rename(' 某公司 ');
        expect(screen.getByText('既有團體')).toBeTruthy();
    });

    it('新團體：顯示團體連結；地區未選不能核准；選了才送 new_group，VTuber 地區不變', async () => {
        groups = [];
        serve({ payload: { group_url: 'https://x.com/newco' } });
        wrap(<ContributionsTab />);
        expect(await screen.findByText('新團體')).toBeTruthy();
        expect(screen.getByRole('link', { name: /團體連結/ }).getAttribute('href')).toBe('https://x.com/newco');
        expect(screen.getByRole('combobox', { name: '團體類型' }).textContent).toContain('企業勢');
        expect(screen.getByRole('combobox', { name: '團體地區' }).textContent).toContain('未選擇');
        expect(approveButton().disabled).toBe(true);
        expect(screen.getByText('請先選團體地區')).toBeTruthy();

        await choose('團體地區', '團體地區：JP');
        expect(approveButton().disabled).toBe(false);
        fireEvent.click(approveButton());
        const overrides = await approvedOverrides();
        expect(overrides.new_group).toEqual({ name: '某公司', kind: 'agency', nationality: 'JP' });
        expect(overrides.nationality).toBe('HK');
        expect(overrides.group_name).toBeUndefined();
    });

    it('新團體的類型預設跟所屬類型，可改成未查證', async () => {
        groups = [];
        serve({ payload: { affiliation_type: 'circle' } });
        wrap(<ContributionsTab />);
        await screen.findByText('新團體');
        expect(screen.getByRole('combobox', { name: '團體類型' }).textContent).toContain('社團');
        await choose('團體類型', '團體類型：未查證');
        await choose('團體地區', '團體地區：TW');
        fireEvent.click(approveButton());
        const overrides = await approvedOverrides();
        expect(overrides.new_group).toEqual({ name: '某公司', kind: 'unverified', nationality: 'TW' });
        expect(overrides.affiliation_type).toBe('circle');
    });

    it('點相近的既有團體就改用，核准送 group_name', async () => {
        groups = [{ name: '某公司（ABC）', kind: 'agency', nationality: 'JP', parent_id: null }];
        wrap(<ContributionsTab />);
        await screen.findByText('新團體');
        fireEvent.click(screen.getByRole('button', { name: '某公司（ABC）' }));
        expect(screen.getByText('既有團體')).toBeTruthy();
        expect(screen.queryByRole('combobox', { name: '團體地區' })).toBeNull();
        fireEvent.click(approveButton());
        const overrides = await approvedOverrides();
        expect(overrides.group_name).toBe('某公司（ABC）');
        expect(overrides.new_group).toBeUndefined();
    });

    it('清單讀取中：顯示讀取中、不能核准、不下判斷', async () => {
        let release = () => {};
        groupsGate = new Promise<void>((resolve) => (release = resolve));
        wrap(<ContributionsTab />);
        await screen.findByText('新人');
        expect(screen.getByText('團體清單讀取中，讀完才能核准')).toBeTruthy();
        expect(approveButton().disabled).toBe(true);
        expect(screen.queryByText('新團體')).toBeNull();
        release();
        expect(await screen.findByText('既有團體')).toBeTruthy();
        expect(approveButton().disabled).toBe(false);
    });

    it('清單讀不到：明講，選「既有團體」送 group_name', async () => {
        groups = null;
        wrap(<ContributionsTab />);
        expect(await screen.findByText('讀不到團體清單，請自己確認後選擇')).toBeTruthy();
        expect(approveButton().disabled).toBe(true);
        fireEvent.click(screen.getByRole('radio', { name: '既有團體' }));
        fireEvent.click(approveButton());
        const overrides = await approvedOverrides();
        expect(overrides.group_name).toBe('某公司');
        expect(overrides.new_group).toBeUndefined();
    });

    it('清單讀不到：選「新團體」要再選地區；後端回 group_exists 時顯示可讀訊息', async () => {
        groups = null;
        serve({}, () => new Response(JSON.stringify({ ok: false, error: 'group_exists' }), { status: 409 }));
        wrap(<ContributionsTab />);
        await screen.findByText('讀不到團體清單，請自己確認後選擇');
        fireEvent.click(screen.getByRole('radio', { name: '新團體' }));
        expect(approveButton().disabled).toBe(true);
        await choose('團體地區', '團體地區：JP');
        fireEvent.click(approveButton());
        expect(await screen.findByText(/已有同名團體/)).toBeTruthy();
        const overrides = await approvedOverrides();
        expect(overrides.new_group).toEqual({ name: '某公司', kind: 'agency', nationality: 'JP' });
        expect(overrides.group_name).toBeUndefined();
    });

    it('核准後重查團體清單（剛建的團體，下一筆要標成既有）', async () => {
        wrap(<ContributionsTab />);
        await screen.findByText('既有團體');
        expect(groupQueries()).toHaveLength(1);
        fireEvent.click(approveButton());
        await waitFor(() => expect(groupQueries()).toHaveLength(2));
    });

    it('核准後清單重查失敗：不再用舊清單下判斷，審核者可以自己選「既有團體」', async () => {
        groups = [];
        serve({}, () => new Response(JSON.stringify({ ok: false, error: 'group_exists' }), { status: 409 }));
        wrap(<ContributionsTab />);
        await screen.findByText('新團體');
        await choose('團體地區', '團體地區：JP');
        groups = null;
        fireEvent.click(approveButton());
        expect(await screen.findByText(/已有同名團體/)).toBeTruthy();
        expect(await screen.findByText('讀不到團體清單，請自己確認後選擇')).toBeTruthy();
        fireEvent.click(screen.getByRole('radio', { name: '既有團體' }));
        expect(approveButton().disabled).toBe(false);
    });

    it('清單讀不到、已自己選好：重查還沒回來時選項不消失，仍可核准', async () => {
        groups = null;
        serve({}, () => new Response(JSON.stringify({ ok: false, error: 'approve_failed' }), { status: 500 }));
        wrap(<ContributionsTab />);
        await screen.findByText('讀不到團體清單，請自己確認後選擇');
        fireEvent.click(screen.getByRole('radio', { name: '既有團體' }));
        groupsGate = new Promise(() => {});
        fireEvent.click(approveButton());
        await waitFor(() => expect(groupQueries()).toHaveLength(2));
        expect(await screen.findByText(/核准失敗/)).toBeTruthy();
        expect(screen.getByRole('radio', { name: '既有團體' })).toBeTruthy();
        expect(approveButton().disabled).toBe(false);
    });

    it('投稿夾帶 group_id：以畫面上的團體名稱為準，核准時清掉它', async () => {
        serve({ payload: { group_id: '99999999-9999-4999-8999-999999999999' } });
        wrap(<ContributionsTab />);
        await screen.findByText('既有團體');
        fireEvent.click(approveButton());
        expect(await approvedOverrides()).toMatchObject({ group_name: '某公司', group_id: '' });
    });

    it('企業勢但團體名稱空白：不能核准', async () => {
        wrap(<ContributionsTab />);
        await screen.findByText('既有團體');
        fireEvent.change(screen.getByLabelText('團體名稱'), { target: { value: '  ' } });
        expect(approveButton().disabled).toBe(true);
        expect(screen.getByText('請填團體名稱，或把所屬改成個人勢')).toBeTruthy();
    });

    it('個人勢：不標示團體，核准不帶團體欄位', async () => {
        serve({ payload: { affiliation_type: 'personal', group_name: null } });
        wrap(<ContributionsTab />);
        await screen.findByText('新人');
        await waitFor(() => expect(groupQueries()).toHaveLength(1));
        expect(screen.queryByText('新團體')).toBeNull();
        expect(screen.queryByText('既有團體')).toBeNull();
        fireEvent.click(approveButton());
        const overrides = await approvedOverrides();
        expect(overrides.group_name).toBeUndefined();
        expect(overrides.new_group).toBeUndefined();
    });

    it.each(['approved', 'rejected'])('%s 的卡片不標示新／既有、沒有建立欄位', async (status) => {
        groups = [];
        serve({ status, payload: { group_url: 'https://x.com/newco' } });
        wrap(<ContributionsTab />);
        await screen.findByText('新人');
        await waitFor(() => expect(groupQueries()).toHaveLength(1));
        // 連結是投稿內容，審完仍看得到
        expect(await screen.findByRole('link', { name: /團體連結/ })).toBeTruthy();
        expect(screen.queryByText('新團體')).toBeNull();
        expect(screen.queryByRole('combobox', { name: '團體地區' })).toBeNull();
    });

    it('駁回帶備註', async () => {
        wrap(<ContributionsTab />);
        await screen.findByText('新人');
        fireEvent.change(screen.getByPlaceholderText('審核備註（選填）'), { target: { value: '不是 VTuber' } });
        fireEvent.click(screen.getByRole('button', { name: /駁回/ }));
        await waitFor(() => expect(calls.find((c) => c.url.includes('action=reject'))?.body).toEqual({ notes: '不是 VTuber' }));
    });

    it('請求帶登入權杖，不再帶 X-Admin-Token', async () => {
        wrap(<ContributionsTab />);
        await screen.findByText('新人');
        const headers = vi.mocked(fetch).mock.calls.find(([u]) => String(u).startsWith('/api/admin/'))![1]?.headers as Record<string, string>;
        expect(headers.Authorization).toBe('Bearer tok');
        expect(headers['X-Admin-Token']).toBeUndefined();
    });

    it.each([
        [401, 'unauthorized', /登入已失效/],
        [403, 'mfa_required', /需要兩步驟驗證/],
        [403, 'forbidden', /不是管理者/],
    ])('%s %s：顯示可讀訊息，沒有密鑰輸入列', async (status, error, message) => {
        respond = () => new Response(JSON.stringify({ ok: false, error }), { status });
        wrap(<ContributionsTab />);
        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.queryByLabelText('Admin API Token')).toBeNull();
    });
});

describe('資料回報', () => {
    it('列出回報與對象；改狀態後儲存', async () => {
        wrap(<ReportsTab />);
        expect(await screen.findByText('其實是港V')).toBeTruthy();
        expect(screen.getByText('台一')).toBeTruthy();
        fireEvent.change(screen.getByPlaceholderText('處理備註'), { target: { value: '已改成 HK' } });
        fireEvent.click(screen.getByRole('button', { name: /儲存/ }));
        await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ status: 'open', admin_notes: '已改成 HK' }));
    });
});

describe('資料回報：補充資料套用', () => {
    const infoReport = {
        ...report,
        id: '33333333-3333-4333-8333-333333333333',
        reasons: ['add_info'],
        description: null,
        suggested: { x: 'https://x.com/ksp', youtube: '@ksp_ch', twitch: 'ksp' },
        vtuber: { name: 'KSP', slug: 'ksp', x_url: null, facebook_url: null, instagram_url: null, bio: null, youtube_channel_id: 'UC' + 'b'.repeat(22), twitch_channel_id: null },
    };

    it('列出目前值與建議值；已有 YouTube 預設不勾；套用只送勾選的欄位（含修改後的值）', async () => {
        respond = (url, method) => {
            if (url.startsWith('/api/admin/reports') && method === 'GET') return new Response(JSON.stringify({ ok: true, reports: [infoReport] }));
            return new Response(JSON.stringify({ ok: true, result: { slug: 'ksp', applied: ['x_url', 'twitch'] } }));
        };
        wrap(<ReportsTab />);
        expect(await screen.findByText('補充資料', { selector: 'h3' })).toBeTruthy();
        expect(screen.getByText('已有，只能補缺')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: '套用 YouTube' }).getAttribute('aria-checked')).toBe('false');
        expect(screen.getByRole('checkbox', { name: '套用 X' }).getAttribute('aria-checked')).toBe('true');
        fireEvent.change(screen.getByLabelText('Twitch 建議值'), { target: { value: 'ksp_tw' } });
        fireEvent.change(screen.getByPlaceholderText('處理備註'), { target: { value: '已補' } });
        fireEvent.click(screen.getByRole('button', { name: /套用並標記已修正/ }));
        await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
        const call = calls.find((c) => c.method === 'POST')!;
        expect(call.url).toBe(`/api/admin/reports?id=${infoReport.id}&action=apply`);
        expect(call.body).toEqual({ fields: { x: 'https://x.com/ksp', twitch: 'ksp_tw' }, admin_notes: '已補' });
    });

    it('套用後回報變已修正：卡片重新掛載，狀態選單跟著變，不能誤按儲存改回未處理', async () => {
        let resolved = false;
        respond = (url, method) => {
            if (url.startsWith('/api/admin/reports') && method === 'GET') {
                return new Response(JSON.stringify({ ok: true, reports: [{ ...infoReport, status: resolved ? 'resolved' : 'open' }] }));
            }
            resolved = true;
            return new Response(JSON.stringify({ ok: true, result: { slug: 'ksp', applied: ['x_url'] } }));
        };
        wrap(<ReportsTab />);
        fireEvent.click(await screen.findByRole('button', { name: /套用並標記已修正/ }));
        await waitFor(() => expect(screen.queryByRole('button', { name: /套用並標記已修正/ })).toBeNull());
        expect((screen.getByRole('button', { name: /儲存/ }) as HTMLButtonElement).disabled).toBe(true);
        // 最後一個下拉是卡片上的狀態（前兩個是列表篩選）
        expect(screen.getAllByRole('combobox').at(-1)!.textContent).toContain('已修正');
    });

    it('套用失敗顯示錯誤碼的中文說明', async () => {
        respond = (url, method) => {
            if (url.startsWith('/api/admin/reports') && method === 'GET') return new Response(JSON.stringify({ ok: true, reports: [infoReport] }));
            return new Response(JSON.stringify({ ok: false, error: 'twitch_exists' }), { status: 409 });
        };
        wrap(<ReportsTab />);
        fireEvent.click(await screen.findByRole('button', { name: /套用並標記已修正/ }));
        expect(await screen.findByText('這個 Twitch 帳號已經屬於站上另一位 VTuber')).toBeTruthy();
    });
});
