// 2026-12 資安稽核修正：
//   M1 公告結果端點（降載）、M2 搜尋頻道（來源檢查／限流／快取）、M3 頻道頁 handle 驗證與共用表寫入條件、
//   L1 頻道查詢限流、L2 意見回饋來源檢查與配額、L6 錯誤回應不外洩 error.message
// 只 mock 外部 I/O（fetch、KV、Cache API）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestGet as resultsGet, resetResultsMemo } from '../../functions/api/announcements/[id]/results.js';
// @ts-expect-error 同上
import { onRequestGet as searchGet } from '../../functions/api/youtube/search-channels.js';
// @ts-expect-error 同上
import { onRequestGet as channelPageGet } from '../../functions/api/youtube-channel-page.js';
// @ts-expect-error 同上
import { onRequestGet as channelLookupGet } from '../../functions/api/vtuber/channel-lookup.js';
// @ts-expect-error 同上
import { onRequestPost as feedbackPost } from '../../functions/api/feedback/submit.js';
// @ts-expect-error 同上
import { onRequestGet as gaConfigGet } from '../../functions/api/ga-config.js';
// @ts-expect-error 同上
import { onRequestGet as supabaseConfigGet } from '../../functions/api/supabase-config.js';
// @ts-expect-error 同上
import { onRequestGet as twitchConfigGet } from '../../functions/api/twitch-config.js';
// @ts-expect-error 同上
import { onRequestGet as liveOgGet, LIVE_OG_CLIENT_HEADER, LIVE_OG_CLIENT_VERSION } from '../../functions/api/youtube-channel-live-og.js';

const SAME_ORIGIN = { 'Sec-Fetch-Site': 'same-origin' };
const IP = { 'CF-Connecting-IP': '203.0.113.5' };

function memoryKv() {
    const m = new Map<string, string>();
    return { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), _m: m };
}

/** 任何 key 都回固定計數：模擬「這個 IP 已經用完額度」 */
const fullKv = (count = 9999) => ({ get: async () => String(count), put: async () => {} });

let pending: Promise<unknown>[] = [];
const waitUntil = (p: Promise<unknown>) => void pending.push(p);
const flush = async () => {
    await Promise.all(pending);
    pending = [];
};

function stubCache() {
    const store = new Map<string, Response>();
    vi.stubGlobal('caches', {
        default: {
            match: async (req: Request | string) => store.get(typeof req === 'string' ? req : req.url)?.clone(),
            put: async (req: Request | string, res: Response) => void store.set(typeof req === 'string' ? req : req.url, res),
        },
    });
}

beforeEach(() => {
    pending = [];
    resetResultsMemo();
    stubCache();
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

// ───────────── M1：公告結果 ─────────────
describe('M1 /api/announcements/:id/results', () => {
    const ID = '11111111-1111-4111-8111-111111111111';
    const SB = { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    let urls: string[];
    let announcement: Record<string, unknown>;
    let allRows: unknown[];
    let textRows: unknown[];

    beforeEach(() => {
        urls = [];
        announcement = {
            id: ID,
            status: 'published',
            type: 'poll',
            payload: { options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
        };
        allRows = [{ choices: [{ option_id: 'a' }] }, { choices: [{ option_id: 'a' }] }, { choices: [{ option_id: 'b' }] }];
        textRows = [];
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            urls.push(url);
            if (url.includes('/rest/v1/announcements?')) return new Response(JSON.stringify([announcement]));
            if (url.includes('/rest/v1/announcement_responses?')) {
                return new Response(JSON.stringify(url.includes('text_response=not.is.null') ? textRows : allRows));
            }
            return new Response('not mocked', { status: 500 });
        }));
    });

    const call = (headers: Record<string, string> = { ...SAME_ORIGIN, ...IP }, env: Record<string, unknown> = { ...SB, RATE_LIMIT_KV: memoryKv() }) =>
        resultsGet({ request: new Request(`https://multistreaming.org/api/announcements/${ID}/results`, { headers }), env, params: { id: ID }, waitUntil }) as Promise<Response>;
    const responseQueries = () => urls.filter((u) => u.includes('/rest/v1/announcement_responses?'));

    it('非本站請求被拒（403 且不碰資料庫）', async () => {
        const res = await call({});
        expect(res.status).toBe(403);
        expect(urls).toHaveLength(0);
    });

    it('投票：只 select choices，不撈 text_response 全文；統計正確', async () => {
        const res = await call();
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.total).toBe(3);
        expect(data.options).toEqual([{ id: 'a', label: 'A', count: 2 }, { id: 'b', label: 'B', count: 1 }]);
        const queries = responseQueries();
        expect(queries).toHaveLength(1);
        expect(queries[0]).toMatch(/select=choices(&|$)/);
        expect(queries[0]).not.toContain('text_response');
    });

    it('問卷：只有文字、沒有選項的回覆照算進 total；仍不撈文字全文', async () => {
        announcement = {
            id: ID,
            status: 'published',
            type: 'survey',
            payload: {
                questions: [
                    { id: 'q1', type: 'single', label: 'Q1', options: [{ id: 'o1', label: 'O1' }] },
                    { id: 'q2', type: 'text', label: 'Q2' },
                ],
            },
        };
        // 全部列：一筆有選項、一筆選項為空（其中一筆只有整體文字）
        allRows = [{ choices: [{ question_id: 'q1', option_ids: ['o1'] }] }, { choices: [] }, { choices: [] }];
        // 有文字的列：第 2 列只有文字；第 1 列選項與文字都有（已在 allRows 計過，不能重複算）
        textRows = [{ choices: [{ question_id: 'q1', option_ids: ['o1'] }] }, { choices: [] }];
        const data = await (await call()).json();
        expect(data.total).toBe(2);
        expect(data.questions[0].options[0].count).toBe(1);
        for (const q of responseQueries()) {
            expect(q.match(/select=([^&]+)/)?.[1]).toBe('choices');
        }
    });

    it('30 秒內第二次請求走快取，不再查資料庫', async () => {
        await call();
        await flush();
        const before = urls.length;
        const second = await call();
        expect(second.status).toBe(200);
        expect(second.headers.get('X-Edge-Cache')).toBe('MEMO');
        expect(urls.length).toBe(before);
    });

    it('記憶體快取失效後仍可由 Cache API 命中', async () => {
        await call();
        await flush();
        const before = urls.length;
        resetResultsMemo();
        const second = await call();
        expect(second.headers.get('X-Edge-Cache')).toBe('HIT');
        expect(urls.length).toBe(before);
    });

    it('同時進來的請求共用同一次查詢', async () => {
        const [a, b, c] = await Promise.all([call(), call(), call()]);
        expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
        expect(responseQueries()).toHaveLength(1);
    });

    it('未命中快取時每 IP 有每小時上限：超過回 429 且不碰資料庫', async () => {
        const res = await call({ ...SAME_ORIGIN, ...IP }, { ...SB, RATE_LIMIT_KV: fullKv(60) });
        expect(res.status).toBe(429);
        expect(urls).toHaveLength(0);
    });

    it('未發布的公告仍回 404，且不寫快取', async () => {
        announcement = { ...announcement, status: 'draft' };
        expect((await call()).status).toBe(404);
        await flush();
        expect(responseQueries()).toHaveLength(0);
        announcement = { ...announcement, status: 'published' };
        expect((await call()).status).toBe(200);
    });
});

// ───────────── M2：搜尋頻道 ─────────────
describe('M2 /api/youtube/search-channels', () => {
    const SB = { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    let urls: string[];
    beforeEach(() => {
        urls = [];
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
            urls.push(String(input));
            return new Response('[]');
        }));
    });
    const call = (query: string, headers: Record<string, string> = { ...SAME_ORIGIN, ...IP }, env: Record<string, unknown> = { ...SB, RATE_LIMIT_KV: memoryKv() }) =>
        searchGet({ request: new Request(`https://multistreaming.org/api/youtube/search-channels?${query}`, { headers }), env, waitUntil }) as Promise<Response>;

    it('非本站請求被拒（403 且不查資料庫）', async () => {
        expect((await call('q=foo', {})).status).toBe(403);
        expect(urls).toHaveLength(0);
    });

    it('limit 夾在 1..20：負數、0、過大、非數字', async () => {
        const limitOf = async (raw: string) => {
            urls = [];
            await call(`q=foo${raw}`);
            await flush();
            return urls.find((u) => u.includes('/rest/v1/youtube_channels?'))?.match(/limit=(\d+)/)?.[1];
        };
        expect(await limitOf('&limit=-5')).toBe('1');
        expect(await limitOf('&limit=999')).toBe('20');
        expect(await limitOf('&limit=abc')).toBe('8');
        expect(await limitOf('&limit=7')).toBe('7');
    });

    it('相同 q＋limit 第二次走快取，不再查資料庫；大小寫與多餘參數視為同一鍵', async () => {
        await call('q=Foo&limit=5');
        await flush();
        const before = urls.length;
        expect(before).toBeGreaterThan(0);
        const second = await call('q=foo&limit=5&_=123');
        expect(second.status).toBe(200);
        expect(second.headers.get('X-Edge-Cache')).toBe('HIT');
        expect(urls.length).toBe(before);
    });

    it('未命中快取時每 IP 每小時有上限：超過回 429 且不查資料庫', async () => {
        const res = await call('q=foo', { ...SAME_ORIGIN, ...IP }, { ...SB, RATE_LIMIT_KV: fullKv(120) });
        expect(res.status).toBe(429);
        expect(urls).toHaveLength(0);
    });
});

// ───────────── M3：youtube-channel-page ─────────────
describe('M3 /api/youtube-channel-page', () => {
    const CHANNEL = 'UC' + 'e'.repeat(22);
    const ENV = () => ({ SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k' });
    let calls: string[];
    let html: string;

    beforeEach(() => {
        calls = [];
        html = `<html><head><link rel="canonical" href="https://www.youtube.com/@foo"><title>Foo - YouTube</title></head><body>"externalId":"${CHANNEL}"</body></html>`;
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
            calls.push(String(input));
            return String(input).includes('/rest/v1/') ? new Response(null, { status: 201 }) : new Response(html, { status: 200 });
        }));
    });
    const call = (handle: string, env: Record<string, unknown> = ENV()) =>
        channelPageGet({ request: new Request(`https://multistreaming.org/api/youtube-channel-page?handle=${encodeURIComponent(handle)}`, { headers: SAME_ORIGIN }), env, waitUntil }) as Promise<Response>;
    const youtubeCalls = () => calls.filter((u) => u.includes('youtube.com'));
    const writes = () => calls.filter((u) => u.includes('/rest/v1/youtube_channels'));

    it('含路徑字元的 handle 一律 400，不抓 YouTube', async () => {
        for (const bad of ['x/../../playlist?list=PLabc', 'a/b', 'foo?x=1', 'foo#bar', '..', 'a b c', 'ab', 'x'.repeat(101), '%2e%2e/%2e%2e']) {
            const res = await call(bad);
            expect(res.status, bad).toBe(400);
        }
        expect(youtubeCalls()).toHaveLength(0);
    });

    it('合法 handle（含句點、連字號、中文）：抓取網址只有 /@<編碼後的 handle>', async () => {
        await call('@Foo.bar-1');
        await call('測試頻道');
        const urls = youtubeCalls();
        expect(urls).toContain('https://www.youtube.com/@foo.bar-1'.replace('foo.bar-1', 'Foo.bar-1'));
        expect(urls).toContain(`https://www.youtube.com/@${encodeURIComponent('測試頻道')}`);
    });

    it('canonical 指向同一個 handle 才寫進共用表', async () => {
        const res = await call('foo');
        await flush();
        expect(res.status).toBe(200);
        expect((await res.json()).channelId).toBe(CHANNEL);
        expect(writes()).toHaveLength(1);
    });

    it('canonical 指向別的 handle（含前綴相同的 @foobar）：回給呼叫者但不寫共用表', async () => {
        html = html.replace('/@foo"', '/@foobar"');
        const res = await call('foo');
        await flush();
        expect(res.status).toBe(200);
        expect(writes()).toHaveLength(0);
    });

    it('頁面沒有 canonical：不寫共用表', async () => {
        html = `<html><head><title>Foo - YouTube</title></head><body>"externalId":"${CHANNEL}"</body></html>`;
        await call('foo');
        await flush();
        expect(writes()).toHaveLength(0);
    });

    it('canonical 是 /channel/<同一個 channelId> 也能寫入', async () => {
        html = `<html><head><link rel="canonical" href="https://www.youtube.com/channel/${CHANNEL}"><title>Foo - YouTube</title></head></html>`;
        await call('foo');
        await flush();
        expect(writes()).toHaveLength(1);
    });

    it('頁面例外時回固定錯誤碼，不外洩 error.message', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => {
            throw new Error('secret-internal-detail');
        }));
        const res = await call('foo');
        expect(res.status).toBe(500);
        const text = await res.text();
        expect(text).not.toContain('secret-internal-detail');
        expect(JSON.parse(text).error).toBe('server_error');
    });
});

// ───────────── L1：vtuber channel-lookup ─────────────
describe('L1 /api/vtuber/channel-lookup 每 IP 限流', () => {
    it('超過額度回 429，不抓 YouTube、不查資料庫', async () => {
        const fetchMock = vi.fn(async () => new Response('[]'));
        vi.stubGlobal('fetch', fetchMock);
        const res = await channelLookupGet({
            request: new Request('https://multistreaming.org/api/vtuber/channel-lookup?url=%40foo', { headers: { ...SAME_ORIGIN, ...IP } }),
            env: { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k', RATE_LIMIT_KV: fullKv(60) },
            waitUntil,
        }) as Response;
        expect(res.status).toBe(429);
        expect((await res.json()).error).toBe('rate_limited');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('非本站請求仍先被拒（403）', async () => {
        const res = await channelLookupGet({
            request: new Request('https://multistreaming.org/api/vtuber/channel-lookup?url=%40foo'),
            env: { RATE_LIMIT_KV: memoryKv() },
            waitUntil,
        }) as Response;
        expect(res.status).toBe(403);
    });
});

// ───────────── L2：feedback ─────────────
describe('L2 /api/feedback/submit 來源檢查與配額', () => {
    const SB = { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k' };
    let inserts: number;
    beforeEach(() => {
        inserts = 0;
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
            if (String(input).includes('/rest/v1/feedbacks') && init?.method === 'POST') inserts++;
            return new Response('[{}]', { status: 201 });
        }));
    });
    const post = (headers: Record<string, string>, env: Record<string, unknown>) =>
        feedbackPost({
            request: new Request('https://multistreaming.org/api/feedback/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...IP, ...headers },
                body: JSON.stringify({ feedbackType: 'bug', content: '壞掉了' }),
            }),
            env,
        }) as Promise<Response>;
    const ORIGIN = { Origin: 'https://multistreaming.org' };

    it('沒有 Origin／Referer（裸 curl）→ 403，不寫入', async () => {
        const res = await post({}, { ...SB, RATE_LIMIT_KV: memoryKv() });
        expect(res.status).toBe(403);
        expect(inserts).toBe(0);
    });

    it('別的網站的 Origin → 403', async () => {
        expect((await post({ Origin: 'https://evil.example' }, { ...SB, RATE_LIMIT_KV: memoryKv() })).status).toBe(403);
        expect(inserts).toBe(0);
    });

    it('沒設 RATE_LIMIT_KV → 503（不再默默放行），不寫入', async () => {
        const res = await post(ORIGIN, SB);
        expect(res.status).toBe(503);
        expect(inserts).toBe(0);
    });

    it('本站請求＋有 KV → 200 並寫入', async () => {
        expect((await post(ORIGIN, { ...SB, RATE_LIMIT_KV: memoryKv() })).status).toBe(200);
        expect(inserts).toBe(1);
    });

    it('每小時 5 次：第 6 次 429', async () => {
        const env = { ...SB, RATE_LIMIT_KV: memoryKv() };
        const statuses: number[] = [];
        for (let i = 0; i < 6; i++) statuses.push((await post(ORIGIN, env)).status);
        expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    });

    it('每天配額用完（小時配額未滿）→ 429', async () => {
        const kv = { get: async (k: string) => (k.includes(':day:') ? '15' : null), put: async () => {} };
        const res = await post(ORIGIN, { ...SB, RATE_LIMIT_KV: kv });
        expect(res.status).toBe(429);
        expect(inserts).toBe(0);
    });
});

// ───────────── L6：錯誤回應不外洩 error.message ─────────────
describe('L6 設定端點與 live-og 的 500 回應不含 error.message', () => {
    const SECRET = 'secret-internal-detail';

    it('ga-config：env 不存在時丟出的 TypeError 訊息不外洩', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const res = (await gaConfigGet({ env: undefined })) as Response;
        expect(res.status).toBe(500);
        const text = await res.text();
        expect(text).not.toMatch(/undefined|Cannot read/);
        expect(JSON.parse(text)).toEqual({ error: 'server_error' });
    });

    it('supabase-config：同上', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const res = (await supabaseConfigGet({ env: undefined })) as Response;
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'server_error' });
    });

    it('twitch-config：內部例外訊息不外洩', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(JSON, 'stringify').mockImplementationOnce(() => {
            throw new Error(SECRET);
        });
        const res = (await twitchConfigGet({ request: new Request('https://multistreaming.org/api/twitch-config'), env: {} })) as Response;
        expect(res.status).toBe(500);
        const text = await res.text();
        expect(text).not.toContain(SECRET);
        expect(JSON.parse(text)).toEqual({ error: 'server_error' });
    });

    it('youtube-channel-live-og：抓取丟出例外時不外洩訊息', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => {
            throw new Error(SECRET);
        }));
        const res = (await liveOgGet({
            request: new Request(`https://multistreaming.org/api/youtube-channel-live-og?channelId=UC${'f'.repeat(22)}`, {
                headers: { ...SAME_ORIGIN, [LIVE_OG_CLIENT_HEADER]: LIVE_OG_CLIENT_VERSION },
            }),
            env: {},
            waitUntil,
        })) as Response;
        expect(res.status).toBe(500);
        const text = await res.text();
        expect(text).not.toContain(SECRET);
        expect(JSON.parse(text)).toEqual({ error: 'Internal Error' });
    });
});
