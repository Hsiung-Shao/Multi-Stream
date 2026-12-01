// 收藏清單的可見項目：直播篩選、分類/標籤篩選與排序（只依介面規格撰寫）
import { describe, it, expect } from 'vitest';
import { visibleFavorites } from '../../../src/features/favorites/visibleFavorites';
import type { FavoriteStream } from '../../../src/features/favorites/types';

const fav = (id: string, extra: Partial<FavoriteStream> = {}): FavoriteStream => ({
    id, name: id, url: `https://twitch.tv/${id}`, platform: 'twitch', addedAt: '2026-01-01', ...extra,
});
const ids = (list: FavoriteStream[]) => list.map(f => f.id);
const base = { liveOnly: false, categoryId: null, tagIds: [] as string[] };

describe('visibleFavorites', () => {
    it('F1 只看直播中時，只留 isLive 的並依觀看人數大到小排，null 人數當 0', () => {
        const list = [
            fav('off', { isLive: false, viewerCount: 9999 }),
            fav('small', { isLive: true, viewerCount: 10 }),
            fav('nullv', { isLive: true, viewerCount: null }),
            fav('big', { isLive: true, viewerCount: 500 }),
            fav('unknown', { isLive: null }),
        ];
        expect(ids(visibleFavorites(list, { ...base, liveOnly: true }))).toEqual(['big', 'small', 'nullv']);
    });

    it('F2 看全部時直播中排前面（依人數），未直播的排後面維持原陣列順序', () => {
        const list = [
            fav('off1', { isLive: false }),
            fav('liveSmall', { isLive: true, viewerCount: 5 }),
            fav('off2', { isLive: null }),
            fav('liveBig', { isLive: true, viewerCount: 80 }),
            fav('off3'),
        ];
        expect(ids(visibleFavorites(list, base))).toEqual(['liveBig', 'liveSmall', 'off1', 'off2', 'off3']);
    });

    it('F3 分類只留 categoryId 完全相等的；標籤是 OR 命中且沒標籤的被排除；兩者可疊加', () => {
        const list = [
            fav('a', { categoryId: 'c1', tagIds: ['t1'] }),
            fav('b', { categoryId: 'c1', tagIds: ['t2'] }),
            fav('c', { categoryId: 'c2', tagIds: ['t1', 't2'] }),
            fav('d', { categoryId: 'c1' }),
            fav('e', { categoryId: null, tagIds: [] }),
        ];
        expect(ids(visibleFavorites(list, { ...base, categoryId: 'c1' }))).toEqual(['a', 'b', 'd']);
        expect(ids(visibleFavorites(list, { ...base, tagIds: ['t1', 't2'] }))).toEqual(['a', 'b', 'c']);
        expect(ids(visibleFavorites(list, { ...base, tagIds: ['t1'] }))).toEqual(['a', 'c']);
        expect(ids(visibleFavorites(list, { ...base, categoryId: 'c1', tagIds: ['t2'] }))).toEqual(['b']);
    });

    it('F3 沒有任何篩選時不丟掉任何收藏，且不改動傳入的陣列', () => {
        const list = [fav('x', { isLive: false }), fav('y', { isLive: true, viewerCount: 1 })];
        const snapshot = ids(list);
        expect(visibleFavorites(list, base)).toHaveLength(2);
        expect(ids(list)).toEqual(snapshot);
    });
});
