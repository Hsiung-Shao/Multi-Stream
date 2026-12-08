/**
 * @vitest-environment-options {"url":"https://multistreaming.org/"}
 */
// GA4 報表量到的三個失真來源（2026-12-08）：
// 1. 事件參數叫 source：GA4 當成流量來源，工作階段來源變成 settings／prompt
// 2. page_path 帶查詢字串：報表的網頁路徑變成 /?hl=en-US?hl=en-US
// 3. 閒置超過 30 分鐘後的事件開出沒有 page_view 的工作階段：到達網頁 (not set)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let gtag: ReturnType<typeof vi.fn>;
let now: number;

async function liveAnalytics() {
    vi.resetModules();
    localStorage.setItem('cookie_consent', 'accepted');
    gtag = vi.fn();
    (window as unknown as { gtag: unknown }).gtag = gtag;
    vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
        queueMicrotask(() => (node as unknown as HTMLScriptElement).onload?.(new Event('load')));
        return node;
    });
    now = 1_800_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const a = await import('../../src/utils/analytics');
    await a.initGA();
    gtag.mockClear();
    return a;
}

const sent = () => gtag.mock.calls.filter((c) => c[0] === 'event').map((c) => [c[1], c[2]] as [string, Record<string, unknown>]);
const names = () => sent().map(([name]) => name);
const MINUTE = 60_000;

describe('GA4 事件參數不撞保留字', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => vi.restoreAllMocks());

    it('每個 track.* 事件與 tracking_disabled 都不帶流量來源保留字，value 只會是數字', async () => {
        const a = await liveAnalytics();
        for (const helper of Object.values(a.track)) (helper as (...args: unknown[]) => void)('a', 'b', 'c', 'd');
        a.disableTracking();
        expect(names()).toHaveLength(Object.keys(a.track).length + 1);
        for (const [name, params] of sent()) {
            for (const reserved of ['source', 'medium', 'campaign', 'term', 'content']) {
                expect(params, `${name} 帶了保留字 ${reserved}`).not.toHaveProperty(reserved);
            }
            if ('value' in params) expect(typeof params.value, `${name} 的 value`).toBe('number');
        }
    });

    it('換畫布外殼、週表觀看、建立歌單的來源改放 entry_point', async () => {
        const { track } = await liveAnalytics();
        track.canvasShellSwitch('original', 'room', 'prompt');
        track.scheduleWatch('twitch', 'live', 'board', 'added');
        track.songPlaylistCreate('queue', 5);
        expect(sent()).toEqual([
            ['canvas_shell_switch', { from: 'original', to: 'room', entry_point: 'prompt' }],
            ['schedule_watch', { platform: 'twitch', status: 'live', entry_point: 'board', result: 'added' }],
            ['song_playlist_create', { entry_point: 'queue', song_count: 5 }],
        ]);
    });

    it('週表篩選的值放 filter_value', async () => {
        const { track } = await liveAnalytics();
        track.scheduleFilterChange('day', 'mon');
        expect(sent()).toEqual([['schedule_filter_change', { filter: 'day', filter_value: 'mon' }]]);
    });

    it('加入收藏只帶平台，不帶使用者自填的名稱', async () => {
        const { track } = await liveAnalytics();
        track.addFavorite('twitch');
        expect(sent()).toEqual([['add_favorite', { platform: 'twitch' }]]);
    });
});

describe('page_view', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => {
        vi.restoreAllMocks();
        window.history.replaceState(null, '', '/');
    });

    it('page_path 不含查詢字串，page_location 保留', async () => {
        const a = await liveAnalytics();
        window.history.replaceState(null, '', '/canvas?streams=tw:a&utm_source=x');
        a.logPageView();
        expect(sent()).toEqual([['page_view', expect.objectContaining({
            page_path: '/canvas',
            page_location: 'https://multistreaming.org/canvas?streams=tw:a&utm_source=x',
        })]]);
    });
});

describe('閒置超過 30 分鐘後的事件', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => vi.restoreAllMocks());

    it('先補一個 page_view 再送事件', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 31 * MINUTE;
        a.sendSessionResume();
        expect(names()).toEqual(['page_view', 'page_view', 'session_resume']);
    });

    it('30 分鐘內不補', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 29 * MINUTE;
        a.sendSessionResume();
        expect(names()).toEqual(['page_view', 'session_resume']);
    });

    it('每個事件都重新起算：一直有事件就不補', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        for (let i = 0; i < 3; i++) {
            now += 20 * MINUTE;
            a.sendStreamHeartbeat({ streamCount: 1, platforms: 'twitch', totalWatchSeconds: 60, isActive: true });
        }
        expect(names()).toEqual(['page_view', 'stream_heartbeat', 'stream_heartbeat', 'stream_heartbeat']);
    });

    it('離開分頁時才送的事件（session_pause、session_end、web_vitals）不送也不補，回來後的第一個事件照樣補 page_view', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 31 * MINUTE;
        a.sendSessionPause(120);
        a.sendWebVital({ name: 'CLS', value: 0.01, rating: 'good', debugTarget: '', landingPath: '/' });
        a.sendSessionEnd(120, 2);
        expect(names()).toEqual(['page_view']);
        a.sendSessionResume();
        expect(names()).toEqual(['page_view', 'page_view', 'session_resume']);
    });

    it('30 分鐘內的 session_end 照常送', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 5 * MINUTE;
        a.sendSessionEnd(120, 2);
        expect(names()).toEqual(['page_view', 'session_end']);
    });
});
