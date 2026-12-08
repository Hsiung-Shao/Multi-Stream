// 2026-12-08 降 Supabase 日誌量：live-og 與公告加 D1 共用快取，過期時間由環境變數設定
//   - lib/env-ttl.js：環境變數 → 秒數（沒設用預設、0 關閉、超過上限用上限）
//   - live-og：機房快取沒命中時先讀 D1；命中就不抓 YouTube、不寫 Supabase；抓取失敗不寫 D1
//   - /api/announcements/active：清單存 D1；後台改公告立刻失效；讀出時依當下時間過濾
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { ttlSecondsFromEnv } from '../../functions/lib/env-ttl.js';
import {
    onRequestGet as liveOgGet, LIVE_OG_CLIENT_HEADER, LIVE_OG_CLIENT_VERSION, LIVE_OG_SHARED_TTL_ENV, liveOgSharedTtlSeconds,
    // @ts-expect-error functions 目錄的 ESM JS 無型別宣告
} from '../../functions/api/youtube-channel-live-og.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestGet as activeGet } from '../../functions/api/announcements/active.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestPut as adminPut } from '../../functions/api/admin/announcements.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { ANNOUNCEMENTS_CACHE_TTL_ENV, announcementsCacheTtlSeconds } from '../../functions/lib/announcements-cache.js';
import { adminHeaders, stubAdminFetch } from '../helpers/adminAuth';
import { brokenD1, fakeD1 } from '../helpers/fakeD1';

const T0 = Date.parse('2026-12-08T04:00:00Z');
const SEC = 1000;
const MIN = 60 * SEC;
const iso = (ms: number) => new Date(ms).toISOString();
const SB = { SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'test-service-role' };

let pending: Promise<unknown>[] = [];
const waitUntil = (p: Promise<unknown>) => { pending.push(p); };
async function flush() {
    while (pending.length) {
        const batch = pending;
        pending = [];
        await Promise.all(batch);
    }
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    pending = [];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('lib/env-ttl', () => {
    it('沒設、空字串、非整數、負數 → 預設值；0 → 0；超過上限 → 上限', () => {
        expect(ttlSecondsFromEnv(undefined, 'X', 180, 600)).toBe(180);
        expect(ttlSecondsFromEnv({}, 'X', 180, 600)).toBe(180);
        for (const bad of ['', ' ', 'abc', '-5', '1.5', '3e2']) expect(ttlSecondsFromEnv({ X: bad }, 'X', 180, 600)).toBe(180);
        expect(ttlSecondsFromEnv({ X: '0' }, 'X', 180, 600)).toBe(0);
        expect(ttlSecondsFromEnv({ X: ' 90 ' }, 'X', 180, 600)).toBe(90);
        expect(ttlSecondsFromEnv({ X: 120 }, 'X', 180, 600)).toBe(120);
        expect(ttlSecondsFromEnv({ X: '99999' }, 'X', 180, 600)).toBe(600);
    });

    it('預設值：live-og 跟機房快取一樣 180 秒（偵測延遲不變）、公告 60 秒', () => {
        expect(liveOgSharedTtlSeconds({})).toBe(180);
        expect(announcementsCacheTtlSeconds({})).toBe(60);
    });
});

describe('live-og D1 共用快取', () => {
    const CHANNEL = 'UC' + 'b'.repeat(22);
    const OFFLINE_WITH_TITLE = '<html><head><meta property="og:title" content="Test Channel"></head><body></body></html>';
    let youtubeStatus = 200;
    const colo = new Map<string, Response>();
    const fetchMock = vi.fn();
    const youtubeCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('youtube.com')).length;
    const supabaseCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith('https://sb.example/')).length;

    function call(env: Record<string, unknown>) {
        const request = new Request(`https://multistreaming.org/api/youtube-channel-live-og?channelId=${CHANNEL}`, {
            headers: { 'Sec-Fetch-Site': 'same-origin', [LIVE_OG_CLIENT_HEADER]: LIVE_OG_CLIENT_VERSION },
        });
        return liveOgGet({ request, env, waitUntil });
    }

    beforeEach(() => {
        youtubeStatus = 200;
        colo.clear();
        fetchMock.mockReset();
        fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
            if (String(input).startsWith('https://sb.example/')) return new Response(null, { status: 201 });
            return new Response(OFFLINE_WITH_TITLE, { status: youtubeStatus });
        });
        vi.stubGlobal('fetch', fetchMock);
        vi.stubGlobal('caches', {
            default: {
                match: async (req: Request) => colo.get(req.url)?.clone(),
                put: async (req: Request, res: Response) => { colo.set(req.url, res); },
            },
        });
    });

    it('另一個機房（本機房快取沒有）讀到 D1：不抓 YouTube、不寫 Supabase，內容相同，並補進本機房快取', async () => {
        const env = { ...SB, EDGE_DB: fakeD1() };
        const first = await call(env);
        await flush();
        expect(first.headers.get('X-Edge-Cache')).toBe('MISS');
        const [yt, sb] = [youtubeCalls(), supabaseCalls()];
        expect(yt).toBeGreaterThan(0);
        expect(sb).toBe(1);

        colo.clear(); // 換一個機房
        vi.setSystemTime(T0 + 60 * SEC);
        const second = await call(env);
        await flush();
        expect(second.headers.get('X-Edge-Cache')).toBe('D1');
        expect(second.headers.get('Cache-Control')).toBe('no-store');
        expect(youtubeCalls()).toBe(yt);
        expect(supabaseCalls()).toBe(sb);
        expect(await second.json()).toEqual(await first.json());
        // 本機房快取只放到 D1 那份到期為止（180 − 60 秒）
        const local = [...colo.values()][0];
        expect(local?.headers.get('Cache-Control')).toBe('public, max-age=120');
    });

    it('D1 那份過了 TTL 就重新抓 YouTube 並寫 Supabase', async () => {
        const env = { ...SB, EDGE_DB: fakeD1() };
        await call(env);
        await flush();
        const [yt, sb] = [youtubeCalls(), supabaseCalls()];
        colo.clear();
        vi.setSystemTime(T0 + 180 * SEC);
        const res = await call(env);
        await flush();
        expect(res.headers.get('X-Edge-Cache')).toBe('MISS');
        expect(youtubeCalls()).toBeGreaterThan(yt);
        expect(supabaseCalls()).toBe(sb + 1);
    });

    it('環境變數調短 TTL 立刻生效（舊資料以新 TTL 判斷）', async () => {
        const db = fakeD1();
        await call({ ...SB, EDGE_DB: db });
        await flush();
        const yt = youtubeCalls();
        colo.clear();
        vi.setSystemTime(T0 + 60 * SEC);
        const res = await call({ ...SB, EDGE_DB: db, [LIVE_OG_SHARED_TTL_ENV]: '30' });
        expect(res.headers.get('X-Edge-Cache')).toBe('MISS');
        expect(youtubeCalls()).toBeGreaterThan(yt);
    });

    it('TTL 設 0＝關閉：不讀也不寫 D1', async () => {
        const db = fakeD1();
        await call({ ...SB, EDGE_DB: db, [LIVE_OG_SHARED_TTL_ENV]: '0' });
        await flush();
        expect(db.statements).toHaveLength(0);
    });

    it('YouTube 抓取失敗不寫 D1（只留在機房快取 60 秒）', async () => {
        youtubeStatus = 429;
        const db = fakeD1();
        await call({ ...SB, EDGE_DB: db });
        await flush();
        expect(db.statements.some((s) => /INSERT INTO edge_cache/.test(s))).toBe(false);
    });

    it('D1 壞掉照常抓 YouTube、寫 Supabase（原本行為）', async () => {
        const res = await call({ ...SB, EDGE_DB: brokenD1() });
        await flush();
        expect(res.status).toBe(200);
        expect(res.headers.get('X-Edge-Cache')).toBe('MISS');
        expect(supabaseCalls()).toBe(1);
    });
});

describe('/api/announcements/active D1 快取', () => {
    const row = (id: string, startsAt: number, endsAt: number | null = null) => ({
        id, type: 'announcement', title: id, body: '', payload: null, target_segment: 'all', priority: 0,
        starts_at: iso(startsAt), ends_at: endsAt === null ? null : iso(endsAt),
    });
    let dbRows: ReturnType<typeof row>[] = [];
    const announcementSelects: string[] = [];

    function stubSupabase() {
        stubAdminFetch(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (url.includes('/rest/v1/announcements?') && (!init?.method || init.method === 'GET')) {
                announcementSelects.push(url);
                return new Response(JSON.stringify(dbRows));
            }
            if (url.includes('/rest/v1/announcements?id=eq.') && init?.method === 'PATCH') {
                return new Response(JSON.stringify([{ id: 'x' }]));
            }
            return new Response('[]');
        });
    }

    const getActive = (env: Record<string, unknown>) =>
        activeGet({ request: new Request('https://multistreaming.org/api/announcements/active'), env, waitUntil });

    beforeEach(() => {
        dbRows = [];
        announcementSelects.length = 0;
        stubSupabase();
    });

    it('第二次讀 D1，不查 Supabase；快取的清單會多抓 TTL 內就要開始的公告', async () => {
        dbRows = [row('a', T0 - MIN)];
        const env = { ...SB, EDGE_DB: fakeD1() };
        const first = await getActive(env);
        await flush();
        expect((await first.json()).announcements.map((a: { id: string }) => a.id)).toEqual(['a']);
        expect(decodeURIComponent(announcementSelects[0])).toContain(`starts_at=lte.${iso(T0 + 60 * SEC)}`);

        await getActive(env);
        expect(announcementSelects).toHaveLength(1);
    });

    it('讀快取時依當下時間過濾：已結束的不出現、TTL 內開始的時間到了才出現', async () => {
        dbRows = [row('ending', T0 - MIN, T0 + 10 * SEC), row('later', T0 + 20 * SEC)];
        const env = { ...SB, EDGE_DB: fakeD1() };
        const first = await (await getActive(env)).json();
        await flush();
        expect(first.announcements.map((a: { id: string }) => a.id)).toEqual(['ending']);

        vi.setSystemTime(T0 + 30 * SEC);
        const second = await (await getActive(env)).json();
        expect(second.announcements.map((a: { id: string }) => a.id)).toEqual(['later']);
        expect(announcementSelects).toHaveLength(1);
    });

    it('後台修改公告後立刻失效，下一次重新查 Supabase', async () => {
        dbRows = [row('a', T0 - MIN)];
        const env = { ...SB, EDGE_DB: fakeD1() };
        await getActive(env);
        await flush();
        const put = await adminPut({
            request: new Request('https://multistreaming.org/api/admin/announcements?id=11111111-1111-4111-8111-111111111111', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', ...adminHeaders },
                body: JSON.stringify({ title: 'changed' }),
            }),
            env,
            waitUntil,
        });
        expect(put.status).toBe(200);
        vi.setSystemTime(T0 + SEC);
        await getActive(env);
        expect(announcementSelects).toHaveLength(2);
    });

    it('過了 TTL（可用環境變數設定）重新查', async () => {
        dbRows = [row('a', T0 - MIN)];
        const env = { ...SB, EDGE_DB: fakeD1(), [ANNOUNCEMENTS_CACHE_TTL_ENV]: '120' };
        await getActive(env);
        await flush();
        vi.setSystemTime(T0 + 119 * SEC);
        await getActive(env);
        expect(announcementSelects).toHaveLength(1);
        vi.setSystemTime(T0 + 120 * SEC);
        await getActive(env);
        expect(announcementSelects).toHaveLength(2);
    });

    it('TTL 設 0＝關閉：每次都查 Supabase、時間條件跟原本一樣', async () => {
        dbRows = [row('a', T0 - MIN)];
        const env = { ...SB, EDGE_DB: fakeD1(), [ANNOUNCEMENTS_CACHE_TTL_ENV]: '0' };
        await getActive(env);
        await flush();
        await getActive(env);
        expect(announcementSelects).toHaveLength(2);
        expect(decodeURIComponent(announcementSelects[0])).toContain(`starts_at=lte.${iso(T0)}`);
        expect(decodeURIComponent(announcementSelects[0])).toContain('limit=20');
    });

    it('D1 壞掉照常查 Supabase 回應', async () => {
        dbRows = [row('a', T0 - MIN)];
        const res = await getActive({ ...SB, EDGE_DB: brokenD1() });
        await flush();
        expect(res.status).toBe(200);
        expect((await res.json()).announcements).toHaveLength(1);
    });
});
