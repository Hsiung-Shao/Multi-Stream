// 個人週表頁（/schedule/<slug>）的資料：直接以 anon 身分查 PostgREST，不載入 supabase-js（省約 59 KB gzip）。
//
// 連線與逾時見 restClient.ts（與團體名冊共用）。
// RLS 已排除隱藏的場次與常駐框（見 migration 20260928100000_schedule_stage1）；這裡仍帶 is_schedule_frame=eq.false 以防萬一。
// client fetch 一律加逾時（memory error_client_fetch_needs_timeout）。

import { SCHEDULE_SLUG_RE } from '../../config/schedulePerson';
import { SnapshotError } from './snapshotSource';
import { isCollabActive, resetRestConfigCache, resolveRestConfig, restGet, restRpc, taipeiDate, type RestConfig, type RestOptions } from './restClient';
import type { ScheduleAlso, ScheduleChannel, ScheduleStream } from './types';
import { isPastScheduled } from './filters';
import { KARAOKE_TITLE_HINTS } from '../songs/lib/timelineStatus';

/** 最近幾天的直播紀錄 */
export const PERSON_RECENT_DAYS = 90;
/** 接下來幾天（與公共週表一致） */
export const PERSON_UPCOMING_DAYS = 7;
/** 排定中／直播中的上限（7 天內一個人不會超過）與最近紀錄的上限（90 天、新到舊） */
const ACTIVE_LIMIT = 100;
const RECENT_LIMIT = 200;

/** 個人資料（vtubers.bio／x_url／facebook_url／instagram_url／threads_url／discord_url；資料庫網址已正規化並以 CHECK 限定網域） */
export interface PersonProfile {
    bio?: string;
    x?: string;
    facebook?: string;
    instagram?: string;
    threads?: string;
    discord?: string;
}

/** 個人頁的內部連結（schedule_person_related RPC）：同公司／同團的其他成員、同時段常開台的 VTuber */
export interface PersonRelated {
    agency: { name: string } | null;
    siblings: Array<{ slug: string; name: string; img_url: string | null; group: string }>;
    neighbors: Array<{ slug: string; name: string; img_url: string | null; last_live_at: string | null }>;
}

export interface SchedulePerson {
    id: string;
    channel: ScheduleChannel;
    profile: PersonProfile;
    /** 頁面有內容（直播中、未來 7 天排程、近 90 天結束的場次）：決定內文列不列場次、查不查相關實況主（個人頁一律 noindex，此欄位已與 robots／sitemap 無關；規則見 refresh_schedule_indexable） */
    indexable: boolean;
    /** 近 90 天最常開台的台北小時（0–23）；沒有場次時無 */
    typicalHour?: number;
    live: ScheduleStream[];
    upcoming: ScheduleStream[];
    recent: ScheduleStream[];
}

export interface PersonFetchOptions extends RestOptions {
    now?: number;
}

/** 測試用：清掉 supabase-config 的快取（連線設定已抽到 restClient.ts） */
export const resetPersonSourceCache = resetRestConfigCache;

interface VtuberRow {
    id: string;
    name: string;
    img_url: string | null;
    nationality: string;
    youtube_channel_id: string | null;
    twitch_channel_id: string | null;
    slug: string;
    schedule_indexable: boolean;
    /** 近 90 天最常開台的台北小時（migration 20261104022507）；舊資料庫可能沒有 */
    typical_hour?: number | null;
    bio?: string | null;
    x_url?: string | null;
    facebook_url?: string | null;
    instagram_url?: string | null;
    threads_url?: string | null;
    discord_url?: string | null;
    vtuber_groups: { name: string; kind?: string; parent?: { name: string; kind: string } | null } | null;
}

export interface PersonStreamRow {
    id: string;
    platform: 'youtube' | 'twitch';
    external_id: string;
    source: string;
    status: string;
    title: string | null;
    category: string | null;
    scheduled_start: string | null;
    /** 時間未定（scheduled_start 存該台北日期 00:00）；舊資料／測試可能沒有 */
    time_tbd?: boolean | null;
    /** 平台未定（platform 是佔位值）；舊資料／測試可能沒有 */
    platform_tbd?: boolean | null;
    /** VOD（2026-11-04）：ended 後由排程補；舊資料可能沒有 */
    vod_id?: string | null;
    vod_status?: 'unknown' | 'ok' | 'missing' | 'expired' | null;
    actual_start: string | null;
    actual_end: string | null;
    merged_with: string | null;
}

const STREAM_COLS_LEGACY = 'id,platform,external_id,source,status,title,category,scheduled_start,time_tbd,actual_start,actual_end,merged_with';
const STREAM_COLS_VOD = `${STREAM_COLS_LEGACY},vod_id,vod_status`;
const STREAM_COLS = `${STREAM_COLS_VOD},platform_tbd`;
/** 週表貼文與投稿只是預告：併進真實場次後不算「另一個平台」（snapshot.ts 同一規則） */
const FORECAST_SOURCES = new Set(['community_post', 'user_submission']);

function toStream(vtuberId: string, r: PersonStreamRow): ScheduleStream {
    const s: ScheduleStream = { vtuber_id: vtuberId, platform: r.platform, external_id: r.external_id, source: r.source, status: r.status };
    if (r.title) s.title = r.title;
    if (r.category) s.category = r.category;
    if (r.scheduled_start) s.scheduled_start = r.scheduled_start;
    if (r.time_tbd === true) s.time_tbd = true;
    if (r.platform_tbd === true) s.platform_tbd = true;
    if (r.actual_start) s.actual_start = r.actual_start;
    if (r.actual_end) s.actual_end = r.actual_end;
    if (r.status === 'ended' && (r.vod_status === 'ok' || r.vod_status === 'missing')) {
        s.vod_status = r.vod_status;
        if (r.vod_status === 'ok' && r.vod_id) s.vod_id = r.vod_id;
    }
    return s;
}

/**
 * 查詢結果 → 直播中／接下來／最近，規則與後端 buildSnapshot 一致：
 * 有 merged_with 且主場次也在結果裡 → 不單獨輸出，改掛到主場次的 also；主場次不在（例：已過期）就照常輸出。
 */
export function splitPersonStreams(vtuberId: string, rows: readonly PersonStreamRow[], now: number): Pick<SchedulePerson, 'live' | 'upcoming' | 'recent'> {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const also = new Map<string, ScheduleAlso[]>();
    const primaries: PersonStreamRow[] = [];
    for (const r of rows) {
        if (r.merged_with && byId.has(r.merged_with)) {
            if (FORECAST_SOURCES.has(r.source)) continue;
            const list = also.get(r.merged_with) ?? [];
            list.push({ platform: r.platform, external_id: r.external_id, source: r.source });
            also.set(r.merged_with, list);
        } else {
            primaries.push(r);
        }
    }
    const until = now + PERSON_UPCOMING_DAYS * 86_400_000;
    const live: ScheduleStream[] = [];
    const upcoming: ScheduleStream[] = [];
    const recent: ScheduleStream[] = [];
    for (const r of primaries) {
        const s = toStream(vtuberId, r);
        const extra = also.get(r.id);
        if (extra) s.also = extra;
        if (r.status === 'live') live.push(s);
        else if (r.status === 'scheduled') {
            const t = r.scheduled_start ? Date.parse(r.scheduled_start) : NaN;
            // 預定時間已過寬限還沒開台的不列（與週表「接下來」一致；時間未定場次到台北當天結束，見 isPastScheduled）
            if (Number.isFinite(t) && !isPastScheduled(s, now) && t <= until) upcoming.push(s);
        } else if (r.status === 'ended' && r.actual_end) recent.push(s);
    }
    // 時間未定場次存當天 00:00：排序時當成當天最後（00:00 + 24 小時前一刻），不排在當天第一個
    const upcomingKey = (s: ScheduleStream) => Date.parse(s.scheduled_start ?? '') + (s.time_tbd ? 86_400_000 - 1 : 0);
    upcoming.sort((a, b) => upcomingKey(a) - upcomingKey(b));
    recent.sort((a, b) => (b.actual_end ?? '').localeCompare(a.actual_end ?? ''));
    return { live, upcoming, recent };
}

/** 所屬企業勢：與後端 snapshot.resolveGroups 同一規則（子團取所屬公司、企業勢本身取自己） */
export function agencyOf(g: VtuberRow['vtuber_groups']): string | null {
    if (!g || g.kind !== 'agency') return null;
    return g.parent?.kind === 'agency' ? g.parent.name : g.name;
}

interface CollabLinkRow {
    since?: string | null;
    until: string | null;
    vtuber_groups: VtuberRow['vtuber_groups'];
}

/** 合作中的企業勢（已開始且未結束）。合作是附屬資訊：查詢失敗（表還沒上線、逾時、5xx）回空陣列，不讓個人頁整頁出錯 */
async function fetchCollabAgencies(cfg: RestConfig, vtuberId: string, today: string, opts: PersonFetchOptions): Promise<string[]> {
    let links: CollabLinkRow[];
    try {
        links = await restGet<CollabLinkRow[]>(
            cfg,
            `vtuber_group_links?select=${encodeURIComponent('since,until,vtuber_groups(name,kind,parent:parent_id(name,kind))')}&vtuber_id=eq.${vtuberId}&role=eq.collaborator`,
            opts,
        );
    } catch (e) {
        if (opts.signal?.aborted) throw e;
        if (!(e instanceof SnapshotError && /HTTP 404/.test(e.message))) console.warn('person collabs unavailable');
        return [];
    }
    const names = links.filter((l) => isCollabActive(l.since, l.until, today)).map((l) => agencyOf(l.vtuber_groups));
    return [...new Set(names.filter((n): n is string => !!n))].sort();
}

/** 相關推薦的逾時：可有可無的區塊，查不到就不顯示 */
export const RELATED_TIMEOUT_MS = 3_000;

/**
 * 個人頁的相關推薦（schedule_person_related RPC），與 fetchPerson 分開查：主內容先畫，不被它拖慢。
 * 附屬資訊：slug 不合規則、查詢失敗（RPC 還沒上線、逾時、5xx）或格式不對都回 null；只有外部取消（abort）照常拋出。
 */
export async function fetchPersonRelated(slug: string, opts: PersonFetchOptions = {}): Promise<PersonRelated | null> {
    if (!SCHEDULE_SLUG_RE.test(slug)) return null;
    // 呼叫端給了更短的逾時就用它，否則最多 RELATED_TIMEOUT_MS
    const timeoutMs = Math.min(opts.timeoutMs ?? RELATED_TIMEOUT_MS, RELATED_TIMEOUT_MS);
    // 逾時／HTTP 錯誤照常拋出：交給 useQuery 的 retry／refetchOnWindowFocus，不把暫時失敗當成「沒有相關」快取 30 分鐘；
    // 只有回傳格式不對（查無此人回 null、欄位缺）才回 null
    const cfg = await resolveRestConfig({ ...opts, timeoutMs });
    let data: Partial<PersonRelated> | null;
    try {
        data = await restRpc<Partial<PersonRelated>>(cfg, 'schedule_person_related', { p_slug: slug }, { ...opts, timeoutMs });
    } catch (e) {
        if (e instanceof SnapshotError && e.reason === 'format') return null;
        throw e;
    }
    if (!data || !Array.isArray(data.siblings) || !Array.isArray(data.neighbors)) return null;
    const agency = data.agency && typeof data.agency.name === 'string' ? { name: data.agency.name } : null;
    return { agency, siblings: data.siblings, neighbors: data.neighbors };
}

/** /songs 的 VTuber 頁用：個人頁網址與這位的場次 */
export interface VtuberSchedule extends Pick<SchedulePerson, 'live' | 'upcoming' | 'recent'> {
    slug: string;
}

const VTUBER_ACTIVE_LIMIT = 30;

/** 依 VTuber id 一次查回；查無此人回 null。最近場次只取標題像歌回的 YouTube（用來找還沒有時間軸的歌回） */
export async function fetchVtuberSchedule(vtuberId: string, opts: PersonFetchOptions = {}): Promise<VtuberSchedule | null> {
    const cfg = await resolveRestConfig(opts);
    const now = opts.now ?? Date.now();
    const since = new Date(now - PERSON_RECENT_DAYS * 86_400_000).toISOString();
    const karaoke = KARAOKE_TITLE_HINTS.map((w) => `title.ilike.*${encodeURIComponent(w)}*`).join(',');
    const rows = await restGet<{ slug: string | null; active: PersonStreamRow[]; recent: PersonStreamRow[] }[]>(
        cfg,
        `vtubers?select=slug,active:streams(${STREAM_COLS}),recent:streams(${STREAM_COLS})&id=eq.${encodeURIComponent(vtuberId)}&limit=1`
            + `&active.is_schedule_frame=eq.false&active.status=in.(scheduled,live)&active.order=scheduled_start.asc.nullsfirst&active.limit=${VTUBER_ACTIVE_LIMIT}`
            + `&recent.is_schedule_frame=eq.false&recent.platform=eq.youtube&recent.status=eq.ended&recent.actual_end=gte.${since}&recent.or=(${karaoke})&recent.order=actual_end.desc&recent.limit=${RECENT_LIMIT}`,
        opts,
    );
    const row = rows[0];
    if (!row?.slug) return null;
    return { slug: row.slug, ...splitPersonStreams(vtuberId, [...row.active, ...row.recent], now) };
}

/** 依 slug 查個人週表；slug 不合規則或查無此人回 null（頁面顯示 404） */
export async function fetchPerson(slug: string, opts: PersonFetchOptions = {}): Promise<SchedulePerson | null> {
    if (!SCHEDULE_SLUG_RE.test(slug)) return null;
    const cfg = await resolveRestConfig(opts);
    const baseCols = 'id,name,img_url,nationality,youtube_channel_id,twitch_channel_id,slug,schedule_indexable,typical_hour';
    const profileColsV1 = 'bio,x_url,facebook_url,instagram_url';
    const profileCols = `${profileColsV1},threads_url,discord_url`;
    const bySlug = `&slug=eq.${encodeURIComponent(slug)}&limit=1`;
    const is400 = (e: unknown) => e instanceof SnapshotError && e.message.includes('HTTP 400');
    // vtubers 到 vtuber_groups 有三條關聯（group_id、former_group_id、vtuber_group_links），
    // 不指名外鍵時 PostgREST 回 300（PGRST201），所以一律寫明 group_id 那條
    const grp = 'vtuber_groups!vtubers_group_id_fkey';
    // 新欄位逐步退回：資料庫還沒套對應 migration 時 PostgREST 回 400
    //   1. 個人資料（含 Threads／Discord）＋團體 kind／parent  2. 個人資料不含 Threads／Discord（20261106200000 未套）
    //   3. 不含個人資料（20261001110000 未套）  4. 只有團名（團體分類未套）
    const attempts = [
        `${baseCols},${profileCols},${grp}(name,kind,parent:parent_id(name,kind))`,
        `${baseCols},${profileColsV1},${grp}(name,kind,parent:parent_id(name,kind))`,
        `${baseCols},${grp}(name,kind,parent:parent_id(name,kind))`,
        `${baseCols},${grp}(name)`,
    ];
    let vtubers: VtuberRow[] | null = null;
    for (let i = 0; vtubers === null; i++) {
        try {
            vtubers = await restGet<VtuberRow[]>(cfg, `vtubers?select=${encodeURIComponent(attempts[i])}${bySlug}`, opts);
        } catch (e) {
            if (!is400(e) || i === attempts.length - 1) throw e;
        }
    }
    const v = vtubers[0];
    if (!v) return null;

    const now = opts.now ?? Date.now();
    const since = new Date(now - PERSON_RECENT_DAYS * 86_400_000).toISOString();
    // 拆成兩支查詢：合在一起用 scheduled_start 排序＋limit 時，Twitch 直播（scheduled_start 為 null）
    // 與最新的紀錄會最先被截掉。兩支並行，合併邏輯需要看到所有列才能把次要場次掛到主場次。
    // platform_tbd（migration 20261222022217）、vod_id／vod_status（20261104 streams_vod）還沒套到目標庫時 PostgREST 回 400：
    // 逐步退回舊欄位集，頁面照常
    const streamsWith = async (cols: string) => {
        const base = `streams?select=${cols}&vtuber_id=eq.${v.id}&is_schedule_frame=eq.false`;
        return Promise.all([
            restGet<PersonStreamRow[]>(cfg, `${base}&status=in.(scheduled,live)&order=scheduled_start.asc.nullsfirst&limit=${ACTIVE_LIMIT}`, opts),
            restGet<PersonStreamRow[]>(cfg, `${base}&status=eq.ended&actual_end=gte.${since}&order=actual_end.desc&limit=${RECENT_LIMIT}`, opts),
        ]);
    };
    // 場次兩支先發，合作關係接著發（三支並行；順序固定讓測試能對 URL）
    const retry = (cols: string) => (e: unknown) => {
        if (!is400(e)) throw e;
        return streamsWith(cols);
    };
    const streamsP = streamsWith(STREAM_COLS).catch(retry(STREAM_COLS_VOD)).catch(retry(STREAM_COLS_LEGACY));
    const collabsP = fetchCollabAgencies(cfg, v.id, taipeiDate(now), opts);
    const [[active, ended], collabs] = await Promise.all([streamsP, collabsP]);
    const rows = [...active, ...ended];

    const channel: ScheduleChannel = { name: v.name, nationality: v.nationality, slug: v.slug };
    if (v.img_url) channel.avatar = v.img_url;
    if (v.vtuber_groups?.name) channel.group = v.vtuber_groups.name;
    const agency = agencyOf(v.vtuber_groups);
    if (agency) channel.agency = agency;
    const otherCollabs = collabs.filter((a) => a !== agency);
    if (otherCollabs.length) channel.collabs = otherCollabs;
    if (v.youtube_channel_id) channel.youtube = v.youtube_channel_id;
    if (v.twitch_channel_id) channel.twitch = v.twitch_channel_id;

    const profile: PersonProfile = {};
    if (v.bio?.trim()) profile.bio = v.bio.trim();
    if (v.x_url) profile.x = v.x_url;
    if (v.facebook_url) profile.facebook = v.facebook_url;
    if (v.instagram_url) profile.instagram = v.instagram_url;
    if (v.threads_url) profile.threads = v.threads_url;
    if (v.discord_url) profile.discord = v.discord_url;

    const typicalHour = typeof v.typical_hour === 'number' && v.typical_hour >= 0 && v.typical_hour <= 23 ? v.typical_hour : undefined;
    return { id: v.id, channel, profile, indexable: v.schedule_indexable, ...(typicalHour === undefined ? {} : { typicalHour }), ...splitPersonStreams(v.id, rows, now) };
}
