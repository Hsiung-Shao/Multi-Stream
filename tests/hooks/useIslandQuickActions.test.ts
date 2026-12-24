// 動態島快速收藏：Kick 不收藏，要讓使用者知道
import { renderHook, act } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { toast, addFavorite } = vi.hoisted(() => ({
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
    addFavorite: vi.fn(async (_url: string, _name: string, _category: string | null) => ({ success: true, message: '' })),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../src/features/favorites/FavoritesService', () => ({ favoritesService: { addFavorite } }));

import i18n from '../../src/i18n/i18n';
import { useIslandQuickActions } from '../../src/hooks/useIslandQuickActions';
import { useStreamStore } from '../../src/store/useStreamStore';
import type { StreamData } from '../../src/utils/streamUtils';

const mk = (id: number, platform: StreamData['platform'], channelId: string) =>
    ({ id, platform, channelId, videoId: '', originalUrl: '', chatVisible: true }) as StreamData;

async function quickSave(streams: StreamData[]) {
    useStreamStore.setState({ streams });
    const { result } = renderHook(() => useIslandQuickActions());
    await act(() => result.current.handleQuickSave());
}

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => { vi.clearAllMocks(); });

describe('快速收藏與 Kick', () => {
    it('混合平台：只收藏其他平台，並說明略過幾個 Kick', async () => {
        await quickSave([mk(1, 'twitch', 'demo_channel'), mk(2, 'kick', 'demo_kick')]);

        expect(addFavorite.mock.calls.map(c => c[0])).toEqual(['https://twitch.tv/demo_channel']);
        expect(toast.success.mock.calls).toEqual([['已收藏 1 個串流']]);
        expect(toast.info.mock.calls).toEqual([['有 1 個 Kick 直播沒有收藏']]);
    });

    it('只有 Kick：不收藏也不顯示成功', async () => {
        await quickSave([mk(2, 'kick', 'demo_kick')]);

        expect(addFavorite).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
        expect(toast.info.mock.calls).toEqual([['目前不能收藏 Kick 直播']]);
    });
});
