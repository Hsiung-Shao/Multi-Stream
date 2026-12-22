// 個人週表頁：頭部資訊、直播中一鍵在畫布觀看（YouTube 優先）、合併標籤、週表預告、noindex、404
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../src/i18n/i18n';
import type { SchedulePerson } from '../../src/features/schedule/personSource';

const NOW = Date.parse('2026-09-29T04:00:00Z'); // 台北 12:00

const h = vi.hoisted(() => ({
    fetchPerson: vi.fn(),
    track: { scheduleFilterChange: vi.fn(), scheduleOpenMulti: vi.fn(), scheduleWatch: vi.fn() },
    addStream: vi.fn(async (_url: string, _opts?: unknown) => ({ success: true })),
}));
vi.mock('../../src/features/schedule/personSource', () => ({ fetchPerson: (slug: string) => h.fetchPerson(slug) }));
vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn(), track: h.track }));
vi.mock('../../src/store/useStreamStore', () => ({
    useStreamStore: Object.assign(
        (selector: (s: { streams: unknown[] }) => unknown) => selector({ streams: [] }),
        { getState: () => ({ streams: [], addStream: h.addStream }) },
    ),
}));

import { SchedulePersonPage } from '../../src/components/Pages/SchedulePersonPage';
import { useUIStore } from '../../src/store/useUIStore';

function person(overrides: Partial<SchedulePerson> = {}): SchedulePerson {
    return {
        id: 'v1',
        indexable: true,
        channel: { name: '台一', nationality: 'TW', group: '子午計畫', slug: 'taione', youtube: 'UC0000000000000000000001', twitch: 'taione' },
        live: [{
            vtuber_id: 'v1', platform: 'youtube', external_id: 'TaiOneLive01', source: 'yt_waiting_room', status: 'live', title: '同步雜談',
            actual_start: '2026-09-29T03:00:00Z',
            // 同時併入 Twitch 直播與 Twitch 週表：標籤只出現一次
            also: [{ platform: 'twitch', external_id: '999', source: 'twitch_live' }, { platform: 'twitch', external_id: 'seg-0', source: 'twitch_schedule' }],
        }],
        upcoming: [
            { vtuber_id: 'v1', platform: 'twitch', external_id: 'seg-1', source: 'twitch_schedule', status: 'scheduled', category: 'Just Chatting', scheduled_start: '2026-09-29T12:00:00Z' },
        ],
        recent: [
            { vtuber_id: 'v1', platform: 'youtube', external_id: 'TaiOneEnded', source: 'yt_waiting_room', status: 'ended', title: '昨晚歌回', actual_end: '2026-09-28T16:00:00Z' },
        ],
        ...overrides,
    };
}

function renderPage(slug = 'taione') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={client}>
            <SchedulePersonPage slug={slug} />
        </QueryClientProvider>,
    );
}

const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

describe('SchedulePersonPage', () => {
    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        await i18n.changeLanguage('zh-TW');
        vi.clearAllMocks();
        useUIStore.setState({ page: 'schedule:taione' });
        h.fetchPerson.mockResolvedValue(person());
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('頭部：名字、團體與地區、頻道連結；title 帶名字、一律 noindex', async () => {
        renderPage();
        expect(await screen.findByRole('heading', { level: 1, name: '台一' })).toBeInTheDocument();
        expect(screen.getByText('子午計畫 · 台灣')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /YouTube 頻道/ })).toHaveAttribute('href', 'https://www.youtube.com/channel/UC0000000000000000000001');
        expect(screen.getByRole('link', { name: /Twitch 頻道/ })).toHaveAttribute('href', 'https://www.twitch.tv/taione');
        expect(document.title).toBe('台一 開台時間與直播週表 - MultiStream Hub');
        expect(robots()).toMatch(/^noindex/);
        expect(h.fetchPerson).toHaveBeenCalledWith('taione');
    });

    it('直播中：合併卡標「也在 Twitch」，一鍵在畫布觀看加的是 YouTube 並切到畫布', async () => {
        renderPage();
        const live = await screen.findByRole('region', { name: /正在直播/ });
        expect(within(live).getByText('也在 Twitch')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '在畫布觀看' }));
        await waitFor(() => expect(h.addStream).toHaveBeenCalledTimes(1));
        expect(h.addStream.mock.calls[0][0]).toBe('https://www.youtube.com/watch?v=TaiOneLive01');
        await waitFor(() => expect(useUIStore.getState().page).toBe('canvas'));
        expect(h.track.scheduleWatch).toHaveBeenCalledWith('youtube', 'live', 'person', 'added');
    });

    it('接下來：Twitch 週表段標「週表預告」，沒有標題時顯示分類；名字不再連回自己', async () => {
        renderPage();
        const upcoming = await screen.findByRole('region', { name: /接下來 7 天/ });
        expect(within(upcoming).getByText('週表預告')).toBeInTheDocument();
        expect(within(upcoming).getByText('Just Chatting')).toBeInTheDocument();
        expect(document.querySelector('main a[href="/schedule/taione"]')).toBeNull();
        expect(within(screen.getByRole('region', { name: /最近 90 天/ })).getByText('昨晚歌回')).toBeInTheDocument();
    });

    it('JSON-LD：週表貼文不輸出 post: 影片網址；平台未定指向個人週表頁', async () => {
        h.fetchPerson.mockResolvedValue(person({
            live: [],
            upcoming: [
                { vtuber_id: 'v1', platform: 'youtube', external_id: 'post:UgkxA:1', source: 'community_post', status: 'scheduled', title: '已定平台', scheduled_start: '2026-09-29T12:00:00Z' },
                { vtuber_id: 'v1', platform: 'youtube', external_id: 'post:UgkxB:1', source: 'community_post', status: 'scheduled', title: '未定平台', scheduled_start: '2026-09-30T12:00:00Z', platform_tbd: true },
            ],
        }));
        renderPage();
        await screen.findByRole('heading', { level: 1, name: '台一' });
        const scripts = () => [...document.querySelectorAll('script[type="application/ld+json"]')].map((n) => n.textContent ?? '').join('');
        await waitFor(() => expect(scripts()).toContain('未定平台'));
        expect(scripts()).not.toContain('watch?v=post:');
        expect(scripts()).toContain('https://www.youtube.com/channel/UC0000000000000000000001/live');
        const blocks = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((n) => [JSON.parse(n.textContent ?? 'null')].flat());
        const events = JSON.stringify(blocks);
        expect(events).toMatch(/未定平台/);
        expect(events).toContain('/schedule/taione"');
    });

    it('不活躍：noindex，沒有場次時顯示說明', async () => {
        h.fetchPerson.mockResolvedValue(person({ indexable: false, live: [], upcoming: [], recent: [] }));
        renderPage();
        expect(await screen.findByText('最近沒有這位實況主的直播或排程。')).toBeInTheDocument();
        expect(robots()).toMatch(/^noindex/);
        expect(screen.queryByRole('button', { name: /在畫布觀看/ })).not.toBeInTheDocument();
    });

    it('查無此人：404 樣式、noindex、連回週表', async () => {
        h.fetchPerson.mockResolvedValue(null);
        renderPage('nobody');
        expect(await screen.findByRole('heading', { level: 1, name: '找不到這位實況主' })).toBeInTheDocument();
        expect(robots()).toMatch(/^noindex/);
        expect(screen.getByRole('link', { name: '回到開台週表' })).toHaveAttribute('href', '/zh-TW/schedule');
    });
});

// ---------- v1.3 C5：歌回區的「完整歌單」連結 ----------
describe('SchedulePersonPage 完整歌單連結（C5）', () => {
    const catalogVideo = (vtuberId: string) => ({
        v: 'songvideo01', t: '歌回一', d: '2026-09-20T12:00:00Z', vt: { i: vtuberId, n: '某人', img: null },
        s: [['abcd1234', 10, 200, '歌A', '原唱A', 0, null, null]],
    });
    let catalog: unknown[];
    let catalogFetched: () => boolean;

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        await i18n.changeLanguage('zh-TW');
        vi.clearAllMocks();
        useUIStore.setState({ page: 'schedule:taione' });
        h.fetchPerson.mockResolvedValue(person());
        catalog = [];
        const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('/api/songs/catalog')) return new Response(JSON.stringify(catalog), { status: 200, headers: { 'Content-Type': 'application/json' } });
            return new Response('{}', { status: 404 });
        });
        vi.stubGlobal('fetch', fetchMock);
        catalogFetched = () => fetchMock.mock.calls.some(([u]) => String(u).startsWith('/api/songs/catalog'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    it('這位有歌回時，歌回區有「完整歌單」連結，指向 /songs?vtuber=<person.id>', async () => {
        catalog = [catalogVideo('v1')];
        renderPage();
        expect(await screen.findByText('歌回一')).toBeInTheDocument();
        const link = await screen.findByRole('link', { name: /完整歌單/ });
        expect(link).toHaveAttribute('href', '/zh-TW/songs?vtuber=v1');
        expect(within(screen.getByRole('region', { name: /歌回/ })).getByRole('link', { name: /完整歌單/ })).toBe(link);
    });

    const manyVideos = (count: number) => Array.from({ length: count }, (_, i) => ({
        v: `song${String(i).padStart(7, '0')}`, t: `分頁歌回${i + 1}`, d: `2026-09-${String(28 - i).padStart(2, '0')}T12:00:00Z`,
        vt: { i: 'v1', n: '某人', img: null },
        s: [[`pg${String(i).padStart(6, '0')}`, 10, 200, `歌${i}`, '原唱', 0, null, null]],
    }));
    const songsRegion = () => screen.getByRole('region', { name: /歌回/ });

    it('歌回超過一頁時分頁：一頁 12 支，換頁後捲動區回到頂端', async () => {
        catalog = manyVideos(14);
        renderPage();
        expect(await screen.findByText('分頁歌回1')).toBeInTheDocument();
        expect(within(songsRegion()).getAllByRole('link', { name: '全部播放' })).toHaveLength(12);
        expect(screen.queryByText('分頁歌回13')).toBeNull();

        const viewport = () => songsRegion().querySelector<HTMLElement>('[data-radix-scroll-area-viewport]')!;
        viewport().scrollTop = 200;
        const pager = within(songsRegion()).getByRole('navigation', { name: '分頁' });
        fireEvent.click(within(pager).getByRole('button', { name: '下一頁' }));

        expect(await screen.findByText('分頁歌回13')).toBeInTheDocument();
        expect(within(songsRegion()).getAllByRole('link', { name: '全部播放' })).toHaveLength(2);
        expect(screen.queryByText('分頁歌回1')).toBeNull();
        expect(viewport().scrollTop).toBe(0);
        expect(within(songsRegion()).getByRole('button', { name: '下一頁' })).toHaveAttribute('aria-disabled', 'true');
    });

    it('只有一頁時不顯示分頁列；展開鈕同時備有「查看歌曲」「收合歌曲」', async () => {
        catalog = manyVideos(2);
        renderPage();
        expect(await screen.findByText('分頁歌回1')).toBeInTheDocument();
        expect(within(songsRegion()).queryByRole('navigation', { name: '分頁' })).toBeNull();
        const summaries = songsRegion().querySelectorAll('summary');
        expect(summaries).toHaveLength(2);
        expect(summaries[0]).toHaveTextContent('查看歌曲');
        expect(summaries[0]).toHaveTextContent('收合歌曲');
    });

    it('目錄是空的時不顯示連結', async () => {
        renderPage();
        await screen.findByRole('heading', { level: 1, name: '台一' });
        await waitFor(() => expect(catalogFetched()).toBe(true));
        await settle();
        expect(screen.queryByRole('link', { name: /完整歌單/ })).toBeNull();
    });

    it('目錄只有別人的歌回時不顯示連結', async () => {
        catalog = [catalogVideo('someone-else')];
        renderPage();
        await screen.findByRole('heading', { level: 1, name: '台一' });
        await waitFor(() => expect(catalogFetched()).toBe(true));
        await settle();
        expect(screen.queryByRole('link', { name: /完整歌單/ })).toBeNull();
    });
});
