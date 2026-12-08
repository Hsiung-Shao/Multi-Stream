// 聽滿門檻記成一次播放時送 song_play（openspec/changes/add-feature-analytics-events）：
// 規則與站上播放次數相同，30 分鐘內同一首只算一次；事件不帶歌曲代碼。
import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { track } = vi.hoisted(() => ({ track: { songPlay: vi.fn() } }));
vi.mock('../../../src/utils/analytics', () => ({ track }));

import { usePlayReporter } from '../../../src/features/songs/hooks/usePlayReporter';

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // 批次回報不要真的送出
    Object.defineProperty(navigator, 'sendBeacon', { value: vi.fn(() => true), configurable: true, writable: true });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('usePlayReporter 的 song_play', () => {
    it('第一次記成播放：送一次 song_play', () => {
        const { result } = renderHook(() => usePlayReporter());
        result.current('abcd1234');
        expect(track.songPlay).toHaveBeenCalledTimes(1);
        expect(track.songPlay).toHaveBeenCalledWith();
    });

    it('同一首再聽滿：不再送', () => {
        const { result } = renderHook(() => usePlayReporter());
        result.current('abcd1234');
        result.current('abcd1234');
        expect(track.songPlay).toHaveBeenCalledTimes(1);
    });

    it('不同首各送一次', () => {
        const { result } = renderHook(() => usePlayReporter());
        result.current('abcd1234');
        result.current('efgh5678');
        expect(track.songPlay).toHaveBeenCalledTimes(2);
    });

    it('10 分鐘後重聽同一首：不送；超過 30 分鐘後再聽：送', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(1_800_000_000_000);
        const { result } = renderHook(() => usePlayReporter());
        result.current('abcd1234');
        vi.setSystemTime(1_800_000_000_000 + 10 * 60_000);
        result.current('abcd1234');
        expect(track.songPlay).toHaveBeenCalledTimes(1);
        // 批次回報送出後，待送清單清空（站上每 60 秒或關頁時送）
        window.dispatchEvent(new Event('pagehide'));
        vi.setSystemTime(1_800_000_000_000 + 41 * 60_000);
        result.current('abcd1234');
        expect(track.songPlay).toHaveBeenCalledTimes(2);
    });
});
