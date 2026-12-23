// 由 snapshot 的精簡欄位推導觀看網址與縮圖（後端刻意不放這些可推導欄位，見 snapshot.ts 檔頭）。

import type { ScheduleChannel, SchedulePlatform, ScheduleStream } from './types';

/** 平台未定只在還沒開台時成立：開台（live／ended）後一律照 platform */
export function isPlatformUndecided(s: Pick<ScheduleStream, 'platform_tbd' | 'status'>): boolean {
    return s.platform_tbd === true && s.status === 'scheduled';
}

/** 這一場可以開哪些平台：已定的就是 platform；未定的是實況主登錄的頻道，兩個都有時要讓觀眾選 */
export function platformOptions(s: Pick<ScheduleStream, 'platform' | 'platform_tbd' | 'status'>, ch: ScheduleChannel | undefined): SchedulePlatform[] {
    if (!isPlatformUndecided(s)) return [s.platform];
    const out: SchedulePlatform[] = [];
    if (ch?.youtube) out.push('youtube');
    if (ch?.twitch) out.push('twitch');
    return out;
}

/** 觀眾（或唯一的頻道）決定平台之後的場次 */
export function asPlatform(s: ScheduleStream, platform: SchedulePlatform): ScheduleStream {
    const { platform_tbd: _undecided, ...rest } = s;
    return { ...rest, platform };
}

/** 不用問觀眾就能決定平台的版本；兩個平台都有（或一個頻道都沒有）回 null */
export function decidedStream(s: ScheduleStream, ch: ScheduleChannel | undefined): ScheduleStream | null {
    if (!isPlatformUndecided(s)) return s;
    const options = platformOptions(s, ch);
    return options.length === 1 ? asPlatform(s, options[0]) : null;
}

/**
 * 沒有影片 ID 的場次：社群貼文週表圖解析（community_post）與使用者投稿（user_submission），
 * external_id 是 post:<postId>:<n>／sub:<id>:<n>。連結與加入畫布都退回頻道（YouTube 用 /channel/<UC…>/live）。
 */
export function isNonVideoStream(s: Pick<ScheduleStream, 'source' | 'external_id'>): boolean {
    return s.source === 'community_post' || s.source === 'user_submission' || /^(post|sub):/.test(s.external_id);
}

function youtubeChannelLive(ch: ScheduleChannel | undefined): string | null {
    return ch?.youtube ? `https://www.youtube.com/channel/${ch.youtube}/live` : null;
}

/**
 * 已結束場次的 VOD 網址（2026-11-04：歷史紀錄點下去要到對應 VOD，壞掉退回頻道影片列表）。
 *   YouTube：VOD 就是 watch 網址；vod_status missing → /channel/<id>/streams
 *   Twitch：vod_id（Helix videos id）→ /videos/<id>；沒有（missing 或還沒查到）→ /<login>/videos
 */
export function vodUrl(s: ScheduleStream, ch: ScheduleChannel | undefined): string | null {
    if (s.platform === 'youtube') {
        // 沒有影片 id 的場次（社群週表／投稿）結束後只能連頻道的直播列表
        if (isNonVideoStream(s) || s.vod_status === 'missing') return ch?.youtube ? `https://www.youtube.com/channel/${ch.youtube}/streams` : null;
        return `https://www.youtube.com/watch?v=${s.external_id}`;
    }
    if (s.vod_id) return `https://www.twitch.tv/videos/${encodeURIComponent(s.vod_id)}`;
    return ch?.twitch ? `https://www.twitch.tv/${ch.twitch}/videos` : null;
}

/** 在原平台觀看的網址（已結束的場次改為 VOD 規則）；平台未定又要觀眾選時回 null */
export function watchUrl(stream: ScheduleStream, ch: ScheduleChannel | undefined): string | null {
    const s = decidedStream(stream, ch);
    if (!s) return null;
    if (s.status === 'ended') return vodUrl(s, ch);
    if (s.platform === 'youtube') return isNonVideoStream(s) ? youtubeChannelLive(ch) : `https://www.youtube.com/watch?v=${s.external_id}`;
    return ch?.twitch ? `https://www.twitch.tv/${ch.twitch}` : null;
}

/** 卡片縮圖（沒有影片的場次沒有縮圖，卡片退回頭像） */
export function thumbnailUrl(s: ScheduleStream, ch: ScheduleChannel | undefined): string | null {
    if (isPlatformUndecided(s)) return null;
    if (s.platform === 'youtube') return isNonVideoStream(s) ? null : `https://i.ytimg.com/vi/${s.external_id}/hqdefault.jpg`;
    return ch?.twitch ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${ch.twitch}-640x360.jpg` : null;
}

/**
 * YouTube 頭像網址帶尺寸參數 =s88-…，放大顯示（個人頁頁首、og:image）時改成 400px；其他來源原樣回傳。
 * edge 端 functions/lib/schedule-person.js 有同一份（tests/functions/schedulePersonEdge.test.ts 比對）。
 */
export function largerAvatar(url: string): string {
    return /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(url) ? url.replace(/=s\d+-/, '=s400-') : url;
}

/**
 * 給 useStreamStore.addStream 的輸入：YouTube 用 watch 網址（addStream 不收頻道網址）、Twitch 用 login。
 * 拿不到（Twitch 沒有 login）就回 null，呼叫端略過。
 */
export function canvasInput(stream: ScheduleStream, ch: ScheduleChannel | undefined): string | null {
    const s = decidedStream(stream, ch);
    if (!s) return null;
    if (s.platform === 'youtube') return isNonVideoStream(s) ? youtubeChannelLive(ch) : `https://www.youtube.com/watch?v=${s.external_id}`;
    return ch?.twitch ?? null;
}
