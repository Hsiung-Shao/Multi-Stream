// 空畫布的觀看首頁（2026-12-09：像 Twitch 首頁，依收藏有在開台的內容顯示；沒有收藏退回週表上正在直播）
// 原 EmptyStateFavorites（2026-09 只列出正在直播的收藏）的行為一併保留在這裡：點一下加入、多選一次加入、下播／刪除時勾選數跟著扣。
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import i18n from '../../src/i18n/i18n';
import type { FavoriteStream } from '../../src/features/favorites/types';
import type { ScheduleSnapshot } from '../../src/features/schedule/types';

const loadFavoritesToCanvas = vi.fn(async (favs: FavoriteStream[]) => favs.length);
// 限時跨年頁籤看的是真實時間；這裡固定成沒有活動，活動本身由 tests/features/events 驗證
vi.mock('../../src/features/events/newYear2027', async (orig) => ({
    ...(await orig<typeof import('../../src/features/events/newYear2027')>()),
    buildNyeEntries: () => ({ special: [], vtuber: [], concert: [], fireworks: [], world: [] }),
}));
vi.mock('../../src/features/favorites/loadFavoritesToCanvas', () => ({
    loadFavoritesToCanvas: (favs: FavoriteStream[]) => loadFavoritesToCanvas(favs),
}));

const fetchSnapshot = vi.fn<() => Promise<ScheduleSnapshot>>();
vi.mock('../../src/features/schedule/snapshotSource', () => ({
    fetchSnapshot: () => fetchSnapshot(),
}));

const watch = vi.fn(async () => 'added');
vi.mock('../../src/features/schedule/useWatchOnCanvas', () => ({
    useWatchOnCanvas: () => ({ watch, busyKey: null }),
}));

import { CanvasEmptyState } from '../../src/components/Canvas/CanvasEmptyState';

const fav = (id: string, name: string, extra: Partial<FavoriteStream> = {}): FavoriteStream => ({
    id, name, url: `https://www.twitch.tv/${name}`, platform: 'twitch', addedAt: '2026-01-01', isLive: true, ...extra,
});
const seed = (list: FavoriteStream[]) => localStorage.setItem('favoriteStreams', JSON.stringify(list));

const EMPTY: ScheduleSnapshot = { version: 1, generated_at: new Date().toISOString(), channels: {}, live: [], upcoming: [], recent: [] };
const withLive = (): ScheduleSnapshot => ({
    ...EMPTY,
    channels: {
        v1: { name: '週表甲', nationality: 'TW', youtube: 'UCa', agency: 'A社' },
        v2: { name: '週表乙', nationality: 'TW', twitch: 'yi' },
    },
    live: [
        { vtuber_id: 'v1', platform: 'youtube', external_id: 'aaaaaaaaaaa', source: 'yt_waiting_room', status: 'live', title: '甲的直播', actual_start: new Date().toISOString() },
        { vtuber_id: 'v2', platform: 'twitch', external_id: '1', source: 'twitch_live', status: 'live', title: '乙的直播', actual_start: new Date().toISOString() },
    ],
});

function renderHome(): void {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    render(<CanvasEmptyState />, { wrapper: wrap });
}

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    localStorage.clear();
    loadFavoritesToCanvas.mockClear();
    watch.mockClear();
    fetchSnapshot.mockReset();
});

describe('觀看首頁：退回功能介紹', () => {
    it('沒有收藏、週表沒人在開：維持功能介紹與中央輸入框', async () => {
        fetchSnapshot.mockResolvedValue(EMPTY);
        renderHome();
        expect(await screen.findByText('功能介紹')).toBeInTheDocument();
        expect(document.querySelector('[data-tour="quick-add"]')).not.toBeNull();
    });

    it('週表載入失敗、收藏都沒在直播：維持功能介紹', async () => {
        fetchSnapshot.mockRejectedValue(new Error('down'));
        seed([fav('t', 'twch', { isLive: false })]);
        renderHome();
        // useScheduleSnapshot 失敗會重試一次（約 1 秒）才進錯誤狀態
        expect(await screen.findByText('功能介紹', undefined, { timeout: 4000 })).toBeInTheDocument();
        expect(screen.queryByText('你的收藏正在直播')).toBeNull();
    });
});

describe('觀看首頁：沒有收藏', () => {
    it('週表上有人在開：精選顯示週表場次，點「觀看」走 useWatchOnCanvas', async () => {
        fetchSnapshot.mockResolvedValue(withLive());
        renderHome();
        // 企業勢優先：甲在精選第一張（「觀看」要精確比對，搜尋框也有「開始觀看」）
        expect((await screen.findAllByText('週表甲')).length).toBeGreaterThan(0);
        expect(screen.queryByText('功能介紹')).toBeNull();
        // 只有兩場：都進精選，下方列表不重複（沒有列表標題）
        expect(screen.queryByText('週表上正在直播')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '觀看' }));
        await waitFor(() => expect(watch).toHaveBeenCalledTimes(1));
        expect((watch.mock.calls[0] as unknown[])[0]).toMatchObject({ vtuber_id: 'v1' });
    });
});

describe('觀看首頁：收藏正在直播（原 EmptyStateFavorites 行為）', () => {
    beforeEach(() => fetchSnapshot.mockResolvedValue(EMPTY));

    it('有收藏正在直播：收藏區取代功能介紹，並帶導覽錨點', async () => {
        seed([fav('1', 'a')]);
        renderHome();
        expect(await screen.findByText('你的收藏正在直播')).toBeInTheDocument();
        expect(screen.queryByText('功能介紹')).toBeNull();
        expect(document.querySelector('[data-tour="empty-favorites"]')).not.toBeNull();
    });

    it('點一下就加入該頻道', async () => {
        seed([fav('1', 'streamer', { viewerCount: 5 })]);
        renderHome();
        expect(await screen.findByRole('tab', { name: /你的收藏正在直播\s*1/ })).toHaveAttribute('aria-selected', 'true');
        // 精選與收藏區都有同一張；點收藏區那張
        const cards = screen.getAllByTitle('把 streamer 加入畫布');
        fireEvent.click(cards[cards.length - 1]);
        await waitFor(() => expect(loadFavoritesToCanvas).toHaveBeenCalledTimes(1));
        expect(loadFavoritesToCanvas.mock.calls[0][0].map((f: FavoriteStream) => f.id)).toEqual(['1']);
    });

    it('勾選多個後「加入所選（n）」一次加入', async () => {
        seed([fav('1', 'a'), fav('2', 'b'), fav('3', 'c')]);
        renderHome();
        await screen.findByText('你的收藏正在直播');
        expect(screen.queryByRole('button', { name: /加入所選/ })).toBeNull();
        fireEvent.click(screen.getByLabelText('選取 a'));
        fireEvent.click(screen.getByLabelText('選取 c'));
        const addSelected = screen.getByRole('button', { name: /加入所選/ });
        expect(addSelected).toHaveTextContent('加入所選（2）');
        fireEvent.click(addSelected);
        await waitFor(() => expect(loadFavoritesToCanvas).toHaveBeenCalledTimes(1));
        expect(loadFavoritesToCanvas.mock.calls[0][0].map((f: FavoriteStream) => f.id).sort()).toEqual(['1', '3']);
    });

    it('勾選後在別處刪掉或下播的收藏：「加入所選」只算仍在直播的', async () => {
        seed([fav('1', 'a'), fav('2', 'b'), fav('3', 'c')]);
        renderHome();
        await screen.findByText('你的收藏正在直播');
        fireEvent.click(screen.getByLabelText('選取 a'));
        fireEvent.click(screen.getByLabelText('選取 b'));
        fireEvent.click(screen.getByLabelText('選取 c'));
        expect(screen.getByRole('button', { name: /加入所選/ })).toHaveTextContent('加入所選（3）');
        // b 被刪掉、c 下播（收藏服務會廣播 favoritesUpdated）
        seed([fav('1', 'a'), fav('3', 'c', { isLive: false })]);
        await act(async () => { window.dispatchEvent(new Event('favoritesUpdated')); });
        expect(screen.getByRole('button', { name: /加入所選/ })).toHaveTextContent('加入所選（1）');
    });

    it('沒開播的收藏不列出', async () => {
        seed([fav('on', 'onair'), fav('off', 'offair', { isLive: false })]);
        renderHome();
        expect((await screen.findAllByText('onair')).length).toBeGreaterThan(0);
        expect(screen.queryByText('offair')).toBeNull();
    });
});

describe('觀看首頁：一屏放得下（2026-12-10）', () => {
    it('卡片列不往下長：一頁 4 張（測試環境量不到寬度用預設），左右翻頁', async () => {
        fetchSnapshot.mockResolvedValue(EMPTY);
        seed(['a', 'b', 'c', 'd', 'e', 'f'].map((n, i) => fav(String(i), n, { viewerCount: 100 - i })));
        renderHome();
        const tab = await screen.findByRole('tab', { name: /你的收藏正在直播/ });
        expect(screen.getAllByRole('listitem')).toHaveLength(4);
        expect(screen.queryByLabelText('選取 e')).toBeNull();
        const next = screen.getAllByRole('button', { name: '下一個' }).at(-1)!;
        fireEvent.click(next);
        expect(screen.getAllByRole('listitem')).toHaveLength(2);
        expect(screen.getByLabelText('選取 e')).toBeInTheDocument();
        expect(next).toBeDisabled();
        expect(tab).toHaveAttribute('data-tour', 'empty-favorites');
    });

    it('頁籤切換：收藏與週表上正在直播分開列', async () => {
        fetchSnapshot.mockResolvedValue({
            ...withLive(),
            channels: { ...withLive().channels, v3: { name: '週表丙', nationality: 'TW', youtube: 'UCc' } },
            live: [...withLive().live,
                { vtuber_id: 'v3', platform: 'youtube', external_id: 'ccccccccccc', source: 'yt_waiting_room', status: 'live', title: '丙的直播', actual_start: new Date().toISOString() }],
        });
        seed([fav('1', 'a')]);
        renderHome();
        await screen.findByRole('tab', { name: /你的收藏正在直播/ });
        // 收藏在開時精選是收藏，週表三場都在第二個頁籤（收藏不在週表名單上，標題是「週表上正在直播」）
        fireEvent.click(await screen.findByRole('tab', { name: /週表上正在直播\s*3/ }));
        expect(screen.getByRole('tab', { name: /週表上正在直播/ })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByText('丙的直播')).toBeInTheDocument();
        expect(screen.queryByLabelText('選取 a')).toBeNull();
    });
});

describe('觀看首頁：平台標籤（2026-12-11）', () => {
    it('縮圖角落標出平台：週表的 YouTube／Twitch 場次各自標名', async () => {
        fetchSnapshot.mockResolvedValue(withLive());
        renderHome();
        await screen.findAllByText('週表甲');
        // 精選只顯示目前那一張（甲＝YouTube）；切到下一張才是乙（Twitch）
        expect(screen.getByText('YouTube')).toBeInTheDocument();
        fireEvent.click(screen.getAllByRole('button', { name: '下一個' })[0]);
        expect(await screen.findByText('Twitch')).toBeInTheDocument();
    });
});
