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

/** 已同意 Cookie、GA 還沒啟動（gtag.js 還沒載好）的正式站 */
async function loadAnalytics() {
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
    return import('../../src/utils/analytics');
}

async function liveAnalytics() {
    const a = await loadAnalytics();
    await a.initGA();
    gtag.mockClear();
    return a;
}

/** 同一個瀏覽器再開一個分頁：模組狀態各自獨立，localStorage 與時鐘共用 */
async function openAnotherTab() {
    vi.resetModules();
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

    it('logEvent 沒給 value 時不帶 value', async () => {
        const a = await liveAnalytics();
        a.logEvent('Favorites', 'open_panel', 'island');
        a.logEvent('Favorites', 'batch_import', 'text_input', 3);
        expect(sent()).toEqual([
            ['open_panel', { event_category: 'Favorites', event_label: 'island' }],
            ['batch_import', { event_category: 'Favorites', event_label: 'text_input', value: 3 }],
        ]);
    });

    it('加入收藏只帶平台，不帶使用者自填的名稱', async () => {
        const { track } = await liveAnalytics();
        track.addFavorite('twitch');
        expect(sent()).toEqual([['add_favorite', { platform: 'twitch' }]]);
    });

    it('帳號事件：登入方式放 method（GA4 建議事件的參數）、原因放 reason、入口放 entry_point', async () => {
        const { track } = await liveAnalytics();
        track.signUp('google');
        track.login('twitch');
        track.loginError('external_failure');
        track.logout('kicked');
        track.accountLink('discord');
        track.accountLinkError('identity_already_exists');
        track.accountUnlink('google');
        track.twoFactorEnable();
        track.twoFactorDisable('backup_code');
        track.accountDelete();
        expect(sent()).toEqual([
            ['sign_up', { method: 'google' }],
            ['login', { method: 'twitch' }],
            ['login_error', { reason: 'external_failure' }],
            ['logout', { reason: 'kicked' }],
            ['account_link', { method: 'discord' }],
            ['account_link_error', { reason: 'identity_already_exists' }],
            ['account_unlink', { method: 'google' }],
            ['two_factor_enable', {}],
            ['two_factor_disable', { entry_point: 'backup_code' }],
            ['account_delete', {}],
        ]);
    });

    it('功能事件：只帶種類與數量，不帶使用者填的內容、歌曲或選項', async () => {
        const { track } = await liveAnalytics();
        track.contributeSubmit('schedule');
        track.reportSubmit('missing_vtuber');
        track.songSubmit('revision', 3);
        track.songPlay();
        track.announcementRespond('survey');
        track.viewSearchResults('某某', 5, 'youtube');
        expect(sent()).toEqual([
            ['contribute_submit', { kind: 'schedule' }],
            ['report_submit', { kind: 'missing_vtuber' }],
            ['song_submit', { kind: 'revision', song_count: 3 }],
            ['song_play', {}],
            ['announcement_respond', { kind: 'survey' }],
            ['view_search_results', { search_term: '某某', result_count: 5, platform: 'youtube' }],
        ]);
    });
});

describe('使用者屬性', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => vi.restoreAllMocks());

    const calls = () => gtag.mock.calls.filter((c) => c[0] !== 'config');
    const signedIn = ['set', 'user_properties', { login_state: 'signed_in' }];

    it('GA 啟動前設定的屬性在啟動後套用，排在補送的事件之前', async () => {
        const a = await loadAnalytics();
        a.setUserProperties({ login_state: 'signed_in' });
        a.track.login('twitch');
        expect(calls()).toEqual([]);
        await a.initGA();
        expect(calls()).toEqual([signedIn, ['event', 'login', { method: 'twitch' }]]);
    });

    it('啟動前改過幾次：只套用最後的值，不同屬性都保留', async () => {
        const a = await loadAnalytics();
        a.setUserProperties({ login_state: 'anon', visitor_type: 'new' });
        a.setUserProperties({ login_state: 'signed_in' });
        await a.initGA();
        expect(calls()).toEqual([['set', 'user_properties', { login_state: 'signed_in', visitor_type: 'new' }]]);
    });

    it('本機與預覽站（mock 模式）：啟動前設定的屬性在啟動時印出來', async () => {
        const a = await loadAnalytics();
        localStorage.setItem('ms_internal_user', '1');
        const info = vi.spyOn(console, 'info').mockImplementation(() => {});
        a.setUserProperties({ login_state: 'anon' });
        expect(info).not.toHaveBeenCalled();
        await a.initGA();
        expect(info).toHaveBeenCalledWith('[GA4 Mock]', 'set user_properties', { login_state: 'anon' });
        expect(calls()).toEqual([]);
    });

    it('啟動後設定的屬性立刻套用', async () => {
        const a = await liveAnalytics();
        a.setUserProperties({ login_state: 'signed_in' });
        expect(calls()).toEqual([signedIn]);
    });

    it('沒同意 Cookie 時不送；之後按接受才套用', async () => {
        const a = await loadAnalytics();
        localStorage.removeItem('cookie_consent');
        await a.initGA();
        a.setUserProperties({ login_state: 'signed_in' });
        expect(calls()).toEqual([]);
        a.setTrackingConsent(true);
        await vi.waitFor(() => expect(calls()).toContainEqual(signedIn));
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

    it('離開分頁時才送的事件（session_pause、session_end、分頁隱藏時的 web_vitals）不送也不補，回來後的第一個事件照樣補 page_view', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 31 * MINUTE;
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        a.sendSessionPause(120);
        a.sendWebVital({ name: 'CLS', value: 0.01, rating: 'good', debugTarget: '', landingPath: '/' });
        a.sendSessionEnd(120, 2);
        expect(names()).toEqual(['page_view']);
        visibility.mockReturnValue('visible');
        a.sendSessionResume();
        expect(names()).toEqual(['page_view', 'page_view', 'session_resume']);
    });

    it('分頁還看得到時定案的 web_vitals（LCP 在第一次點擊定案）照樣補 page_view 後送出', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 31 * MINUTE;
        a.sendWebVital({ name: 'LCP', value: 1800, rating: 'good', debugTarget: 'img.hero', landingPath: '/' });
        expect(names()).toEqual(['page_view', 'page_view', 'web_vitals']);
    });

    it('閒置後關閉追蹤只送 tracking_disabled，不補 page_view，也不留下上一個事件的時間', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        expect(localStorage.getItem('ga_last_event_at')).toBe(String(now));
        now += 31 * MINUTE;
        a.disableTracking();
        expect(names()).toEqual(['page_view', 'tracking_disabled']);
        expect(localStorage.getItem('ga_last_event_at')).toBeNull();
    });

    it('另一個分頁一直有事件時，工作階段沒有過期：這個分頁不補 page_view、離開類事件照送', async () => {
        const tabA = await liveAnalytics();
        tabA.logPageView();
        const tabB = await openAnotherTab();
        tabB.logPageView();
        for (let i = 0; i < 4; i++) {
            now += 10 * MINUTE;
            tabA.sendStreamHeartbeat({ streamCount: 1, platforms: 'twitch', totalWatchSeconds: 60, isActive: true });
        }
        gtag.mockClear();
        tabB.sendSessionEnd(10, 1);
        tabB.sendSessionResume();
        expect(names()).toEqual(['session_end', 'session_resume']);
    });

    it('所有分頁都閒置超過 30 分鐘才算過期', async () => {
        const tabA = await liveAnalytics();
        tabA.logPageView();
        const tabB = await openAnotherTab();
        tabB.logPageView();
        now += 31 * MINUTE;
        gtag.mockClear();
        tabB.sendSessionResume();
        tabA.sendSessionResume();
        expect(names()).toEqual(['page_view', 'session_resume', 'session_resume']);
    });

    it('30 分鐘內的 session_end 照常送', async () => {
        const a = await liveAnalytics();
        a.logPageView();
        now += 5 * MINUTE;
        a.sendSessionEnd(120, 2);
        expect(names()).toEqual(['page_view', 'session_end']);
    });
});
