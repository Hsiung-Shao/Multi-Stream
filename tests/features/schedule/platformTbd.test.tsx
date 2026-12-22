// 平台未定場次（specs/schedule-platform-undecided）：卡片不宣稱平台、兩個平台要觀眾選、只有一個直接用、篩選、開台後照實際平台
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor, act } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const h = vi.hoisted(() => ({
    addStream: vi.fn(async (_url: string, _opts?: unknown) => ({ success: true })),
    track: { scheduleWatch: vi.fn() },
}));
vi.mock('../../../src/store/useStreamStore', () => ({ useStreamStore: { getState: () => ({ streams: [], addStream: h.addStream }) } }));
vi.mock('../../../src/utils/analytics', () => ({ logEvent: vi.fn(), track: h.track }));

import { ScheduleCardActionsContext, SlotRow, type ScheduleCardActions } from '../../../src/features/schedule/ScheduleCard';
import { DayBands } from '../../../src/features/schedule/DayBands';
import { useWatchOnCanvas } from '../../../src/features/schedule/useWatchOnCanvas';
import { DEFAULT_FILTERS, filterStreams } from '../../../src/features/schedule/filters';
import { platformOptions, thumbnailUrl, watchUrl } from '../../../src/features/schedule/streamLinks';
import { splitPersonStreams, type PersonStreamRow } from '../../../src/features/schedule/personSource';
import type { ScheduleChannel, ScheduleStream } from '../../../src/features/schedule/types';

const NOW = Date.parse('2026-10-14T10:00:00+08:00');
const START = '2026-10-14T12:00:00.000Z';
const YT = 'UC0000000000000000000001';
const both: ScheduleChannel = { name: '兩台', nationality: 'TW', youtube: YT, twitch: 'liangtai' };
const ytOnly: ScheduleChannel = { name: '單台', nationality: 'TW', youtube: YT };
const tbd: ScheduleStream = { vtuber_id: 'v1', platform: 'youtube', external_id: 'post:UgkxTbd:1', source: 'community_post', status: 'scheduled', title: '雜談', scheduled_start: START, platform_tbd: true };

const actions = (watch = vi.fn()): ScheduleCardActions => ({ watch, busyKey: null, isFavorite: () => false, toggleFavorite: vi.fn() });

function renderRow(channel: ScheduleChannel, stream = tbd, a = actions()) {
    const onToggle = vi.fn();
    const view = render(
        <ScheduleCardActionsContext.Provider value={a}>
            <ul><SlotRow stream={stream} channel={channel} now={NOW} selected={false} onToggle={onToggle} /></ul>
        </ScheduleCardActionsContext.Provider>,
    );
    return { ...view, onToggle, watch: a.watch };
}

const main = () => screen.getByRole('button', { name: /雜談/ });

beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('zh-TW');
});

describe('平台未定的卡片', () => {
    it('顯示「平台未定」、頭像沒有平台色點', () => {
        const { container } = renderRow(both);
        expect(screen.getByText('平台未定')).toBeInTheDocument();
        expect(container.querySelector('[data-platform-dot]')).toBeNull();
    });

    it('已定平台的場次沒有標籤、有色點', () => {
        const { container } = renderRow(both, { ...tbd, platform_tbd: undefined });
        expect(screen.queryByText('平台未定')).toBeNull();
        expect(container.querySelector('[data-platform-dot]')).not.toBeNull();
    });

    it('時段檢視的頭像格也寫平台未定、沒有色點', () => {
        const { container } = render(<DayBands streams={[tbd]} channels={{ v1: both }} now={NOW} selected={new Set()} onToggle={() => {}} />);
        expect(screen.getByText('平台未定')).toBeInTheDocument();
        expect(container.querySelector('[data-platform-dot]')).toBeNull();
    });

    it('兩個平台都有：點整列先出現兩個選項，選了才觀看', async () => {
        const { watch } = renderRow(both);
        fireEvent.click(main());
        expect(watch).not.toHaveBeenCalled();
        expect(await screen.findByRole('menuitem', { name: 'YouTube' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('menuitem', { name: 'Twitch' }));
        expect(watch).toHaveBeenCalledWith(tbd, both, 'twitch');
    });

    it('兩個平台都有：鍵盤 Enter 也開得了選單', async () => {
        renderRow(both);
        fireEvent.keyDown(main(), { key: 'Enter' });
        expect(await screen.findByRole('menuitem', { name: 'Twitch' })).toBeInTheDocument();
    });

    it('兩個平台都有：勾選也要先選平台', async () => {
        const { onToggle } = renderRow(both);
        fireEvent.click(screen.getByRole('checkbox', { name: '選取 兩台' }));
        expect(onToggle).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('menuitem', { name: 'YouTube' }));
        expect(onToggle).toHaveBeenCalledWith(tbd, 'youtube');
    });

    it('兩個平台都有：「開原站」是選單，選項連到各自頻道', async () => {
        renderRow(both);
        fireEvent.click(screen.getByRole('button', { name: '開啟 YouTube 或 Twitch 頻道' }));
        expect(await screen.findByRole('menuitem', { name: 'YouTube' })).toHaveAttribute('href', `https://www.youtube.com/channel/${YT}/live`);
        expect(screen.getByRole('menuitem', { name: 'Twitch' })).toHaveAttribute('href', 'https://www.twitch.tv/liangtai');
    });

    it('只有一個平台：直接觀看、沒有選單，原站連結指向那個頻道', () => {
        const { watch } = renderRow(ytOnly);
        fireEvent.click(main());
        expect(watch).toHaveBeenCalledWith(tbd, ytOnly);
        expect(screen.queryByRole('menu')).toBeNull();
        expect(screen.getByRole('link', { name: '在 YouTube 開啟' })).toHaveAttribute('href', `https://www.youtube.com/channel/${YT}/live`);
    });
});

describe('平台解析', () => {
    it('開台後一律照 platform，不再是未定', () => {
        const live: ScheduleStream = { ...tbd, status: 'live', platform: 'twitch', external_id: '999', source: 'twitch_live' };
        expect(platformOptions(live, both)).toEqual(['twitch']);
    });

    it('未定又有兩個平台時沒有單一網址與預覽圖', () => {
        expect(watchUrl(tbd, both)).toBeNull();
        expect(thumbnailUrl({ ...tbd, platform: 'twitch' }, both)).toBeNull();
    });

    it('篩選某平台時，只有實況主有那個平台才列出', () => {
        const channels = { v1: both, v2: ytOnly };
        const list = [tbd, { ...tbd, vtuber_id: 'v2', external_id: 'post:UgkxTbd:2' }];
        const snapshot = { version: 1 as const, generated_at: START, heavy_refreshed_at: START, channels, live: [], upcoming: list, recent: [] };
        const noFav = { youtube: new Set<string>(), twitch: new Set<string>() };
        const twitch = filterStreams(snapshot, 'upcoming', { ...DEFAULT_FILTERS, platform: 'twitch' }, noFav);
        expect(twitch.map((s) => s.vtuber_id)).toEqual(['v1']);
        expect(filterStreams(snapshot, 'upcoming', { ...DEFAULT_FILTERS, platform: 'youtube' }, noFav)).toHaveLength(2);
    });

    it('個人頁資料：週表貼文併進真實直播後不列成「也在 YouTube」', () => {
        const row = (o: Partial<PersonStreamRow> & Pick<PersonStreamRow, 'id' | 'status'>): PersonStreamRow => ({
            platform: 'youtube', external_id: o.id, source: 'yt_waiting_room', title: null, category: null,
            scheduled_start: null, actual_start: null, actual_end: null, merged_with: null, ...o,
        });
        const out = splitPersonStreams('v1', [
            row({ id: 'tw', status: 'live', platform: 'twitch', source: 'twitch_live', actual_start: START }),
            row({ id: 'p', status: 'scheduled', source: 'community_post', merged_with: 'tw', scheduled_start: START, platform_tbd: true }),
        ], NOW);
        expect(out.live).toHaveLength(1);
        expect(out.live[0].also).toBeUndefined();
    });
});

describe('useWatchOnCanvas', () => {
    it('觀眾選 Twitch：加入 Twitch 頻道，GA 事件記選的平台', async () => {
        const { result } = renderHook(() => useWatchOnCanvas('board'));
        await act(() => result.current.watch(tbd, both, 'twitch'));
        expect(h.addStream.mock.calls[0][0]).toBe('liangtai');
        expect(h.track.scheduleWatch).toHaveBeenCalledWith('twitch', 'scheduled', 'board', 'added');
    });

    it('只有 YouTube 的社群週表場次：畫布不收頻道網址，改在新分頁開頻道', async () => {
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);
        const { result } = renderHook(() => useWatchOnCanvas('board'));
        await act(() => result.current.watch(tbd, ytOnly));
        expect(open).toHaveBeenCalledWith(`https://www.youtube.com/channel/${YT}/live`, '_blank', 'noopener,noreferrer');
        await waitFor(() => expect(h.track.scheduleWatch).toHaveBeenCalledWith('youtube', 'scheduled', 'board', 'opened'));
        expect(h.addStream).not.toHaveBeenCalled();
        open.mockRestore();
    });
});
