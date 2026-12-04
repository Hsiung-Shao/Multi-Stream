// 帳號區的兩步驟驗證（T1～T4、T6～T8）與帳號卡片文字；只 mock 外部 I/O：getSupabase 的假 client 與 fetch
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { mfa, client, getSupabase } = vi.hoisted(() => {
    const mfa = {
        listFactors: vi.fn(),
        enroll: vi.fn(),
        unenroll: vi.fn(async () => ({ data: {}, error: null })),
        challengeAndVerify: vi.fn(),
        getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null })),
    };
    const client = {
        auth: {
            mfa,
            getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok', user: { id: 'u1' } } }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
        rpc: vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) })),
    };
    return { mfa, client, getSupabase: vi.fn(async () => client) };
});
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));
vi.mock('../../../src/features/favorites/cloudSync/syncEngine', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../src/features/favorites/cloudSync/syncEngine')>()),
    syncNow: vi.fn(async () => true),
}));

import { AccountSection } from '../../../src/features/auth/AccountSection';
import { useAuthStore } from '../../../src/features/auth/authStore';
import { useSyncStatus, syncNow } from '../../../src/features/favorites/cloudSync/syncEngine';

const t = (key: string, o: Record<string, unknown> = {}) => String(i18n.t(key, { ns: 'common', ...o }));
const CODES = ['AAAAA-BBBBB', 'CCCCC-DDDDD'];
let server: { enabled: boolean; codesLeft: number; mfaRequired?: boolean; post: (b: Record<string, unknown>) => Response };
let posts: Record<string, unknown>[];
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    posts = [];
    server = { enabled: false, codesLeft: 0, post: () => json({ ok: true, codes: CODES }) };
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
            const body = JSON.parse(String(init.body));
            posts.push(body);
            return server.post(body);
        }
        return server.mfaRequired ? json({ ok: false, error: 'mfa_required' }, 403) : json({ ok: true, enabled: server.enabled, codesLeft: server.codesLeft });
    }));
    mfa.listFactors.mockReset().mockResolvedValue({ data: { all: [], totp: [] }, error: null });
    mfa.enroll.mockReset().mockResolvedValue({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'SECRET234' } }, error: null });
    mfa.challengeAndVerify.mockReset().mockResolvedValue({ data: {}, error: null });
    mfa.unenroll.mockClear();
    vi.mocked(syncNow).mockClear();
    useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['email', 'twitch', 'google'] }, signInError: null });
    useSyncStatus.setState({ state: 'ok' });
});
afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState({ status: 'anon', user: null, signInError: null });
    useSyncStatus.setState({ state: 'idle' });
});

const startEnroll = async () => {
    render(<AccountSection />);
    fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_enable') }));
    await screen.findByText('SECRET234');
};
const enterCode = (code: string) => {
    fireEvent.change(screen.getByLabelText(t('auth.mfa_code')), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: t('auth.mfa_verify') }));
};

describe('啟用', () => {
    it('T1 掃碼後輸入正確的碼：顯示備援碼，按完成後變成已啟用', async () => {
        await startEnroll();
        expect(screen.getByRole('img', { name: t('auth.tfa_qr_alt') })).toBeTruthy();
        server.enabled = true;
        server.codesLeft = 8;
        enterCode('123456');
        expect(await screen.findByText(CODES[0])).toBeTruthy();
        expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
        expect(posts).toEqual([{ action: 'codes' }]);
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_codes_saved') }));
        expect(await screen.findByText(t('auth.tfa_on', { count: 8 }))).toBeTruthy();
        expect(screen.queryByText(CODES[0])).toBeNull();
    });
    it('T2 碼錯：顯示錯誤、沒有備援碼、可以再輸入', async () => {
        await startEnroll();
        mfa.challengeAndVerify.mockResolvedValueOnce({ data: null, error: { message: 'bad' } });
        enterCode('000000');
        expect(await screen.findByText(t('auth.mfa_failed'))).toBeTruthy();
        expect(posts).toEqual([]);
        enterCode('123456');
        expect(await screen.findByText(CODES[0])).toBeTruthy();
    });
    it('確認中與產生備援碼時都不能取消（否則會刪掉剛啟用的驗證器）', async () => {
        await startEnroll();
        let finish: (v: unknown) => void = () => {};
        mfa.challengeAndVerify.mockReturnValueOnce(new Promise(r => { finish = r; }));
        enterCode('123456');
        await waitFor(() => expect((screen.getByRole('button', { name: t('auth.cancel') }) as HTMLButtonElement).disabled).toBe(true));
        let sendCodes: (r: Response) => void = () => {};
        const normal = fetch;
        vi.stubGlobal('fetch', vi.fn((u: string, i?: RequestInit) => i?.method === 'POST' ? new Promise<Response>(r => { sendCodes = r; }) : normal(u, i)));
        finish({ data: {}, error: null });
        await waitFor(() => expect(screen.queryByRole('button', { name: t('auth.cancel') })).toBeNull());
        server.enabled = true;
        await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(c => c[1]?.method === 'POST')).toBe(true));
        sendCodes(json({ ok: true, codes: CODES }));
        expect(await screen.findByText(CODES[0])).toBeTruthy();
        expect(mfa.unenroll).not.toHaveBeenCalled();
    });
    it('取消後重新查狀態：上次確認其實成功時顯示要先驗證', async () => {
        await startEnroll();
        server.mfaRequired = true;
        fireEvent.click(screen.getByRole('button', { name: t('auth.cancel') }));
        expect(await screen.findByText(t('auth.tfa_locked'))).toBeTruthy();
    });
    it('換成另一個帳號：不留上一個帳號的備援碼', async () => {
        await startEnroll();
        enterCode('123456');
        await screen.findByText(CODES[0]);
        act(() => useAuthStore.setState({ user: { id: 'u2', displayName: 'Bob', providers: ['twitch'] } }));
        await waitFor(() => expect(screen.queryByText(CODES[0])).toBeNull());
    });
    it('T2 中途取消：丟掉未完成的驗證器、回到未啟用', async () => {
        await startEnroll();
        fireEvent.click(screen.getByRole('button', { name: t('auth.cancel') }));
        expect(await screen.findByRole('button', { name: t('auth.tfa_enable') })).toBeTruthy();
        expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f1' });
    });
    it('T2 上次沒完成的驗證器先清掉再重新開始，不動已驗證的', async () => {
        mfa.listFactors.mockResolvedValue({ data: { all: [{ id: 'old', factor_type: 'totp', status: 'unverified' }, { id: 'keep', factor_type: 'totp', status: 'verified' }], totp: [] }, error: null });
        await startEnroll();
        expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'old' }]]);
    });
    it('已啟用但備援碼沒產生成功：提示可以再產生', async () => {
        await startEnroll();
        server.enabled = true;
        server.post = () => json({ ok: false }, 502);
        enterCode('123456');
        expect(await screen.findByText(t('auth.tfa_codes_failed'))).toBeTruthy();
        expect(await screen.findByRole('button', { name: t('auth.tfa_codes_new') })).toBeTruthy();
    });
    it('查不到狀態：顯示錯誤，不顯示啟用鈕', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({}, 502)));
        render(<AccountSection />);
        expect(await screen.findByText(t('auth.tfa_load_failed'))).toBeTruthy();
        expect(screen.queryByRole('button', { name: t('auth.tfa_enable') })).toBeNull();
    });
});

describe('停用', () => {
    it('T4 確認後停用，回到未啟用', async () => {
        server.enabled = true;
        server.codesLeft = 8;
        render(<AccountSection />);
        fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_disable') }));
        server.post = () => { server.enabled = false; return json({ ok: true }); };
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.tfa_disable') }));
        expect(await screen.findByRole('button', { name: t('auth.tfa_enable') })).toBeTruthy();
        expect(posts).toEqual([{ action: 'disable' }]);
    });
    it('失敗時顯示錯誤、維持已啟用', async () => {
        server.enabled = true;
        server.post = () => json({ ok: false }, 502);
        render(<AccountSection />);
        fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_disable') }));
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.tfa_disable') }));
        expect(await screen.findByText(t('auth.tfa_failed'))).toBeTruthy();
        expect(screen.getByRole('button', { name: t('auth.tfa_disable') })).toBeTruthy();
    });
});

describe('登入後還沒輸入驗證碼', () => {
    beforeEach(() => useSyncStatus.setState({ state: 'needs_mfa' }));
    const recover = async (code: string) => {
        render(<AccountSection />);
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_use_backup') }));
        fireEvent.change(await screen.findByLabelText(t('auth.tfa_backup_code')), { target: { value: code } });
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_recover') }));
    };
    it('T3 不查狀態、不顯示啟用或停用，只提示先驗證', () => {
        render(<AccountSection />);
        expect(screen.getByText(t('auth.tfa_locked'))).toBeTruthy();
        expect(screen.queryByRole('button', { name: t('auth.tfa_enable') })).toBeNull();
        expect(fetch).not.toHaveBeenCalled();
    });
    it('T6 備援碼正確：送出救回並立刻重新同步', async () => {
        server.post = () => json({ ok: true });
        await recover('aaaaa-bbbbb');
        await waitFor(() => expect(syncNow).toHaveBeenCalledTimes(1));
        expect(posts).toEqual([{ action: 'recover', code: 'aaaaa-bbbbb' }]);
    });
    it.each([
        ['碼錯', 400, 'invalid_code', 'auth.tfa_backup_wrong'],
        ['次數用完', 429, 'rate_limited', 'auth.tfa_backup_limited'],
        ['服務不可用', 503, 'unavailable', 'auth.tfa_failed'],
    ])('T7 %s：顯示對應訊息，不同步', async (_n, status, error, key) => {
        server.post = () => json({ ok: false, error }, status);
        await recover('AAAAA-BBBBB');
        expect(await screen.findByText(t(key))).toBeTruthy();
        expect(syncNow).not.toHaveBeenCalled();
    });
    it('T6 已經不需要驗證（別處解除了）：直接重新同步', async () => {
        server.post = () => json({ ok: false, error: 'not_needed' }, 409);
        await recover('AAAAA-BBBBB');
        await waitFor(() => expect(syncNow).toHaveBeenCalledTimes(1));
    });
});

it('伺服器說要先驗證（畫面還不知道）：重新檢查，讓驗證碼輸入框出現', async () => {
    server.mfaRequired = true;
    render(<AccountSection />);
    await waitFor(() => expect(syncNow).toHaveBeenCalled());
});

describe('帳號卡片', () => {
    it('登入方式顯示平台名稱，不含 email', async () => {
        render(<AccountSection />);
        expect(screen.getByText(t('auth.signed_in_via', { providers: 'Twitch / Google' }))).toBeTruthy();
    });
    it('只剩一種登入方式時說明不能解除', () => {
        useAuthStore.setState({ user: { id: 'u1', displayName: 'Jane', providers: ['email', 'twitch'] } });
        render(<AccountSection />);
        expect(screen.getByText(t('auth.unlink_last'))).toBeTruthy();
    });
    it.each([['provider_email_needs_verification', 'auth.sign_in_failed'], ['unexpected_failure', 'auth.sign_in_failed_autolink']])('登入失敗 %s 顯示 %s', (code, key) => {
        useAuthStore.setState({ status: 'anon', user: null, signInError: code });
        render(<AccountSection />);
        expect(screen.getByRole('alert').textContent).toBe(t(key));
    });
    it('刪除帳號：處理中不能重複按', async () => {
        server.post = () => json({});
        let done: (r: Response) => void = () => {};
        vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/delete') ? new Promise<Response>(r => { done = r; }) : Promise.resolve(json({ ok: true, enabled: false, codesLeft: 0 }))));
        render(<AccountSection />);
        fireEvent.click(screen.getByRole('button', { name: t('auth.delete_account') }));
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.delete_account') }));
        const busy = await screen.findByRole('button', { name: t('auth.deleting') }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(c => String(c[0]).includes('/delete'))).toBe(true));
        done(json({}, 502));
        expect(await screen.findByText(t('auth.delete_failed'))).toBeTruthy();
    });
});
