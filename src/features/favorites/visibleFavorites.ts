import type { FavoriteStream } from './types';

/** 動態島收藏清單要顯示的收藏：篩選（分類精確、標籤任一命中）後，直播中依觀看人數大到小排前面，未直播維持原順序 */
export function visibleFavorites(
    favs: FavoriteStream[],
    { liveOnly, categoryId, tagIds }: { liveOnly: boolean; categoryId: string | null; tagIds: string[] },
): FavoriteStream[] {
    const shown = favs.filter(f =>
        (!liveOnly || f.isLive === true)
        && (!categoryId || f.categoryId === categoryId)
        && (tagIds.length === 0 || !!f.tagIds?.some(id => tagIds.includes(id))));
    const live = shown.filter(f => f.isLive === true).sort((a, b) => (b.viewerCount ?? 0) - (a.viewerCount ?? 0));
    return [...live, ...shown.filter(f => f.isLive !== true)];
}
