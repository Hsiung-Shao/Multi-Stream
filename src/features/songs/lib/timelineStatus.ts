/**
 * 一場直播的時間軸狀態：已有歌單、可以補、不顯示。週表、個人頁與 /songs 都用這裡判斷。
 *
 * 歌回只能看標題判斷（streams 沒有類型欄位），會有少量誤判；結果只決定顯示哪顆按鈕，不寫進資料庫。
 */
import { isNonVideoStream } from '../../schedule/streamLinks';
import type { ScheduleStream } from '../../schedule/types';

export type TimelineStatus = { codes: string[] } | 'missing' | null;

/** 歌回目錄索引（buildVideoIndex）；undefined＝目錄還沒載入或讀取失敗 */
export type TimelineIndex = ReadonlyMap<string, { codes: string[] }> | undefined;

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const KARAOKE = /歌回|歌枠|歌雜|歌杂|歌雑|唱歌|點歌|点歌|彈唱|弹唱|弾き語り|カラオケ|karaoke|\bsinging\b|노래\s?방/;
/** 給資料庫先篩一輪用的字（ilike，不分大小寫），要涵蓋 KARAOKE 的每一種寫法；多抓到的由 isKaraokeTitle 濾掉 */
export const KARAOKE_TITLE_HINTS = ['歌', '唱', '弾き語り', 'カラオケ', 'karaoke', 'singing', '노래'] as const;
/** 「!點歌」是聊天室指令，雜談與遊戲台的標題也會寫 */
const REQUEST_COMMAND = /!\s*[點点]歌/g;

export function isKaraokeTitle(title: string | undefined): boolean {
    if (!title) return false;
    const text = title.normalize('NFKC').toLowerCase().replace(REQUEST_COMMAND, ' ');
    return !text.includes('#short') && KARAOKE.test(text);
}

export function timelineOf(stream: ScheduleStream, index: TimelineIndex): TimelineStatus {
    if (!index || stream.platform !== 'youtube') return null;
    const listed = index.get(stream.external_id);
    if (listed) return { codes: listed.codes };
    const canAdd =
        stream.status === 'ended' &&
        stream.vod_status !== 'missing' &&
        !isNonVideoStream(stream) &&
        VIDEO_ID.test(stream.external_id) &&
        isKaraokeTitle(stream.title);
    return canAdd ? 'missing' : null;
}

export function missingTimelines(streams: readonly ScheduleStream[], index: TimelineIndex): ScheduleStream[] {
    return streams.filter((s) => timelineOf(s, index) === 'missing');
}

/** 接下來要看哪一場：直播中 → 最近的歌回 → 最近的一場（upcoming 已依時間排序） */
export function nextStream(live: readonly ScheduleStream[], upcoming: readonly ScheduleStream[]): { kind: 'live' | 'karaoke' | 'stream'; stream: ScheduleStream } | null {
    if (live[0]) return { kind: 'live', stream: live[0] };
    const karaoke = upcoming.find((s) => isKaraokeTitle(s.title));
    if (karaoke) return { kind: 'karaoke', stream: karaoke };
    return upcoming[0] ? { kind: 'stream', stream: upcoming[0] } : null;
}
