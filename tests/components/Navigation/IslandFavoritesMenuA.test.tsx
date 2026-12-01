// 動態島收藏清單面板：直播中/全部分段、空狀態、勾選後加入畫布（只依介面規格撰寫）
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';
import type { FavoriteStream } from '../../../src/features/favorites/types';

const loadFavoritesToCanvas = vi.fn(async (favs: FavoriteStream[]) => favs.length);
vi.mock('../../../src/features/favorites/loadFavoritesToCanvas', () => ({
    loadFavoritesToCanvas: (favs: FavoriteStream[]) => loadFavoritesToCanvas(favs),
}));
// 直播狀態檢查會打網路，換成不動作的假實作
vi.mock('../../../src/features/favorites/useLiveStatusCheck', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../src/features/favorites/useLiveStatusCheck')>()),
    useLiveStatusCheck: () => ({
        isRefreshing: false,
        checkNow: vi.fn(async () => ({ forced: false, cooldownRemainingMs: 0, changed: 0, deferred: 0 })),
    }),
}));

import { IslandFavoritesMenu } from '../../../src/components/Navigation/IslandFavoritesMenu';

const fav = (id: string, name: string, extra: Partial<FavoriteStream> = {}): FavoriteStream => ({
    id, name, url: `https://www.twitch.tv/${id}`, platform: 'twitch', channelId: id, addedAt: '2026-01-01', ...extra,
});
const seed = (list: FavoriteStream[]) => {
    localStorage.setItem('favoriteStreams', JSON.stringify(list));
    localStorage.setItem('favoriteCategories', '[]');
    localStorage.setItem('preference_tags', '[]');
};
const open = () => {
    render(<IslandFavoritesMenu><button>開</button></IslandFavoritesMenu>);
    fireEvent.click(screen.getByRole('button', { name: '開' }));
};
// 從名稱往上找，找到含勾選框的那一列
const rowCheckbox = (name: string) => {
    let el: HTMLElement | null = screen.getByText(name);
    while (el && !within(el).queryByRole('checkbox')) el = el.parentElement;
    if (!el) throw new Error(`找不到「${name}」所在列的勾選框`);
    return within(el).getByRole('checkbox');
};

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => {
    localStorage.clear();
    loadFavoritesToCanvas.mockClear();
});

describe('IslandFavoritesMenu 直播中預設與空狀態', () => {
    it('F6 預設選「直播中」：只列直播中的收藏，按鈕帶人數，切到「全部」才看到未開台的', async () => {
        seed([
            fav('a', '甲頻道', { isLive: true, viewerCount: 100 }),
            fav('b', '乙頻道', { isLive: true, viewerCount: 50 }),
            fav('c', '丙頻道', { isLive: false }),
        ]);
        open();
        expect(await screen.findByText('甲頻道')).toBeTruthy();
        expect(screen.getByText('乙頻道')).toBeTruthy();
        expect(screen.queryByText('丙頻道')).toBeNull();
        expect(screen.getByRole('button', { name: /^直播中/ }).textContent).toContain('2');

        fireEvent.click(screen.getByRole('button', { name: '全部' }));
        expect(await screen.findByText('丙頻道')).toBeTruthy();
    });

    it('F4 直播中沒人開台：顯示「N 個收藏目前都沒有在直播」，按「顯示全部收藏」切到全部並列出全部', async () => {
        seed([
            fav('a', '甲頻道', { isLive: false }),
            fav('b', '乙頻道', { isLive: null }),
            fav('c', '丙頻道'),
        ]);
        open();
        expect(await screen.findByText(/3 個收藏目前都沒有在直播/)).toBeTruthy();
        expect(screen.queryByText('甲頻道')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: '顯示全部收藏' }));
        for (const n of ['甲頻道', '乙頻道', '丙頻道']) expect(await screen.findByText(n)).toBeTruthy();
        expect(screen.queryByText(/目前都沒有在直播/)).toBeNull();
    });
});

describe('IslandFavoritesMenu 勾選後加入畫布', () => {
    it('F5 勾選兩個直播中收藏按「加入畫布」：以那兩個收藏物件呼叫 loadFavoritesToCanvas，未勾的不在內', async () => {
        seed([
            fav('a', '甲頻道', { isLive: true, viewerCount: 100 }),
            fav('b', '乙頻道', { isLive: true, viewerCount: 50 }),
            fav('c', '丙頻道', { isLive: true, viewerCount: 10 }),
        ]);
        open();
        await screen.findByText('甲頻道');
        expect(screen.queryByText(/已選 \d+ 個/)).toBeNull();

        fireEvent.click(rowCheckbox('甲頻道'));
        fireEvent.click(rowCheckbox('丙頻道'));
        expect(await screen.findByText('已選 2 個')).toBeTruthy();
        expect(screen.getByRole('button', { name: '清除' })).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: '加入畫布' }));
        await waitFor(() => expect(loadFavoritesToCanvas).toHaveBeenCalledTimes(1));
        const passed = loadFavoritesToCanvas.mock.calls[0][0];
        expect(passed.map(f => f.id).sort()).toEqual(['a', 'c']);
        expect(passed.find(f => f.id === 'a')?.name).toBe('甲頻道');
    });

    it('F5 勾選後按「清除」：已選列消失、不會呼叫加入畫布', async () => {
        seed([fav('a', '甲頻道', { isLive: true, viewerCount: 1 })]);
        open();
        await screen.findByText('甲頻道');
        fireEvent.click(rowCheckbox('甲頻道'));
        await screen.findByText('已選 1 個');
        fireEvent.click(screen.getByRole('button', { name: '清除' }));
        await waitFor(() => expect(screen.queryByText(/已選 \d+ 個/)).toBeNull());
        expect(loadFavoritesToCanvas).not.toHaveBeenCalled();
    });
});
