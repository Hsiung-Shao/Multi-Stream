// 空畫布「觀看首頁」資料：精選、收藏區、推薦排序、即將開台
import { describe, it, expect } from 'vitest';
import {
    buildWatchHome,
    favoriteThumbnail,
    liveFavoritesForEmptyState,
    FEATURED_MAX,
    UPCOMING_WINDOW_MS,
} from '../../../src/features/canvasHome/watchHome';
import type { FavoriteStream } from '../../../src/features/favorites/types';
import type { ScheduleChannel, ScheduleSnapshot, ScheduleStream } from '../../../src/features/schedule/types';

const NOW = Date.parse('2026-12-09T12:00:00Z');
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();
const minsLater = (m: number) => new Date(NOW + m * 60_000).toISOString();

const fav = (id: string, extra: Partial<FavoriteStream> = {}): FavoriteStream => ({
    id, name: id, url: `https://www.twitch.tv/${id}`, platform: 'twitch', channelId: id, addedAt: '2026-01-01', isLive: true, ...extra,
});

const ch = (name: string, extra: Partial<ScheduleChannel> = {}): ScheduleChannel => ({ name, nationality: 'TW', ...extra });

const live = (vtuber_id: string, startedMinsAgo: number, extra: Partial<ScheduleStream> = {}): ScheduleStream => ({
    vtuber_id, platform: 'youtube', external_id: `vid${vtuber_id}`.padEnd(11, 'x').slice(0, 11), source: 'yt_waiting_room',
    status: 'live', actual_start: minsAgo(startedMinsAgo), ...extra,
});

const upcoming = (vtuber_id: string, inMins: number, extra: Partial<ScheduleStream> = {}): ScheduleStream => ({
    vtuber_id, platform: 'youtube', external_id: `up${vtuber_id}`.padEnd(11, 'x').slice(0, 11), source: 'yt_waiting_room',
    status: 'scheduled', scheduled_start: minsLater(inMins), ...extra,
});

const snap = (channels: Record<string, ScheduleChannel>, liveList: ScheduleStream[], up: ScheduleStream[] = []): ScheduleSnapshot => ({
    version: 1, generated_at: minsAgo(1), channels, live: liveList, upcoming: up, recent: [],
});

describe('liveFavoritesForEmptyState', () => {
    it('只留正在直播的，觀眾多的在前', () => {
        const out = liveFavoritesForEmptyState([
            fav('off', { isLive: false }),
            fav('unknown', { isLive: null }),
            fav('small', { viewerCount: 10 }),
            fav('big', { viewerCount: 900 }),
        ]);
        expect(out.map((f) => f.id)).toEqual(['big', 'small']);
    });

    it('同一個頻道收藏了兩筆（舊資料）只留一張，頻道名大小寫不同也算同一個', () => {
        const out = liveFavoritesForEmptyState([
            fav('a1', { channelId: 'yuzumi_neon', viewerCount: 5 }),
            fav('a2', { channelId: 'Yuzumi_Neon', viewerCount: 5 }),
            fav('b', { channelId: 'other', viewerCount: 1 }),
        ]);
        expect(out.map((f) => f.id)).toEqual(['a1', 'b']);
    });
});

describe('favoriteThumbnail', () => {
    it('YouTube 用直播影片 ID、Twitch 用 login 預覽圖、拿不到回 null', () => {
        expect(favoriteThumbnail(fav('y', { platform: 'youtube', liveVideoId: 'abcdefghijk' }))).toBe('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
        expect(favoriteThumbnail(fav('Tw_1', { channelId: 'Tw_1' }))).toBe('https://static-cdn.jtvnw.net/previews-ttv/live_user_tw_1-640x360.jpg');
        expect(favoriteThumbnail(fav('y2', { platform: 'youtube', liveVideoId: null, videoId: null }))).toBeNull();
        expect(favoriteThumbnail(fav('o', { platform: 'other' }))).toBeNull();
        // 不合法的 ID 不拼進網址
        expect(favoriteThumbnail(fav('y3', { platform: 'youtube', liveVideoId: '"><img' }))).toBeNull();
    });
});

describe('buildWatchHome', () => {
    it('沒有收藏、沒有 snapshot：全部空的', () => {
        const h = buildWatchHome([], null, NOW);
        expect(h).toEqual({ featured: [], favorites: [], recommended: [], personal: false, upcoming: [] });
    });

    it('沒有收藏：精選取推薦前幾名（企業勢優先，再依開播新到舊），推薦列表扣掉精選', () => {
        const channels: Record<string, ScheduleChannel> = {};
        const list: ScheduleStream[] = [];
        for (let i = 0; i < 8; i++) {
            channels[`v${i}`] = ch(`v${i}`, i % 2 === 0 ? { agency: 'A社' } : {});
            list.push(live(`v${i}`, i * 10));
        }
        const h = buildWatchHome([], snap(channels, list), NOW);
        expect(h.personal).toBe(false);
        expect(h.featured).toHaveLength(FEATURED_MAX);
        // 企業勢（偶數）在前，各自依開播新到舊
        expect(h.featured.map((c) => c.name)).toEqual(['v0', 'v2', 'v4', 'v6', 'v1']);
        expect(h.recommended.map((c) => c.name)).toEqual(['v3', 'v5', 'v7']);
        expect(h.favorites).toEqual([]);
    });

    it('有收藏在開：精選是收藏；推薦不含收藏，和收藏同公司（含合作）＞同團體＞其他', () => {
        const channels = {
            me: ch('我推', { twitch: 'oshi', agency: 'A社', group: 'G團' }),
            sameAgency: ch('同公司', { agency: 'A社' }),
            collab: ch('合作', { agency: 'B社', collabs: ['A社'] }),
            sameGroup: ch('同團', { group: 'G團' }),
            other: ch('其他'),
        };
        const list = [
            live('other', 1),
            live('sameGroup', 2),
            live('sameAgency', 30),
            live('collab', 3),
            live('me', 5, { platform: 'twitch', external_id: '123' }),
        ];
        const h = buildWatchHome([fav('oshi', { viewerCount: 50 })], snap(channels, list), NOW);
        expect(h.featured.map((c) => c.key)).toEqual(['fav:oshi']);
        expect(h.favorites).toHaveLength(1); // 收藏自己的狀態已涵蓋，週表那場不重複列
        expect(h.favorites[0].avatar).toBeNull();
        expect(h.personal).toBe(true);
        expect(h.recommended.map((c) => [c.name, c.reason])).toEqual([
            ['合作', 'agency'],
            ['同公司', 'agency'],
            ['同團', 'group'],
            ['其他', null],
        ]);
    });

    it('收藏沒在直播，但週表看到它在開：列進收藏區（schedule 卡），且算推薦依據', () => {
        const channels = {
            me: ch('我推', { youtube: 'UCme', agency: 'A社' }),
            mate: ch('同事', { agency: 'A社' }),
        };
        const favs = [fav('m', { platform: 'youtube', url: 'https://www.youtube.com/channel/UCme', channelId: 'UCme', isLive: false })];
        const h = buildWatchHome(favs, snap(channels, [live('me', 3), live('mate', 1)]), NOW);
        expect(h.favorites.map((c) => [c.kind, c.name])).toEqual([['schedule', '我推']]);
        expect(h.featured.map((c) => c.name)).toEqual(['我推']);
        expect(h.recommended.map((c) => [c.name, c.reason])).toEqual([['同事', 'agency']]);
    });

    it('拿不到加入畫布輸入的場次（Twitch 沒有 login）不列出', () => {
        const channels = { t: ch('沒有login') };
        const h = buildWatchHome([], snap(channels, [live('t', 1, { platform: 'twitch', external_id: '9' })]), NOW);
        expect(h.featured).toEqual([]);
    });

    it('即將開台：只取接下來 6 小時、有確定時間、依時間先後，標出收藏', () => {
        const channels = { a: ch('A', { youtube: 'UCa' }), b: ch('B'), c: ch('C'), d: ch('D') };
        const up = [
            upcoming('b', 120),
            upcoming('a', 30),
            upcoming('c', UPCOMING_WINDOW_MS / 60_000 + 10), // 超過 6 小時
            upcoming('d', 60, { time_tbd: true }),
            upcoming('d', -60), // 已過開台時間
        ];
        const favs = [fav('a', { platform: 'youtube', channelId: 'UCa', url: 'https://www.youtube.com/channel/UCa', isLive: false })];
        const h = buildWatchHome(favs, snap(channels, [], up), NOW);
        expect(h.upcoming.map((c) => [c.name, c.isFavorite])).toEqual([['A', true], ['B', false]]);
    });

    it('還沒開台的 Twitch 場次不用預覽圖（會是 Twitch 的離線灰圖），退回頭像；YouTube 待機室照常有縮圖', () => {
        const channels = { t: ch('T', { twitch: 'tlogin', avatar: 'https://example.com/a.png' }), y: ch('Y') };
        const h = buildWatchHome([], snap(channels, [], [
            upcoming('t', 10, { platform: 'twitch', external_id: 'sched-1', source: 'twitch_schedule' }),
            upcoming('y', 20),
        ]), NOW);
        expect(h.upcoming.map((c) => [c.name, c.thumbnail])).toEqual([
            ['T', null],
            ['Y', expect.stringContaining('i.ytimg.com')],
        ]);
        expect(h.upcoming[0].avatar).toBe('https://example.com/a.png');
    });
});
