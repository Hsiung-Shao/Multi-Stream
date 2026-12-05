// 後台回饋讀得到新表單的欄位：篩選、統計、清單與詳情、體驗分頁、總覽跳轉、建立已知問題帶入影響範圍
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, renderHook, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FeedbackRecord } from '../../src/features/admin/types';

type Op = { op: string; args: unknown[] };
let ops: Op[] = [];
let rows: Array<Record<string, unknown>> = [];
/** 只要筆數的查詢（head: true）回這個數字 */
let headCount = 0;

/** 假的 PostgREST builder：記錄呼叫的方法，await 時回 rows */
function builder() {
    const b: Record<string, unknown> = {};
    let head = false;
    for (const op of ['select', 'order', 'eq', 'neq', 'in', 'gte', 'lte', 'ilike', 'or', 'range']) {
        b[op] = (...args: unknown[]) => {
            ops.push({ op, args });
            if (op === 'select' && (args[1] as { head?: boolean } | undefined)?.head) head = true;
            return b;
        };
    }
    b.then = (resolve: (v: unknown) => void) => resolve(head ? { data: null, error: null, count: headCount } : { data: rows, error: null, count: rows.length });
    return b;
}

vi.mock('../../src/lib/supabase', () => ({
    getSupabase: async () => ({ from: () => builder(), auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } }),
}));
vi.mock('recharts', () => {
    const Stub = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
    return { BarChart: Stub, Bar: Stub, XAxis: Stub, YAxis: Stub, Tooltip: Stub, ResponsiveContainer: Stub, PieChart: Stub, Pie: Stub, Cell: Stub };
});

import { useFeedbacks, useFeedbackStats } from '../../src/features/admin/hooks/useFeedbacks';
import { OverviewTab } from '../../src/features/admin/components/OverviewTab';
import { RatingsTab } from '../../src/features/admin/components/RatingsTab';
import { FeedbackTab } from '../../src/features/admin/components/FeedbackTab';
import { FeedbackDetail } from '../../src/features/admin/components/FeedbackDetail';

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const wrap = (ui: ReactNode) => render(<>{ui}</>, { wrapper });

const record = (over: Partial<FeedbackRecord> = {}): FeedbackRecord => ({
    id: 'fb1', created_at: new Date().toISOString(), feedback_type: 'bug', content: '聊天室空白',
    source: null, usage_time: null, usage_duration: null, rating: null, nps_score: null, user_agent: null,
    screen_resolution: null, window_size: null, theme: null, app_version: null, status: 'unread', admin_notes: null,
    public_notice: false, ...over,
});

const bug = record({
    id: 'b1', area: 'chat', frequency: 'always', page: 'canvas', canvas_summary: 'twitch:2,youtube:1', public_notice: true,
    user_agent: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
    screen_resolution: '1536x864', window_size: '1536x730', theme: 'dark', app_version: '3.10.0',
});
const experience = record({
    id: 'e1', feedback_type: 'experience', content: '', rating: 4, source: 'friends', page: 'schedulePerson', user_id: 'u1',
    liked_areas: ['canvas', 'player'], stuck_areas: ['chat'],
});

beforeEach(() => {
    ops = [];
    rows = [];
    headCount = 0;
});
afterEach(() => localStorage.clear());

describe('篩選', () => {
    const run = async (filter: Parameters<typeof useFeedbacks>[0]) => {
        const { result } = renderHook(() => useFeedbacks(filter), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
    };

    it('地方：使用體驗勾在好用／卡住的也算', async () => {
        await run({ area: 'chat', page: 1, pageSize: 20 });
        expect(ops).toContainEqual({ op: 'or', args: ['area.eq.chat,liked_areas.cs.{chat},stuck_areas.cs.{chat}'] });
    });

    it('不認得的地方不會拼進查詢', async () => {
        await run({ area: 'x,id.neq.0' as never, page: 1, pageSize: 20 });
        expect(ops.some((o) => o.op === 'or')).toBe(false);
    });

    it('頻率、公開、未解決', async () => {
        await run({ frequency: 'once', publicNotice: false, status: 'open', page: 1, pageSize: 20 });
        expect(ops).toContainEqual({ op: 'eq', args: ['frequency', 'once'] });
        expect(ops).toContainEqual({ op: 'eq', args: ['public_notice', false] });
        expect(ops).toContainEqual({ op: 'in', args: ['status', ['unread', 'read', 'processing']] });
    });
});

describe('統計', () => {
    it('體驗筆數、有寫文字、來源、好用與卡住、未解決的問題回報', async () => {
        rows = [
            { ...bug },
            record({ id: 'b2', area: 'chat', status: 'processing' }),
            record({ id: 'b3', area: 'player', status: 'fixed' }),
            record({ id: 'b4', status: 'read' }),
            { ...experience },
            record({ id: 'e2', feedback_type: 'experience', content: '順', rating: 2, source: 'friends', stuck_areas: ['chat'] }),
            record({ id: 'o1', feedback_type: 'ui', source: 'google', nps_score: 9, rating: 5, status: 'archived' }),
        ] as unknown as Array<Record<string, unknown>>;
        headCount = 1;
        const { result } = renderHook(() => useFeedbackStats(), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        const s = result.current.data!;
        expect(s).toMatchObject({ experienceCount: 2, experienceWithText: 1, openBugs: 3, avgRating: 3.7, avgNps: 9 });
        expect(s.openBugsByArea).toEqual([{ area: 'chat', count: 2 }]);
        expect(s.sourceDist).toEqual([{ source: 'friends', count: 2 }, { source: 'google', count: 1 }]);
        expect(s.areaSentiment.find((x) => x.area === 'chat')).toEqual({ area: 'chat', liked: 0, stuck: 2 });
        expect(s.areaSentiment.find((x) => x.area === 'canvas')).toEqual({ area: 'canvas', liked: 1, stuck: 0 });
        // 統計不抓內文
        const columns = ops.filter((o) => o.op === 'select').map((o) => String(o.args[0]));
        expect(columns.some((c) => c === '*' || c.includes('content'))).toBe(false);
        expect(ops).toContainEqual({ op: 'neq', args: ['content', ''] });
    });

    it('總覽點「問題集中在哪」帶著篩選跳到回饋分頁', async () => {
        rows = [{ ...bug }, record({ id: 'b4' })] as unknown as Array<Record<string, unknown>>;
        const onOpen = vi.fn();
        wrap(<OverviewTab onOpenFeedback={onOpen} />);
        fireEvent.click(await screen.findByRole('button', { name: /聊天室/ }));
        expect(onOpen).toHaveBeenCalledWith({ feedbackType: 'bug', status: 'open', area: 'chat' });
        expect(screen.getByText(/另有 1 筆沒有選地方/)).toBeInTheDocument();
    });

    it('回饋分頁套用跳轉帶來的篩選', async () => {
        wrap(<FeedbackTab jump={{ seq: 1, filter: { feedbackType: 'bug', status: 'open', area: 'chat' } }} />);
        await waitFor(() => expect(ops).toContainEqual({ op: 'eq', args: ['feedback_type', 'bug'] }));
        expect(ops).toContainEqual({ op: 'in', args: ['status', ['unread', 'read', 'processing']] });
        expect(screen.getByRole('combobox', { name: '地方' })).toHaveTextContent('聊天室');
    });

    it('搜尋過後再跳轉：搜尋框清空，不會留著沒在用的字', async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const ui = (jump: { seq: number; filter: object } | null) => <QueryClientProvider client={client}><FeedbackTab jump={jump} /></QueryClientProvider>;
        const { rerender } = render(ui(null));
        fireEvent.change(screen.getByPlaceholderText('搜尋內容…'), { target: { value: 'foo' } });
        await waitFor(() => expect(ops).toContainEqual({ op: 'ilike', args: ['content', '%foo%'] }));
        ops = [];
        rerender(ui({ seq: 1, filter: { area: 'chat' } }));
        await waitFor(() => expect(ops.some((o) => o.op === 'or')).toBe(true));
        expect(screen.getByPlaceholderText('搜尋內容…')).toHaveValue('');
        expect(ops.some((o) => o.op === 'ilike')).toBe(false);
    });

    it('匿名使用者亂填的來源、主題、頁面不會讓後台壞掉', () => {
        const junk = record({ feedback_type: 'ui', source: '__proto__', usage_time: ['constructor'], usage_duration: '__proto__', theme: '__proto__', page: 'canvas' });
        wrap(<FeedbackDetail record={junk} open onClose={() => {}} />);
        expect(screen.getAllByText('__proto__').length).toBeGreaterThan(0);
        expect(screen.getByText('constructor')).toBeInTheDocument();
    });

    it('體驗分頁點地方只看那個地方，再點一次取消', async () => {
        rows = [{ ...experience }] as unknown as Array<Record<string, unknown>>;
        wrap(<RatingsTab />);
        const row = await screen.findByRole('button', { name: '聊天室：好用 0、卡住 1' });
        fireEvent.click(row);
        expect(row).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(ops).toContainEqual({ op: 'or', args: ['area.eq.chat,liked_areas.cs.{chat},stuck_areas.cs.{chat}'] }));
        fireEvent.click(row);
        expect(row).toHaveAttribute('aria-pressed', 'false');
    });
});

describe('清單與詳情', () => {
    it('清單：地方、頻率、公開、分數與好用卡住；沒文字有說明', async () => {
        rows = [{ ...bug }, { ...experience }] as unknown as Array<Record<string, unknown>>;
        wrap(<FeedbackTab />);
        const first = (await screen.findByText('聊天室空白')).closest('button')!;
        for (const text of ['回報問題', '聊天室', '每次都會', '公開', '畫布', 'v3.10.0']) expect(within(first).getByText(text)).toBeInTheDocument();
        const second = screen.getByText('（只給分數，沒寫文字）').closest('button')!;
        for (const text of ['使用體驗', '★ 4', '好用：畫布與版面、播放器', '卡住：聊天室', '開台週表']) expect(within(second).getByText(text)).toBeInTheDocument();
        expect(within(second).queryByText('公開')).toBeNull();
    });

    it('問題回報：分類、送出時的狀況、系統資訊；建立已知問題帶入地方', async () => {
        wrap(<FeedbackDetail record={bug} open onClose={() => {}} />);
        expect(screen.getByText('回報分類')).toBeInTheDocument();
        expect(screen.getByText('3 路直播（Twitch 2、YouTube 1）')).toBeInTheDocument();
        expect(screen.getByText('匿名')).toBeInTheDocument();
        expect(screen.getByText('Chrome 141・Windows')).toBeInTheDocument();
        expect(screen.getByText('螢幕 1536×864・視窗 1536×730')).toBeInTheDocument();
        expect(screen.getByText('深色・v3.10.0')).toBeInTheDocument();
        expect(screen.queryByText('問卷數據')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '建立公開的已知問題' }));
        await screen.findByText('新增已知問題');
        expect(screen.getByRole('button', { name: '聊天室' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: '播放器' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByLabelText('標題')).toHaveValue('');
        expect(screen.getByLabelText('站方回應')).toHaveValue('');
    });

    it('使用體驗：分數、來源、卡住的地方；沒文字不會公開', () => {
        wrap(<FeedbackDetail record={experience} open onClose={() => {}} />);
        expect(screen.getByText('★★★★☆')).toBeInTheDocument();
        expect(screen.getByText('朋友推薦')).toBeInTheDocument();
        expect(screen.getByText('卡住：聊天室')).toBeInTheDocument();
        expect(screen.getByText('已登入')).toBeInTheDocument();
        expect(screen.getByTestId('feedback-public-hint')).toHaveTextContent('沒有文字，這筆不會出現在 /status');
        expect(screen.getByText(/會帶入影響範圍「聊天室」/)).toBeInTheDocument();
    });

    it('有公開的使用體驗：提示分數不公開', () => {
        wrap(<FeedbackDetail record={{ ...experience, content: '很順', public_notice: true }} open onClose={() => {}} />);
        expect(screen.getByTestId('feedback-public-hint')).toHaveTextContent('分數和勾選的地方不公開');
    });

    it('舊表單資料照舊顯示問卷欄位', () => {
        wrap(<FeedbackDetail record={record({ feedback_type: 'ui', source: 'google', usage_time: ['evening'], usage_duration: 'oneMonth', rating: 5, nps_score: 8 })} open onClose={() => {}} />);
        expect(screen.getByText('UI/UX（舊表單）')).toBeInTheDocument();
        for (const text of ['問卷數據', 'Google', '晚上', '< 1 月', '8 / 10']) expect(screen.getByText(text)).toBeInTheDocument();
        expect(screen.queryByText('送出時的狀況')).toBeNull();
    });
});
