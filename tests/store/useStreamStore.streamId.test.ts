/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useStreamStore } from '../../src/store/useStreamStore';

vi.mock('../../src/utils/apiLoader', () => ({
    apiLoader: {
        loadTwitchDataApi: vi.fn(),
        loadYouTubeDataApi: vi.fn(),
    },
}));

vi.mock('../../src/features/favorites/FavoritesService', () => ({
    favoritesService: {
        getFavorites: vi.fn(() => []),
    },
}));

describe('addStream 串流 ID', () => {
    beforeEach(() => {
        useStreamStore.setState({
            streams: [],
            layout: 2,
            chatLayout: 'none',
            canvasItems: [],
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('同一毫秒連續加入多個 Twitch 頻道，每台 ID 不重複、畫布各自對到自己的串流', async () => {
        // 分享連結逐一 await 加入、Twitch 路徑沒有 I/O：做出「全部落在同一毫秒」的條件
        vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

        const channels = ['ch01', 'ch02', 'ch03', 'ch04', 'ch05', 'ch06', 'ch07', 'ch08'];
        for (const ch of channels) {
            const result = await useStreamStore.getState().addStream(`https://www.twitch.tv/${ch}`);
            expect(result.success).toBe(true);
        }

        const { streams, canvasItems } = useStreamStore.getState();
        expect(streams.map(s => s.channelId)).toEqual(channels);

        const ids = streams.map(s => s.id);
        expect(new Set(ids).size).toBe(channels.length);

        // 每台串流恰好有一個畫布播放器指向它
        const streamItemContentIds = canvasItems
            .filter(i => i.type === 'stream' && i.contentId !== null)
            .map(i => i.contentId);
        expect([...streamItemContentIds].sort()).toEqual([...ids].sort());
    });
});
