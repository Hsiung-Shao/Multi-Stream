/** 歌曲／歌回清單的分頁（只切「顯示哪幾列」；播放佇列一律用整份清單） */
import type { SongVideoKind } from '../songsSource';

/** /songs 列表與個人頁「歌回」分頁：一頁幾支歌回 */
export const VIDEO_PAGE_SIZE = 10;
/** 個人頁「歌單」「合唱」分頁：一頁幾首 */
export const SONG_ROWS_PAGE_SIZE = 30;
/** 個人週表頁「歌回」區塊：一頁幾支（兩欄排版取偶數） */
export const PERSON_SONGS_PAGE_SIZE = 12;

export type KindFilter = 'all' | SongVideoKind;

/** /songs 各清單目前在第幾頁（1 起算）與歌回類型篩選；由頁面保存，返回時跟著捲動快照還原 */
export interface ListPaging {
    videos: number;
    songs: number;
    collabs: number;
    kind: KindFilter;
}

export const FIRST_PAGING: ListPaging = { videos: 1, songs: 1, collabs: 1, kind: 'all' };

/** 超出範圍的頁碼夾回有效值（資料重抓後筆數可能變少）；空清單算 1 頁 */
export function paginate<T>(items: readonly T[], page: number, size: number): { page: number; pageCount: number; items: T[] } {
    const pageCount = Math.max(1, Math.ceil(items.length / size));
    const current = Math.min(pageCount, Math.max(1, Math.trunc(page) || 1));
    return { page: current, pageCount, items: items.slice((current - 1) * size, current * size) };
}

/** 分頁列要畫的頁碼；null＝省略號。超過 7 頁時固定 7 格，窄螢幕寬度不會跳動 */
export function pageSlots(page: number, pageCount: number): (number | null)[] {
    if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
    if (page <= 4) return [1, 2, 3, 4, 5, null, pageCount];
    if (page >= pageCount - 3) return [1, null, pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
    return [1, null, page - 1, page, page + 1, null, pageCount];
}
