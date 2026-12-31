// 空畫布「觀看首頁」的資料（純函式，測試直接餵資料）。2026-12-09 使用者提議：空畫布像 Twitch 首頁，
// 依收藏有在開台的內容顯示；沒有收藏（新訪客、審核爬蟲）退回週表上正在直播的實況主。
//
// 資料來源都是既有的：收藏直播狀態（refreshFavoritesStatus 寫進收藏的 isLive／viewerCount／liveTitle…）
// 與週表 snapshot（/api/schedule/snapshot，edge 快取）。這裡不打任何 API。

import type { FavoriteStream } from '../favorites/types';
import type { ScheduleChannel, ScheduleSnapshot, ScheduleStream } from '../schedule/types';
import { favoriteChannelKey, isFavoriteChannel, isPastScheduled, toFavoriteKeys, type FavoriteKeys } from '../schedule/filters';
import { canvasInput, isPlatformUndecided, thumbnailUrl } from '../schedule/streamLinks';

/** 精選輪播最多幾張 */
export const FEATURED_MAX = 5;
/** 即將開台：只看接下來幾小時 */
export const UPCOMING_WINDOW_MS = 6 * 3_600_000;
/** 即將開台最多幾張 */
export const UPCOMING_MAX = 12;

/** 推薦原因：和收藏同公司（含合作）、同團體 */
export type RecommendReason = 'agency' | 'group' | null;

interface CardBase {
    /** 選取、React key 用；同一頻道同平台只會出現一次 */
    key: string;
    name: string;
    platform: 'twitch' | 'youtube' | 'other';
    title: string | null;
    category: string | null;
    thumbnail: string | null;
    avatar: string | null;
}

export interface FavoriteCard extends CardBase {
    kind: 'favorite';
    fav: FavoriteStream;
    viewerCount: number | null;
}

export interface ScheduleCard extends CardBase {
    kind: 'schedule';
    stream: ScheduleStream;
    channel: ScheduleChannel | undefined;
    isFavorite: boolean;
    reason: RecommendReason;
    /** 平台未定（此時 platform 是 'other'，不上平台色與品牌標籤） */
    platformTbd: boolean;
}

export type HomeCard = FavoriteCard | ScheduleCard;

export interface WatchHome {
    /** 精選輪播：有收藏在開就是收藏（下方收藏區仍完整列出），否則是推薦的前幾名（下方推薦區扣掉這幾張） */
    featured: HomeCard[];
    /** 你的收藏正在直播：收藏自己的直播狀態，加上週表看到在開、但收藏狀態還沒更新到的收藏頻道 */
    favorites: HomeCard[];
    /** 非收藏、正在直播；personal＝有依收藏排序（標題用「你可能會喜歡」） */
    recommended: ScheduleCard[];
    personal: boolean;
    upcoming: ScheduleCard[];
}

/** 空畫布是否顯示收藏區、導覽是否介紹收藏區，都用這個判斷 */
export const isLiveFavorite = (f: FavoriteStream) => f.isLive === true;

/** 正在直播的收藏，觀眾多的在前；同一個頻道收藏了好幾筆（舊資料會有）只留一張 */
export function liveFavoritesForEmptyState(favs: readonly FavoriteStream[]): FavoriteStream[] {
    const seen = new Set<string>();
    return favs
        .filter(isLiveFavorite)
        .sort((a, b) => (b.viewerCount ?? 0) - (a.viewerCount ?? 0))
        .filter((f) => {
            const key = favoriteChannelKey(f);
            const id = key ? `${key.platform}:${key.id}` : `fav:${f.id}`;
            return seen.has(id) ? false : (seen.add(id), true);
        });
}

/** 收藏的縮圖：YouTube 用直播影片 ID，Twitch 用 login 的直播預覽圖；拿不到就 null（卡片退回色塊） */
export function favoriteThumbnail(f: FavoriteStream): string | null {
    if (f.platform === 'youtube') {
        const id = f.liveVideoId || f.videoId;
        return id && /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
    }
    if (f.platform === 'twitch') {
        const key = favoriteChannelKey(f);
        return key && /^\w+$/.test(key.id) ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${key.id}-640x360.jpg` : null;
    }
    return null;
}

function favoriteCard(f: FavoriteStream, avatar: string | null): FavoriteCard {
    return {
        kind: 'favorite',
        key: `fav:${f.id}`,
        fav: f,
        name: f.name,
        platform: f.platform,
        title: f.liveTitle ?? null,
        category: f.gameName ?? null,
        thumbnail: favoriteThumbnail(f),
        avatar,
        viewerCount: f.viewerCount ?? null,
    };
}

export function scheduleCard(stream: ScheduleStream, channel: ScheduleChannel | undefined, isFavorite: boolean, reason: RecommendReason): ScheduleCard {
    return {
        kind: 'schedule',
        key: `sch:${stream.platform}:${stream.vtuber_id}`,
        stream,
        channel,
        isFavorite,
        reason,
        platformTbd: isPlatformUndecided(stream),
        name: channel?.name ?? stream.vtuber_id,
        platform: isPlatformUndecided(stream) ? 'other' : stream.platform,
        title: stream.title ?? null,
        category: stream.category ?? null,
        // Twitch 預覽圖只有開台中才有；還沒開的會拿到 Twitch 的灰色離線圖，改退回頭像
        thumbnail: stream.platform === 'twitch' && stream.status !== 'live' ? null : thumbnailUrl(stream, channel),
        avatar: channel?.avatar ?? null,
    };
}

/** 收藏對應到 snapshot 的哪個實況主（YouTube 頻道 ID／Twitch login） */
function channelIdOfFavorite(f: FavoriteStream, index: Map<string, string>): string | undefined {
    const key = favoriteChannelKey(f);
    return key ? index.get(`${key.platform}:${key.id}`) : undefined;
}

function channelIndex(channels: Record<string, ScheduleChannel>): Map<string, string> {
    const index = new Map<string, string>();
    for (const [id, ch] of Object.entries(channels)) {
        if (ch.youtube) index.set(`youtube:${ch.youtube}`, id);
        if (ch.twitch) index.set(`twitch:${ch.twitch.toLowerCase()}`, id);
    }
    return index;
}

/** 收藏的實況主所屬公司（含合作）與團體：推薦排序用 */
function affinityOf(favKeys: FavoriteKeys, channels: Record<string, ScheduleChannel>) {
    const agencies = new Set<string>();
    const groups = new Set<string>();
    for (const ch of Object.values(channels)) {
        if (!isFavoriteChannel(ch, favKeys)) continue;
        if (ch.agency) agencies.add(ch.agency);
        for (const c of ch.collabs ?? []) agencies.add(c);
        if (ch.group) groups.add(ch.group);
    }
    return { agencies, groups };
}

function reasonFor(ch: ScheduleChannel | undefined, aff: { agencies: Set<string>; groups: Set<string> }): RecommendReason {
    if (!ch) return null;
    if ((ch.agency && aff.agencies.has(ch.agency)) || ch.collabs?.some((c) => aff.agencies.has(c))) return 'agency';
    if (ch.group && aff.groups.has(ch.group)) return 'group';
    return null;
}

const REASON_RANK: Record<string, number> = { agency: 2, group: 1 };
const startedAt = (s: ScheduleStream) => (s.actual_start ? Date.parse(s.actual_start) : 0);

/** 可以加入畫布的場次（Twitch 沒有 login、YouTube 沒有頻道的社群週表場次拿不到輸入） */
const canOpen = (s: ScheduleStream, ch: ScheduleChannel | undefined) => canvasInput(s, ch) != null;

export function buildWatchHome(
    favorites: readonly FavoriteStream[],
    snapshot: ScheduleSnapshot | null | undefined,
    now: number,
): WatchHome {
    const channels = snapshot?.channels ?? {};
    const index = channelIndex(channels);
    const favKeys = toFavoriteKeys(favorites);

    // ── 收藏正在直播 ──
    const liveFavs = liveFavoritesForEmptyState(favorites);
    const coveredChannels = new Set<string>();
    const favoriteCards: HomeCard[] = liveFavs.map((f) => {
        const id = channelIdOfFavorite(f, index);
        if (id) coveredChannels.add(id);
        return favoriteCard(f, id ? channels[id]?.avatar ?? null : null);
    });
    const live = (snapshot?.live ?? []).filter((s) => s.status === 'live' && canOpen(s, channels[s.vtuber_id]));
    // 週表看到在開、但收藏的直播狀態還沒更新到（或該平台不是收藏的那個）：一樣列在收藏區
    const seenFavChannels = new Set<string>();
    for (const s of [...live].sort((a, b) => startedAt(b) - startedAt(a))) {
        const ch = channels[s.vtuber_id];
        if (!isFavoriteChannel(ch, favKeys) || coveredChannels.has(s.vtuber_id) || seenFavChannels.has(s.vtuber_id)) continue;
        seenFavChannels.add(s.vtuber_id);
        favoriteCards.push(scheduleCard(s, ch, true, null));
    }

    // ── 推薦：非收藏、正在直播 ──
    const aff = affinityOf(favKeys, channels);
    const personal = aff.agencies.size > 0 || aff.groups.size > 0;
    const seen = new Set<string>();
    const recommended = live
        .filter((s) => !isFavoriteChannel(channels[s.vtuber_id], favKeys))
        .map((s) => scheduleCard(s, channels[s.vtuber_id], false, personal ? reasonFor(channels[s.vtuber_id], aff) : null))
        .sort((a, b) => {
            const r = (REASON_RANK[b.reason ?? ''] ?? 0) - (REASON_RANK[a.reason ?? ''] ?? 0);
            if (r) return r;
            // 沒有收藏可參考時，企業勢在前（新訪客比較認得）
            if (!personal) {
                const ag = Number(!!b.channel?.agency) - Number(!!a.channel?.agency);
                if (ag) return ag;
            }
            return startedAt(b.stream) - startedAt(a.stream);
        })
        // 雙平台同步開台時 snapshot 已併成一場；這裡再保險一次：同一人只出現一次
        .filter((c) => (seen.has(c.stream.vtuber_id) ? false : (seen.add(c.stream.vtuber_id), true)));

    // ── 即將開台：接下來幾小時、有確定時間 ──
    const upcoming = (snapshot?.upcoming ?? [])
        .filter((s) => {
            if (s.status !== 'scheduled' || s.time_tbd || !s.scheduled_start) return false;
            if (isPastScheduled(s, now)) return false;
            return Date.parse(s.scheduled_start) - now <= UPCOMING_WINDOW_MS;
        })
        .sort((a, b) => Date.parse(a.scheduled_start as string) - Date.parse(b.scheduled_start as string))
        .slice(0, UPCOMING_MAX)
        .map((s) => scheduleCard(s, channels[s.vtuber_id], isFavoriteChannel(channels[s.vtuber_id], favKeys), null));

    // 精選：有收藏在開就放收藏，否則放推薦的前幾名；取自推薦時下方列表不再重複這幾張
    if (favoriteCards.length > 0) {
        return { featured: favoriteCards.slice(0, FEATURED_MAX), favorites: favoriteCards, recommended, personal, upcoming };
    }
    const featured = recommended.slice(0, FEATURED_MAX);
    return { featured, favorites: favoriteCards, recommended: recommended.slice(featured.length), personal, upcoming };
}
