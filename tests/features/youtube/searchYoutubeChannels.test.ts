// YouTube 頻道搜尋：查不到回空陣列，查詢失敗回 null（呼叫端要分得出「沒有結果」與「沒查成」）。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { searchYoutubeChannels } from '../../../src/features/youtube/searchYoutubeChannels';

const channel = { channelId: 'UC1', title: 'One', thumbnail: null, subscriber: 10, isVtuber: true, nationality: 'TW' };
const respond = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

afterEach(() => { vi.unstubAllGlobals(); });

describe('searchYoutubeChannels', () => {
    it('查到頻道：回傳頻道陣列', async () => {
        respond({ channels: [channel] });
        expect(await searchYoutubeChannels('one')).toEqual([channel]);
    });

    it('查不到：回空陣列', async () => {
        respond({ channels: [] });
        expect(await searchYoutubeChannels('nobody')).toEqual([]);
    });

    it('空白查詢字：不發請求，回空陣列', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        expect(await searchYoutubeChannels('   ')).toEqual([]);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('伺服器回 500：回 null', async () => {
        respond({ error: 'boom' }, 500);
        expect(await searchYoutubeChannels('one')).toBeNull();
    });

    it('網路錯誤：回 null', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
        expect(await searchYoutubeChannels('one')).toBeNull();
    });

    it('回應沒有 channels 陣列：回 null', async () => {
        respond({ ok: true });
        expect(await searchYoutubeChannels('one')).toBeNull();
    });
});
