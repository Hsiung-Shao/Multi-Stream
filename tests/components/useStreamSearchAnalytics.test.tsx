// 「加入直播」搜尋框的 view_search_results（openspec/changes/add-feature-analytics-events）：
// 結果出現才送，帶查詢字／筆數／平台；網址、像 Email 的查詢字、同組重複、失敗與過期請求都不送。
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { track, mockSearchTwitch, mockSearchYoutube } = vi.hoisted(() => ({
    track: { viewSearchResults: vi.fn() },
    mockSearchTwitch: vi.fn(),
    mockSearchYoutube: vi.fn(),
}));

vi.mock('../../src/utils/analytics', () => ({ track }));
vi.mock('../../src/store/useStreamStore', () => ({
    useStreamStore: (selector: (s: { addStream: () => void }) => unknown) => selector({ addStream: vi.fn() }),
    MAX_STREAMS: 16,
    MAX_STREAMS_REACHED: 'maxStreamsReached',
}));
vi.mock('../../src/store/useUIStore', () => ({
    useUIStore: (selector: (s: object) => unknown) =>
        selector({ isSearchFocused: false, setSearchFocused: vi.fn() }),
}));
vi.mock('../../src/features/twitch/TwitchService', () => ({ twitchService: { searchChannels: mockSearchTwitch } }));
vi.mock('../../src/features/youtube/searchYoutubeChannels', () => ({ searchYoutubeChannels: mockSearchYoutube }));

import { useStreamSearch, SEARCH_DEBOUNCE_MS } from '../../src/components/Navigation/useStreamSearch';

const twitchHit = (login: string) => ({ id: login, displayName: login, login, isLive: true, gameName: 'Music', url: `https://www.twitch.tv/${login}` });
const youtubeHit = (id: string) => ({ channelId: id, title: id, thumbnail: null, subscriber: 1000, isVtuber: true, nationality: 'TW' });

/** 讓防抖計時、動態 import 的搜尋模組與搜尋 promise 都跑完 */
const flush = async (ms = SEARCH_DEBOUNCE_MS + 100) => {
    await act(async () => { vi.advanceTimersByTime(ms); });
    for (let i = 0; i < 3; i++) {
        await act(async () => { await vi.dynamicImportSettled(); await Promise.resolve(); });
    }
};
const setup = () => renderHook(() => useStreamSearch({ onError: vi.fn() }));
type Hook = ReturnType<typeof setup>;
const type = (h: Hook, value: string) => act(() => { h.result.current.changeQuery(value); });
const toYoutube = (h: Hook) => act(() => { h.result.current.togglePlatform(); });

beforeEach(() => {
    vi.useFakeTimers();
    track.viewSearchResults.mockReset();
    mockSearchTwitch.mockReset().mockResolvedValue([]);
    mockSearchYoutube.mockReset().mockResolvedValue([]);
});
afterEach(() => { vi.useRealTimers(); });

describe('搜尋結果出現時送 view_search_results', () => {
    it('Twitch 有結果：送一次，帶查詢字、筆數、平台', async () => {
        mockSearchTwitch.mockResolvedValue([twitchHit('a'), twitchHit('b')]);
        const h = setup();
        type(h, 'abc');
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['abc', 2, 'twitch']]);
    });

    it('YouTube 有結果：platform 是 youtube', async () => {
        mockSearchYoutube.mockResolvedValue([youtubeHit('UC1'), youtubeHit('UC2'), youtubeHit('UC3')]);
        const h = setup();
        toYoutube(h);
        type(h, '某某');
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['某某', 3, 'youtube']]);
    });

    it('沒有結果：result_count 是 0', async () => {
        const h = setup();
        type(h, 'nobody');
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['nobody', 0, 'twitch']]);
    });

    it('查詢字前後的空白不帶進事件', async () => {
        const h = setup();
        type(h, '  abc  ');
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['abc', 0, 'twitch']]);
    });
});

describe('不送的情況', () => {
    it('貼網址：不是搜尋，不送', async () => {
        const h = setup();
        type(h, 'https://www.twitch.tv/somechannel');
        await flush();
        expect(mockSearchTwitch).not.toHaveBeenCalled();
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('查詢字像 Email：不送（搜尋照做）', async () => {
        mockSearchTwitch.mockResolvedValue([twitchHit('a')]);
        const h = setup();
        type(h, 'someone@example.com');
        await flush();
        expect(mockSearchTwitch).toHaveBeenCalledTimes(1);
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('@handle 開頭的 YouTube 代稱不算 Email：照送', async () => {
        const h = setup();
        toYoutube(h);
        type(h, '@somehandle');
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['@somehandle', 0, 'youtube']]);
    });

    it.each(['jerry.chen@gmail', 'jerry.chen@', 'jerry.chen＠gmail.com', 'someone@localhost'])('打到一半或全形 @ 的 Email「%s」：不送', async (term) => {
        const h = setup();
        type(h, term);
        await flush();
        expect(mockSearchTwitch).toHaveBeenCalledTimes(1);
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('YouTube 搜尋失敗（回 null）：不送，畫面當成沒有結果', async () => {
        mockSearchYoutube.mockResolvedValue(null);
        const h = setup();
        toYoutube(h);
        type(h, 'abc');
        await flush();
        expect(mockSearchYoutube).toHaveBeenCalledTimes(1);
        expect(h.result.current.results).toEqual([]);
        expect(h.result.current.showResults).toBe(true);
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('YouTube 搜尋失敗後對同一個查詢字重搜成功：送真正的結果', async () => {
        mockSearchYoutube.mockResolvedValueOnce(null).mockResolvedValueOnce([youtubeHit('UC1')]);
        const h = setup();
        toYoutube(h);
        type(h, 'abc');
        await flush();
        await act(async () => { await h.result.current.submit(); });
        await flush();
        expect(track.viewSearchResults.mock.calls).toEqual([['abc', 1, 'youtube']]);
    });

    it.each(['Twitch.tv/somechannel', 'Youtu.be/dQw4w9WgXcQ', 'trovo.live/xqc'])('搜尋框沒認出來的網址「%s」：照樣搜尋，但不送', async (term) => {
        const h = setup();
        type(h, term);
        await flush();
        expect(mockSearchTwitch).toHaveBeenCalledTimes(1);
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it.each(['kick.com/demo_kick', 'https://player.kick.com/demo_kick', 'Kick.com/demo_kick'])('貼上 Kick 網址「%s」：不拿去搜尋、沒有結果清單', async (term) => {
        const h = setup();
        type(h, term);
        await flush();
        expect(mockSearchTwitch).not.toHaveBeenCalled();
        expect(h.result.current.showResults).toBe(false);
    });

    it('結果回來時搜尋框已經不在畫面上：不送', async () => {
        let resolveSearch!: (v: unknown[]) => void;
        mockSearchTwitch.mockImplementationOnce(() => new Promise((r) => { resolveSearch = r; }));
        const h = setup();
        type(h, 'abc');
        await flush();
        h.unmount();
        await act(async () => { resolveSearch([twitchHit('a')]); await Promise.resolve(); });
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('搜尋丟例外：不送', async () => {
        mockSearchTwitch.mockRejectedValue(new Error('boom'));
        const h = setup();
        type(h, 'abc');
        await flush();
        expect(mockSearchTwitch).toHaveBeenCalledTimes(1);
        expect(track.viewSearchResults).not.toHaveBeenCalled();
    });

    it('結果回來前已經改了查詢字（舊請求過期）：舊的不送，只送新的', async () => {
        let resolveOld!: (v: unknown[]) => void;
        mockSearchTwitch.mockImplementationOnce(() => new Promise((r) => { resolveOld = r; }));
        mockSearchTwitch.mockResolvedValueOnce([twitchHit('new')]);
        const h = setup();
        type(h, 'abc');
        await flush();
        type(h, 'abcd');
        await flush();
        await act(async () => { resolveOld([twitchHit('old1'), twitchHit('old2')]); await Promise.resolve(); });
        expect(track.viewSearchResults.mock.calls).toEqual([['abcd', 1, 'twitch']]);
    });

    it('結果回來前切了平台（舊請求過期）：舊的不送', async () => {
        let resolveOld!: (v: unknown[]) => void;
        mockSearchTwitch.mockImplementationOnce(() => new Promise((r) => { resolveOld = r; }));
        const h = setup();
        type(h, 'abc');
        await flush();
        toYoutube(h);
        await act(async () => { resolveOld([twitchHit('old')]); await Promise.resolve(); });
        expect(track.viewSearchResults.mock.calls.filter((c) => c[2] === 'twitch')).toEqual([]);
    });
});

describe('同一個搜尋框對同一組（查詢字, 平台）只送一次', () => {
    it('結果出現後對同一個查詢字再按 Enter 重新搜尋：不再多送', async () => {
        const h = setup();
        toYoutube(h);
        type(h, '某某');
        await flush();
        expect(track.viewSearchResults).toHaveBeenCalledTimes(1);
        await act(async () => { await h.result.current.submit(); });
        await flush();
        expect(mockSearchYoutube).toHaveBeenCalledTimes(2);
        expect(track.viewSearchResults).toHaveBeenCalledTimes(1);
    });

    it('查詢字改了就再送', async () => {
        const h = setup();
        type(h, 'abc');
        await flush();
        type(h, 'abcd');
        await flush();
        expect(track.viewSearchResults.mock.calls.map((c) => c[0])).toEqual(['abc', 'abcd']);
    });

    it('清空輸入後再搜同一個字：再送', async () => {
        const h = setup();
        type(h, 'abc');
        await flush();
        act(() => { h.result.current.clear(); });
        await flush();
        type(h, 'abc');
        await flush();
        expect(track.viewSearchResults).toHaveBeenCalledTimes(2);
    });

    it('切平台再切回來搜同一個字：再送', async () => {
        const h = setup();
        type(h, 'abc');
        await flush();
        toYoutube(h);
        await flush();
        expect(track.viewSearchResults.mock.calls.map((c) => c[2])).toEqual(['twitch', 'youtube']);
        act(() => { h.result.current.togglePlatform(); });
        await flush();
        expect(track.viewSearchResults.mock.calls.map((c) => c[2])).toEqual(['twitch', 'youtube', 'twitch']);
    });
});
