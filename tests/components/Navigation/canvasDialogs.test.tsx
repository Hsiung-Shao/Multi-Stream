// 畫布彈窗改版：大量載入改用站內確認框、浮層子面板焦點、清空確認焦點、快捷鍵表與恢復畫面
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';
import type { FavoriteStream } from '../../../src/features/favorites/types';

const loadFavoritesToCanvas = vi.fn(async (favs: FavoriteStream[]) => favs.length);
vi.mock('../../../src/features/favorites/loadFavoritesToCanvas', () => ({
    loadFavoritesToCanvas: (favs: FavoriteStream[]) => loadFavoritesToCanvas(favs),
}));

import { IslandFavoritesMenu } from '../../../src/components/Navigation/IslandFavoritesMenu';
import { DynamicIslandEdgeDock } from '../../../src/components/Navigation/DynamicIslandEdgeDock';
import { HotkeyHelpDialog } from '../../../src/components/Dialogs/HotkeyHelpDialog';
import { RestoreSessionPrompt } from '../../../src/components/Dialogs/RestoreSessionPrompt';
import { useStreamStore } from '../../../src/store/useStreamStore';
import { useUIStore } from '../../../src/store/useUIStore';

const tick = () => act(() => new Promise<void>(r => setTimeout(r, 10)));

const seed = (count: number) => {
    localStorage.setItem('favoriteStreams', JSON.stringify(Array.from({ length: count }, (_, i): FavoriteStream => ({
        id: `s${i}`, name: `頻道${i}`, url: `https://www.twitch.tv/s${i}`, platform: 'twitch', channelId: `s${i}`,
        addedAt: '2026-01-01', isLive: true, categoryId: 'c1',
    }))));
    localStorage.setItem('favoriteCategories', JSON.stringify([{ id: 'c1', name: '常看', order: 0, createdAt: '2026-01-01' }]));
    localStorage.setItem('preference_tags', '[]');
};

/** 開浮層、選分類、按「載入此分類所有頻道」 */
const loadCategory = async (onOpenChange = vi.fn()) => {
    render(<IslandFavoritesMenu onOpenChange={onOpenChange}><button>開</button></IslandFavoritesMenu>);
    fireEvent.click(screen.getByRole('button', { name: '開' }));
    fireEvent.click(await screen.findByRole('button', { name: '分類' }));
    fireEvent.click(screen.getByRole('button', { name: /常看/ }));
    const load = await screen.findByRole('button', { name: '載入此分類所有頻道' });
    load.focus();
    fireEvent.click(load);
    return onOpenChange;
};

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => { localStorage.clear(); loadFavoritesToCanvas.mockClear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('收藏浮層：一次載入超過 9 個', () => {
    it('用站內確認框（不呼叫 window.confirm），取消後浮層仍開著、焦點回到載入鈕', async () => {
        const native = vi.spyOn(window, 'confirm');
        seed(10);
        const onOpenChange = await loadCategory();

        expect(await screen.findByRole('alertdialog')).toHaveTextContent('確定要載入 10 個頻道嗎？');
        expect(screen.getByText('可能會造成卡頓')).toBeInTheDocument();
        expect(native).not.toHaveBeenCalled();
        await tick();
        const cancel = screen.getByRole('button', { name: '取消' });
        expect(document.activeElement).toBe(cancel);
        fireEvent.pointerDown(cancel);
        fireEvent.click(cancel);
        await tick();

        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: '載入此分類所有頻道' }));
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(loadFavoritesToCanvas).not.toHaveBeenCalled();
    });

    it('Esc 只關確認框，不連浮層一起關', async () => {
        seed(10);
        const onOpenChange = await loadCategory();
        await screen.findByRole('alertdialog');
        await tick();
        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        await tick();

        expect(screen.queryByRole('alertdialog')).toBeNull();
        expect(screen.getByRole('button', { name: '載入此分類所有頻道' })).toBeInTheDocument();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it('按確認：載入整個分類並關閉浮層、通知上層', async () => {
        seed(10);
        const onOpenChange = await loadCategory();
        fireEvent.click(await screen.findByRole('button', { name: '確認' }));
        await waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(false));
        expect(loadFavoritesToCanvas).toHaveBeenCalledTimes(1);
        expect(loadFavoritesToCanvas.mock.calls[0][0]).toHaveLength(10);
    });

    it('9 個以內直接載入', async () => {
        seed(9);
        await loadCategory();
        await waitFor(() => expect(loadFavoritesToCanvas).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('alertdialog')).toBeNull();
    });
});

describe('收藏浮層：子面板焦點', () => {
    it('進子面板焦點在返回鈕，返回後回到開它的按鈕', async () => {
        seed(1);
        render(<IslandFavoritesMenu><button>開</button></IslandFavoritesMenu>);
        fireEvent.click(screen.getByRole('button', { name: '開' }));
        fireEvent.click(await screen.findByRole('button', { name: '標籤' }));
        const back = screen.getByRole('button', { name: '返回' });
        expect(document.activeElement).toBe(back);
        fireEvent.click(back);
        expect(document.activeElement).toBe(screen.getByRole('button', { name: '標籤' }));
    });
});

describe('邊緣停靠：清空畫面確認', () => {
    it('取消不清空、焦點回到清單列；確認才清空', async () => {
        useUIStore.setState({ islandEdgeSide: 'right', islandEdgeSize: 'md', islandEdgeY: 50 });
        const clear = vi.fn();
        useStreamStore.setState({ clearCanvasItems: clear });
        vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
        const { container } = render(<DynamicIslandEdgeDock />);
        const handle = container.querySelector<HTMLElement>('[data-tour="island-dock"]')!;
        handle.setPointerCapture = () => {};
        handle.releasePointerCapture = () => {};
        fireEvent.pointerDown(handle);
        fireEvent.pointerUp(handle);

        const row = screen.getByRole('button', { name: /清空畫面/ });
        fireEvent.click(row);
        fireEvent.click(await screen.findByRole('button', { name: '取消' }));
        await tick();
        expect(clear).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(row);

        fireEvent.click(row);
        fireEvent.click(await screen.findByRole('button', { name: '確認' }));
        expect(clear).toHaveBeenCalledTimes(1);
        vi.unstubAllGlobals();
    });
});

describe('快捷鍵說明', () => {
    afterEach(() => useUIStore.setState({ isHotkeyHelpOpen: false, islandStyle: 'original' }));

    it('非房間模式列出切換布局，不列房間模式按鍵', () => {
        useUIStore.setState({ isHotkeyHelpOpen: true, islandStyle: 'original' });
        render(<HotkeyHelpDialog />);
        expect(screen.getByText('切換布局')).toBeInTheDocument();
        expect(screen.queryByText('把第幾路放上舞台')).toBeNull();
    });

    it('房間模式改列舞台按鍵，不列切換布局', () => {
        useUIStore.setState({ isHotkeyHelpOpen: true, islandStyle: 'room' });
        render(<HotkeyHelpDialog />);
        expect(screen.getByText('切換舞台／平分畫面')).toBeInTheDocument();
        expect(screen.getByText('把第幾路放上舞台')).toBeInTheDocument();
        expect(screen.queryByText('切換布局')).toBeNull();
    });
});

describe('恢復上次畫面', () => {
    const setup = () => {
        const onRestore = vi.fn();
        const onDiscard = vi.fn();
        render(<RestoreSessionPrompt open streamCount={4} onRestore={onRestore} onDiscard={onDiscard} />);
        return { onRestore, onDiscard };
    };

    it('Esc 等同「重新開始」', () => {
        const { onRestore, onDiscard } = setup();
        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        expect(onDiscard).toHaveBeenCalled();
        expect(onRestore).not.toHaveBeenCalled();
    });

    it('按「恢復」先呼叫 onRestore', () => {
        const { onRestore, onDiscard } = setup();
        fireEvent.click(screen.getByRole('button', { name: '恢復' }));
        expect(onRestore).toHaveBeenCalledTimes(1);
        expect(onRestore.mock.invocationCallOrder[0]).toBeLessThan(onDiscard.mock.invocationCallOrder[0] ?? Infinity);
    });
});
