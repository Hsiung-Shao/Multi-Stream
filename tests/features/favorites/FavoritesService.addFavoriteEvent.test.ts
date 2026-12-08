// 加入收藏原本沒有任何 GA4 事件（track.addFavorite 有定義、沒有人呼叫）。
// 只帶平台：收藏名稱可以是使用者自填的暱稱，不送出去。
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FavoritesService } from '../../../src/features/favorites/FavoritesService';
import { track } from '../../../src/utils/analytics';

vi.mock('../../../src/utils/analytics', () => ({ track: { addFavorite: vi.fn() } }));
vi.mock('../../../src/features/backup', () => ({ backupService: { scheduleBackup: vi.fn() } }));
vi.mock('../../../src/utils/youtubeApi', () => ({
    youtubeApi: {
        resolveChannelByHandle: vi.fn().mockResolvedValue(null),
        checkChannelLiveStatus: vi.fn().mockResolvedValue({ isLive: false }),
        getChannelTitleFromChannelId: vi.fn().mockResolvedValue(null),
    },
}));
vi.mock('../../../src/features/youtube/YouTubeChannelRepository', () => ({
    getCachedChannel: vi.fn().mockResolvedValue(null),
}));

let list: any[] = [];
let service: FavoritesService;

beforeEach(() => {
    vi.clearAllMocks();
    list = [];
    service = new FavoritesService();
    (service as any).favRepo = {
        getList: () => list,
        add: (item: any) => { list.push(item); },
    };
});

describe('加入收藏的 GA4 事件', () => {
    it('加入成功送 add_favorite，只帶平台', async () => {
        const result = await service.addFavorite('https://www.twitch.tv/shroud', 'My nickname');
        expect(result.success).toBe(true);
        expect(track.addFavorite).toHaveBeenCalledTimes(1);
        expect(track.addFavorite).toHaveBeenCalledWith('twitch');
    });

    it('已經收藏過而沒加入時不送', async () => {
        await service.addFavorite('https://www.twitch.tv/shroud');
        const again = await service.addFavorite('https://www.twitch.tv/Shroud');
        expect(again.success).toBe(false);
        expect(track.addFavorite).toHaveBeenCalledTimes(1);
    });
});
