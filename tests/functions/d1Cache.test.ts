// D1 全球共用快取：lib/d1-cache.js 本身，以及歌曲目錄、後台歌回寫入、個人週表頁接上它之後的行為
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { D1_MAX_VALUE_BYTES, invalidateShared, readShared, writeShared } from '../../functions/lib/d1-cache.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { CATALOG_CACHE_KEY, purgeCatalogCache } from '../../functions/lib/song-catalog-cache.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { CATALOG_SHARED_TTL_MS, CATALOG_STALE_MAX_MS, onRequestGet as catalogGet, resetSongCatalogMemo } from '../../functions/api/songs/catalog.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestDelete as songsDelete } from '../../functions/api/admin/songs.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestPost as libraryPost } from '../../functions/api/admin/song-library.js';
import {
    PERSON_SHARED_ACTIVE_TTL_MS, PERSON_SHARED_IDLE_TTL_MS, PERSON_SHARED_RELATED_KEY, PERSON_SHARED_ROW_KEY, PERSON_STALE_MAX_MS,
    personSharedTtlMs, resolveSchedulePerson,
    // @ts-expect-error functions 目錄的 ESM JS 無型別宣告
} from '../../functions/lib/schedule-person.js';
import { adminHeaders, stubAdminFetch } from '../helpers/adminAuth';
import { brokenD1, fakeD1 } from '../helpers/fakeD1';

const T0 = Date.parse('2026-12-06T04:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    resetSongCatalogMemo();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('lib/d1-cache', () => {
    it('沒有 binding：讀到空的、寫入與失效回 false', async () => {
        expect((await readShared({}, ['a'])).size).toBe(0);
        expect(await writeShared({}, 'a', 'x', { startedAt: T0, ttlMs: 1 })).toBe(false);
        expect(await invalidateShared({}, 'a')).toBe(false);
    });

    it('第一次用到自動建表；寫入後讀得回來（含過期時間），過期的仍回傳給呼叫端判斷', async () => {
        const env = { EDGE_DB: fakeD1() };
        expect((await readShared(env, ['a'])).size).toBe(0);
        expect(await writeShared(env, 'a', 'v1', { startedAt: T0, ttlMs: MIN })).toBe(true);
        vi.setSystemTime(T0 + HOUR);
        expect((await readShared(env, ['a', 'b'])).get('a')).toEqual({ value: 'v1', storedAt: T0, expiresAt: T0 + MIN });
    });

    it('失效前就開始的查詢寫不回來；失效後開始的可以；較舊的查詢蓋不掉較新的', async () => {
        const env = { EDGE_DB: fakeD1() };
        await writeShared(env, 'a', 'v1', { startedAt: T0, ttlMs: HOUR });
        await invalidateShared(env, 'a', T0 + 1000);
        expect((await readShared(env, ['a'])).has('a')).toBe(false);
        await writeShared(env, 'a', 'old', { startedAt: T0 + 500, ttlMs: HOUR });
        expect((await readShared(env, ['a'])).has('a')).toBe(false);
        await writeShared(env, 'a', 'new', { startedAt: T0 + 2000, ttlMs: HOUR });
        await writeShared(env, 'a', 'older', { startedAt: T0 + 1500, ttlMs: HOUR });
        expect((await readShared(env, ['a'])).get('a')?.value).toBe('new');
    });

    it('還沒有資料的 key 也記得失效時間', async () => {
        const env = { EDGE_DB: fakeD1() };
        await invalidateShared(env, 'a', T0 + 1000);
        await writeShared(env, 'a', 'old', { startedAt: T0, ttlMs: HOUR });
        expect((await readShared(env, ['a'])).size).toBe(0);
    });

    it('D1 出錯不往外丟；超過單列上限不寫', async () => {
        const broken = { EDGE_DB: brokenD1() };
        expect((await readShared(broken, ['a'])).size).toBe(0);
        expect(await writeShared(broken, 'a', 'x', { startedAt: T0, ttlMs: 1 })).toBe(false);
        expect(await invalidateShared(broken, 'a')).toBe(false);
        const env = { EDGE_DB: fakeD1() };
        // 中文一個字 3 bytes：字元數沒超過、bytes 超過
        expect(await writeShared(env, 'a', '歌'.repeat(Math.ceil(D1_MAX_VALUE_BYTES / 3) + 1), { startedAt: T0, ttlMs: 1 })).toBe(false);
        expect(env.EDGE_DB.statements).toHaveLength(0);
    });

    it('D1 卡住：逾時後當沒命中', async () => {
        vi.useRealTimers();
        const hang = () => new Promise<never>(() => {});
        const stmt = { bind: () => stmt, all: hang, run: hang };
        const started = Date.now();
        expect((await readShared({ EDGE_DB: { prepare: () => stmt } }, ['a'])).size).toBe(0);
        expect(Date.now() - started).toBeLessThan(3000);
    });
});

const CATALOG = [{ v: 'dQw4w9WgXcQ', t: '歌回', d: null, vt: null, s: [] }, { songs: [] }];
const SB_ENV = () => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role-test' });

describe('GET /api/songs/catalog ＋ D1', () => {
    let db: ReturnType<typeof fakeD1>;
    let upstream: () => Response;
    let rpcCount: number;
    beforeEach(() => {
        db = fakeD1();
        upstream = () => json(CATALOG);
        rpcCount = 0;
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            if (!String(url).includes('/rpc/get_song_catalog')) return json([]);
            rpcCount += 1;
            return upstream();
        }));
    });

    /** 一次請求；waitUntil 的工作做完才回 */
    async function get(env: Record<string, unknown>) {
        const pending: Promise<unknown>[] = [];
        const res = await catalogGet({
            request: new Request('https://multistreaming.org/api/songs/catalog'),
            env,
            waitUntil: (p: Promise<unknown>) => void pending.push(p),
        });
        await Promise.all(pending);
        return res;
    }
    /** 換一個機房／isolate：記憶體快取是空的，D1 還在 */
    const elsewhere = (env: Record<string, unknown>) => { resetSongCatalogMemo(); return get(env); };

    it('第一個機房查 Supabase 並寫進 D1，其他機房直接用 D1', async () => {
        const env = { ...SB_ENV(), EDGE_DB: db };
        expect((await get(env)).headers.get('X-Edge-Cache')).toBe('MISS-NOCACHE');
        vi.setSystemTime(T0 + HOUR);
        const second = await elsewhere(env);
        expect(second.headers.get('X-Edge-Cache')).toBe('D1-NOCACHE');
        expect(await second.json()).toEqual(CATALOG);
        expect(rpcCount).toBe(1);
        vi.setSystemTime(T0 + CATALOG_SHARED_TTL_MS + 1);
        await elsewhere(env);
        expect(rpcCount).toBe(2);
    });

    it('Supabase 失敗（402／500）：回 D1 的舊目錄，60 秒後才再試；超過 7 天回 502', async () => {
        const env = { ...SB_ENV(), EDGE_DB: db };
        await get(env);
        upstream = () => json({ message: 'exceed_egress_quota' }, 402);
        vi.setSystemTime(T0 + CATALOG_SHARED_TTL_MS + 1);
        const stale = await elsewhere(env);
        expect(stale.status).toBe(200);
        expect(stale.headers.get('X-Edge-Cache')).toBe('STALE-NOCACHE');
        expect(await stale.json()).toEqual(CATALOG);
        expect((await get(env)).headers.get('X-Edge-Cache')).toBe('MEMO');
        vi.setSystemTime(Date.now() + 61_000);
        await get(env);
        expect(rpcCount).toBe(3);
        vi.setSystemTime(T0 + CATALOG_STALE_MAX_MS + 1);
        expect((await elsewhere(env)).status).toBe(502);
    });

    it('purgeCatalogCache 讓 D1 失效：下一次重查；查不到時不回已失效的舊目錄', async () => {
        const env = { ...SB_ENV(), EDGE_DB: db };
        await get(env);
        const pending: Promise<unknown>[] = [];
        vi.setSystemTime(T0 + MIN);
        purgeCatalogCache({ env, waitUntil: (p: Promise<unknown>) => void pending.push(p) });
        await Promise.all(pending);
        vi.setSystemTime(T0 + 2 * MIN);
        upstream = () => json({}, 500);
        expect((await elsewhere(env)).status).toBe(502);
    });

    it('D1 讀得慢（1 秒）而 Supabase 失敗：仍拿得到舊目錄', async () => {
        const env = { ...SB_ENV(), EDGE_DB: db };
        await get(env);
        const slow = {
            prepare: (sql: string) => {
                const wrap = (s: ReturnType<typeof db.prepare>): any => ({
                    bind: (...a: unknown[]) => wrap(s.bind(...a)),
                    run: () => s.run(),
                    all: async () => { await new Promise((r) => setTimeout(r, 1000)); return s.all(); },
                });
                return wrap(db.prepare(sql));
            },
        };
        upstream = () => json({}, 402);
        vi.setSystemTime(T0 + CATALOG_SHARED_TTL_MS + 1);
        expect((await elsewhere({ ...env, EDGE_DB: slow })).headers.get('X-Edge-Cache')).toBe('STALE-NOCACHE');
    });

    it('查詢進行中有人寫入歌回：這次的舊結果不會寫進 D1', async () => {
        const env = { ...SB_ENV(), EDGE_DB: db };
        const pending: Promise<unknown>[] = [];
        upstream = () => {
            vi.setSystemTime(T0 + 1000);
            purgeCatalogCache({ env, waitUntil: (p: Promise<unknown>) => void pending.push(p) });
            return json(CATALOG);
        };
        await get(env);
        await Promise.all(pending);
        expect((await readShared(env, [CATALOG_CACHE_KEY])).size).toBe(0);
    });

    it('D1 壞掉：和沒有 binding 一樣', async () => {
        const env = { ...SB_ENV(), EDGE_DB: brokenD1() };
        expect((await get(env)).status).toBe(200);
        expect((await elsewhere(env)).status).toBe(200);
        expect(rpcCount).toBe(2);
    });
});

describe('後台歌回寫入讓目錄失效', () => {
    const VIDEO_REF = '22222222-2222-4222-8222-222222222222';
    const SEG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const request = (path: string, method: string, body?: unknown) =>
        new Request(`https://multistreaming.org/api/admin/${path}`, {
            method,
            headers: { 'Content-Type': 'application/json', ...adminHeaders },
            body: body ? JSON.stringify(body) : undefined,
        });

    async function run(handler: (c: unknown) => Promise<Response>, req: Request) {
        const db = fakeD1();
        const env = { ...SB_ENV(), EDGE_DB: db };
        await writeShared(env, CATALOG_CACHE_KEY, '[]', { startedAt: T0 - MIN, ttlMs: HOUR });
        const pending: Promise<unknown>[] = [];
        const res = await handler({ request: req, env, waitUntil: (p: Promise<unknown>) => void pending.push(p) });
        await Promise.all(pending);
        return { res, cached: (await readShared(env, [CATALOG_CACHE_KEY])).has(CATALOG_CACHE_KEY) };
    }

    beforeEach(() => stubAdminFetch(vi.fn(async () => json([{ id: VIDEO_REF }]))));

    it('刪影片', async () => {
        const { res, cached } = await run(songsDelete, request(`songs?id=${VIDEO_REF}`, 'DELETE'));
        expect(res.status).toBe(200);
        expect(cached).toBe(false);
    });

    it.each([
        ['merge', { source: 1, target: 2 }],
        ['split', { segment_id: SEG }],
        ['rename', { id: 1, title: '歌', artist: null }],
    ])('歌曲本體 %s', async (action, body) => {
        const { res, cached } = await run(libraryPost, request(`song-library?action=${action}`, 'POST', body));
        expect(res.status).toBe(200);
        expect(cached).toBe(false);
    });

    it('唯讀的 match 不清', async () => {
        const { res, cached } = await run(libraryPost, request('song-library?action=match', 'POST', { items: [{ title: '歌', original_artist: null }] }));
        expect(res.status).toBe(200);
        expect(cached).toBe(true);
    });
});

describe('個人週表頁 ＋ D1', () => {
    const SSR = { maxAgeMs: Infinity };
    const stream = (extra: Record<string, unknown>) => ({
        title: '雜談', status: 'scheduled', platform: 'twitch', external_id: 'x', scheduled_start: null, time_tbd: false,
        actual_start: null, actual_end: null, vod_id: null, vod_status: null, ...extra,
    });
    const row = (active: unknown[] = [], indexable = true) => ({
        name: '台一', img_url: null, schedule_indexable: indexable, youtube_channel_id: null, twitch_channel_id: 'taione',
        active, recent: [], recent_count: [{ count: 0 }],
    });
    const related = { agency: null, siblings: [{ slug: 'other', name: '另一位' }], neighbors: [] };
    const found = (r = row()) => vi.fn(async () => ({ ok: true, data: [r] }));
    const failing = () => vi.fn(async () => ({ ok: false, data: null }));
    const relatedOk = () => vi.fn(async () => ({ ok: true, data: related }));
    const fakeCache = () => {
        const puts: string[] = [];
        return {
            puts,
            match: async () => undefined,
            put: async (_req: Request, res: Response) => { puts.push(res.headers.get('Cache-Control')!); },
        };
    };

    it('TTL：直播中與剛過時間的 15 分；快開始的到開始時間（至少 5 分）；其他 6 小時', () => {
        expect(personSharedTtlMs(row(), T0)).toBe(PERSON_SHARED_IDLE_TTL_MS);
        expect(personSharedTtlMs(row([stream({ status: 'live' })]), T0)).toBe(PERSON_SHARED_ACTIVE_TTL_MS);
        expect(personSharedTtlMs(row([stream({ scheduled_start: iso(T0 + 40 * MIN) })]), T0)).toBe(40 * MIN);
        expect(personSharedTtlMs(row([stream({ scheduled_start: iso(T0 + MIN) })]), T0)).toBe(5 * MIN);
        expect(personSharedTtlMs(row([stream({ scheduled_start: iso(T0 - HOUR) })]), T0)).toBe(PERSON_SHARED_ACTIVE_TTL_MS);
        expect(personSharedTtlMs(row([stream({ scheduled_start: iso(T0 - HOUR), time_tbd: true })]), T0)).toBe(PERSON_SHARED_IDLE_TTL_MS);
    });

    it('SSR：第二個機房直接用 D1，主查詢與相關區塊都不再打', async () => {
        const env = { EDGE_DB: fakeD1() };
        const first = await resolveSchedulePerson(env, '/schedule/taione', found(), null, relatedOk(), SSR);
        vi.setSystemTime(T0 + HOUR);
        const query = failing();
        const rel = failing();
        const second = await resolveSchedulePerson(env, '/schedule/taione', query, null, rel, SSR);
        expect(second).toEqual(first);
        expect(second.related.siblings).toHaveLength(1);
        expect(query).not.toHaveBeenCalled();
        expect(rel).not.toHaveBeenCalled();
        vi.setSystemTime(T0 + PERSON_SHARED_IDLE_TTL_MS + 1);
        const again = found();
        const relAgain = relatedOk();
        await resolveSchedulePerson(env, '/schedule/taione', again, null, relAgain, SSR);
        expect(again).toHaveBeenCalledTimes(1);
        expect(relAgain).not.toHaveBeenCalled(); // 相關區塊 24 小時
    });

    it('預設（嵌入小工具）只接受 5 分鐘內的 D1 資料', async () => {
        const env = { EDGE_DB: fakeD1() };
        await resolveSchedulePerson(env, '/schedule/taione', found(), null, relatedOk(), SSR);
        const fresh = failing();
        vi.setSystemTime(T0 + 4 * MIN);
        await resolveSchedulePerson(env, '/schedule/taione', fresh, null, relatedOk());
        expect(fresh).not.toHaveBeenCalled();
        const later = found();
        vi.setSystemTime(T0 + 6 * MIN);
        await resolveSchedulePerson(env, '/schedule/taione', later, null, relatedOk());
        expect(later).toHaveBeenCalledTimes(1);
    });

    it('本機房快取是共用的：D1 拿來的舊資料不放進去，剩多少秒放多少秒', async () => {
        const env = { EDGE_DB: fakeD1() };
        await resolveSchedulePerson(env, '/schedule/taione', found(), null, relatedOk(), SSR);
        const cache = fakeCache();
        vi.setSystemTime(T0 + 4 * MIN);
        await resolveSchedulePerson(env, '/schedule/taione', failing(), cache, relatedOk(), SSR);
        expect(cache.puts).toEqual(['public, max-age=60']);
        vi.setSystemTime(T0 + HOUR);
        await resolveSchedulePerson(env, '/schedule/taione', failing(), cache, relatedOk(), SSR);
        expect(cache.puts).toHaveLength(1);
    });

    it('Supabase 失敗：24 小時內回舊資料、不宣稱直播中、只快取 30 秒；更舊回 error', async () => {
        const env = { EDGE_DB: fakeD1() };
        const live = row([stream({ status: 'live', actual_start: iso(T0 - MIN) })]);
        expect((await resolveSchedulePerson(env, '/schedule/taione', found(live), null, relatedOk(), SSR)).streams.live).toHaveLength(1);
        const cache = fakeCache();
        const rel = failing();
        vi.setSystemTime(T0 + 2 * HOUR);
        const stale = await resolveSchedulePerson(env, '/schedule/taione', failing(), cache, rel);
        expect(stale).toMatchObject({ kind: 'found', name: '台一', stale: true, streams: { live: [] } });
        expect(stale.related.siblings).toHaveLength(1);
        expect(rel).not.toHaveBeenCalled();
        expect(cache.puts).toEqual(['public, max-age=30']);
        vi.setSystemTime(T0 + PERSON_STALE_MAX_MS + 1);
        expect(await resolveSchedulePerson(env, '/schedule/taione', failing(), null, rel, SSR)).toEqual({ kind: 'error' });
    });

    it('相關 RPC 失敗時用 D1 的舊相關區塊', async () => {
        const env = { EDGE_DB: fakeD1() };
        await resolveSchedulePerson(env, '/schedule/taione', found(), null, relatedOk(), SSR);
        vi.setSystemTime(T0 + 25 * HOUR);
        const r = await resolveSchedulePerson(env, '/schedule/taione', found(), null, failing(), SSR);
        expect(r.related.siblings).toHaveLength(1);
    });

    it('查無此人不寫 D1；原本有、現在沒了就失效（之後 Supabase 失敗也不會把人叫回來）', async () => {
        const db = fakeD1();
        const env = { EDGE_DB: db };
        const none = vi.fn(async () => ({ ok: true, data: [] }));
        expect(await resolveSchedulePerson(env, '/schedule/nobody', none, null, relatedOk(), SSR)).toEqual({ kind: 'notfound' });
        expect(db.rows()).toHaveLength(0);
        await resolveSchedulePerson(env, '/schedule/taione', found(), null, relatedOk(), SSR);
        expect(db.rows().map((r) => r.key)).toEqual([`${PERSON_SHARED_RELATED_KEY}taione`, `${PERSON_SHARED_ROW_KEY}taione`]);
        vi.setSystemTime(T0 + 7 * HOUR);
        await resolveSchedulePerson(env, '/schedule/taione', none, null, relatedOk(), SSR);
        vi.setSystemTime(T0 + 7 * HOUR + MIN);
        expect(await resolveSchedulePerson(env, '/schedule/taione', failing(), null, relatedOk(), SSR)).toEqual({ kind: 'error' });
    });

    it('D1 壞掉或內容壞掉：照原本直接查', async () => {
        const query = found();
        expect(await resolveSchedulePerson({ EDGE_DB: brokenD1() }, '/schedule/taione', query, null, relatedOk(), SSR)).toMatchObject({ kind: 'found' });
        const env = { EDGE_DB: fakeD1() };
        await writeShared(env, `${PERSON_SHARED_ROW_KEY}taione`, 'not json', { startedAt: T0, ttlMs: HOUR });
        await resolveSchedulePerson(env, '/schedule/taione', query, null, relatedOk(), SSR);
        expect(query).toHaveBeenCalledTimes(2);
    });
});
