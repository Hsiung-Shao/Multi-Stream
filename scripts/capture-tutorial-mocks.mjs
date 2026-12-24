// 教學截圖用的假資料與請求路由（scripts/capture-tutorial.mjs 使用）。
// 所有帳號、實況主、頻道、聊天內容都是虛構的；任何非本機請求只會「就地回應假資料」或「被擋掉」。

import sharp from 'sharp';
import { handleEmbed } from '../functions/embed/schedule/[slug].js';
import { handleCard } from '../functions/embed/schedule/[slug]/card.js';
import { personStreamsFromRow } from '../functions/lib/schedule-person.js';

/** 假 Supabase：.invalid 網域保證解析不到，就算漏攔也連不出去 */
export const FAKE_SUPABASE_URL = 'https://tutorial-demo.invalid';
const FAKE_SUPABASE_HOST = 'tutorial-demo.invalid';
/** supabase-js 預設 storage key：sb-<hostname 第一段>-auth-token */
export const FAKE_SESSION_KEY = 'sb-tutorial-demo-auth-token';

export const DEMO_SLUG = 'mira-demo';
export const DEMO_NAME = 'Mira Demo';
const DEMO_VTUBER_ID = '00000000-0000-4000-8000-00000000d3e0';
const DEMO_USER_ID = '00000000-0000-4000-8000-0000000000aa';

// ---------------------------------------------------------------------------
// 各語言的假文字（場次標題、投稿標題、帳號名稱）
// ---------------------------------------------------------------------------
const TEXT = {
    'zh-TW': {
        user: '示範帳號',
        titles: ['【雜談】週末聊聊天', '【歌回】晚安歌枠', '【遊戲】新作初見', '【雜談】早安閒聊', '【企劃】觀眾投票挑戰'],
        subs: [['schedule', 'Mira Demo 下週週表', 'approved'], ['report', '直播時間標錯了', 'fixed'], ['feedback', '希望週表能匯出行事曆', 'open']],
    },
    en: {
        user: 'Demo Viewer',
        titles: ['Weekend chat', 'Goodnight karaoke', 'First playthrough', 'Morning chat', 'Viewer poll challenge'],
        subs: [['schedule', 'Mira Demo next week', 'approved'], ['report', 'Wrong start time', 'fixed'], ['feedback', 'Calendar export, please', 'open']],
    },
    'zh-CN': {
        user: '示范账号',
        titles: ['【杂谈】周末聊聊天', '【歌回】晚安歌会', '【游戏】新作初见', '【杂谈】早安闲聊', '【企划】观众投票挑战'],
        subs: [['schedule', 'Mira Demo 下周日程', 'approved'], ['report', '直播时间标错了', 'fixed'], ['feedback', '希望日程能导出日历', 'open']],
    },
    ja: {
        user: 'デモユーザー',
        titles: ['【雑談】週末おしゃべり', '【歌枠】おやすみ歌枠', '【ゲーム】新作初見プレイ', '【雑談】朝のおしゃべり', '【企画】視聴者投票チャレンジ'],
        subs: [['schedule', 'Mira Demo 来週の配信予定', 'approved'], ['report', '配信時間の誤り', 'fixed'], ['feedback', 'カレンダー書き出しが欲しい', 'open']],
    },
    ko: {
        user: '데모 계정',
        titles: ['주말 잡담', '굿나잇 노래 방송', '신작 첫 플레이', '아침 잡담', '시청자 투표 챌린지'],
        subs: [['schedule', 'Mira Demo 다음 주 일정', 'approved'], ['report', '방송 시간 오류', 'fixed'], ['feedback', '캘린더 내보내기 요청', 'open']],
    },
};
export const textFor = (lang) => TEXT[lang] ?? TEXT.en;

// ---------------------------------------------------------------------------
// 時間（以台北時間整點排場次，讓週表看起來像真的）
// ---------------------------------------------------------------------------
const H = 3_600_000;
const DAY = 24 * H;
/** 台北時間某天 hh:00 的 UTC 毫秒（dayOffset 以台北今天為 0） */
function taipeiAt(dayOffset, hour) {
    const now = Date.now();
    const tp = new Date(now + 8 * H);
    const base = Date.UTC(tp.getUTCFullYear(), tp.getUTCMonth(), tp.getUTCDate()) - 8 * H;
    return base + dayOffset * DAY + hour * H;
}
const iso = (ms) => new Date(ms).toISOString();

/** 未來 7 天的排程（不放直播中：直播中會顯示縮圖，縮圖必須來自第三方） */
function demoSchedule(lang) {
    const t = textFor(lang).titles;
    return [
        { day: 0, hour: 21, title: t[0], platform: 'youtube' },
        { day: 1, hour: 22, title: t[1], platform: 'youtube' },
        { day: 3, hour: 20, title: t[2], platform: 'twitch' },
        { day: 4, hour: 9, title: t[3], platform: 'youtube' },
        { day: 6, hour: 21, title: t[4], platform: 'youtube' },
    ].map((s, i) => ({ ...s, start: taipeiAt(s.day, s.hour), id: `demo-${i}` }));
}

// ---------------------------------------------------------------------------
// 驗證用：「平台未定」的場次。只有 journey 給了 routeState.platformTbd（個人頁／嵌入）或快照回應（週表頁）才會出現
// ---------------------------------------------------------------------------
export const TBD_DEMO = { both: 'Both Two', tubeOnly: 'Tube Only', twitchLogin: 'both_two', youtube: 'UCdemoTbdBoth000000000001', youtubeOnly: 'UCdemoTbdTube000000000002' };

/** 週表頁快照：明天三場——兩個平台都有的未定、只有 YouTube 的未定、一般 YouTube 待機室。soon：改成一小時後起（畫布首頁只列幾小時內的） */
export function demoTbdSnapshot({ soon = false } = {}) {
    const at = (hour) => iso(soon ? Date.now() + (hour - 19) * H : taipeiAt(1, hour));
    const post = (id, vtuberId, title, hour) => ({
        vtuber_id: vtuberId, platform: 'youtube', external_id: `post:${id}:1`, source: 'community_post', status: 'scheduled',
        title, scheduled_start: at(hour), platform_tbd: true,
    });
    return {
        version: 1,
        generated_at: iso(Date.now()),
        heavy_refreshed_at: iso(Date.now()),
        channels: {
            'tbd-both': { name: TBD_DEMO.both, nationality: 'TW', youtube: TBD_DEMO.youtube, twitch: TBD_DEMO.twitchLogin },
            'tbd-tube': { name: TBD_DEMO.tubeOnly, nationality: 'TW', youtube: TBD_DEMO.youtubeOnly },
        },
        live: [],
        upcoming: [
            post('demoBoth', 'tbd-both', 'Board TBD both', 20),
            post('demoTube', 'tbd-tube', 'Board TBD tube', 21),
            { vtuber_id: 'tbd-tube', platform: 'youtube', external_id: 'demoWaiting', source: 'yt_waiting_room', status: 'scheduled', title: 'Board regular', scheduled_start: at(22) },
        ],
        recent: [],
    };
}

/** 個人頁／嵌入的場次列。tbd.merged：另放一場 Twitch 直播中＋被併進它的週表貼文（開台後的樣子） */
function tbdPersonRows(lang, tbd) {
    const rows = demoStreamRows(lang);
    const first = { ...rows.active[0], source: 'community_post', external_id: 'post:demoTbd:1', platform: 'youtube', platform_tbd: true };
    const active = [first, ...rows.active.slice(1)];
    if (tbd.merged) {
        const started = iso(Date.now() - 30 * 60_000);
        active.unshift(
            { ...first, id: 'demo-live', platform: 'twitch', external_id: 'demolive1', source: 'twitch_live', status: 'live', platform_tbd: false, title: 'Now on Twitch', scheduled_start: null, actual_start: started },
            { ...first, id: 'demo-forecast', external_id: 'post:demoForecast:1', merged_with: 'demo-live', scheduled_start: started },
        );
    }
    return { active, past: rows.past };
}

/** 嵌入／週表圖用的 resolveSchedulePerson found 形狀 */
function demoFoundPerson(lang, tbd) {
    if (tbd) {
        const streams = personStreamsFromRow({ active: tbdPersonRows(lang, tbd).active.filter((s) => !s.merged_with), recent: [], recent_count: [{ count: 0 }] }, Date.now());
        return { kind: 'found', name: DEMO_NAME, image: null, indexable: true, youtube: null, twitch: null, streams, related: null };
    }
    const upcoming = demoSchedule(lang)
        .filter((s) => s.start > Date.now())
        .map((s) => ({ title: s.title, platform: s.platform, start: iso(s.start) }));
    return {
        kind: 'found',
        name: DEMO_NAME,
        image: null,
        indexable: true,
        youtube: null,
        twitch: null,
        streams: { live: [], upcoming, recent: [], recentTotal: 0, upcomingTotal: upcoming.length },
        related: null,
    };
}

/** 個人週表頁（PostgREST）的場次列 */
function demoStreamRows(lang, { ended = true } = {}) {
    const active = demoSchedule(lang)
        .filter((s) => s.start > Date.now())
        .map((s) => ({
            id: s.id, platform: s.platform, external_id: `demo${s.id.replace(/\D/g, '')}xx`, source: 'youtube_api', status: 'scheduled',
            title: s.title, category: null, scheduled_start: iso(s.start), time_tbd: false, actual_start: null, actual_end: null,
            merged_with: null, vod_id: null, vod_status: null,
        }));
    const t = textFor(lang).titles;
    const past = ended ? [1, 2, 4].map((d, i) => ({
        id: `demo-past-${i}`, platform: 'youtube', external_id: `demopast${i}x`, source: 'youtube_api', status: 'ended',
        title: t[(i + 2) % t.length], category: null, scheduled_start: iso(taipeiAt(-d, 21)), time_tbd: false,
        actual_start: iso(taipeiAt(-d, 21)), actual_end: iso(taipeiAt(-d, 23)), merged_with: null, vod_id: null, vod_status: 'missing',
    })) : [];
    return { active, past };
}

// ---------------------------------------------------------------------------
// 假登入 session（JWT 不簽名：前端只解 payload 看 aal）
// ---------------------------------------------------------------------------
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function fakeJwt(aal) {
    const now = Math.floor(Date.now() / 1000);
    return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({
        sub: DEMO_USER_ID, aud: 'authenticated', role: 'authenticated', aal, amr: [{ method: 'oauth', timestamp: now }],
        exp: now + 30 * 86400, iat: now, session_id: '00000000-0000-4000-8000-00000000beef', email: 'viewer@example.com',
    })}.ZmFrZS1zaWduYXR1cmU`;
}

export function fakeUser(lang) {
    const name = textFor(lang).user;
    return {
        id: DEMO_USER_ID, aud: 'authenticated', role: 'authenticated', email: 'viewer@example.com',
        app_metadata: { provider: 'twitch', providers: ['twitch', 'google'] },
        user_metadata: { full_name: name, name },
        identities: [
            { id: 'demo-twitch', identity_id: 'demo-twitch', user_id: DEMO_USER_ID, provider: 'twitch', identity_data: {}, created_at: '2026-11-01T00:00:00Z' },
            { id: 'demo-google', identity_id: 'demo-google', user_id: DEMO_USER_ID, provider: 'google', identity_data: {}, created_at: '2026-11-02T00:00:00Z' },
        ],
        factors: [],
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
    };
}

export function fakeSession(lang, { aal = 'aal1' } = {}) {
    const now = Math.floor(Date.now() / 1000);
    return {
        access_token: fakeJwt(aal), token_type: 'bearer', expires_in: 30 * 86400, expires_at: now + 30 * 86400,
        refresh_token: 'demo-refresh-token', user: fakeUser(lang),
    };
}

// ---------------------------------------------------------------------------
// 第三方內容的替身
// ---------------------------------------------------------------------------

/** 假 Twitch Player SDK：建立一個顯示示意畫面的 iframe，事件立即回報 READY／PLAYING，其餘方法都是空操作 */
const FAKE_TWITCH_SDK = `(() => {
  const EV = { READY: 'ready', PLAYING: 'playing', PLAY: 'play', PAUSE: 'pause', ENDED: 'ended', ONLINE: 'online', OFFLINE: 'offline' };
  class Player {
    constructor(target, opts) {
      const el = typeof target === 'string' ? document.getElementById(target) : target;
      this._ch = (opts && opts.channel) || 'demo';
      this._l = {};
      this._vol = 0.5; this._muted = !!(opts && opts.muted);
      const f = document.createElement('iframe');
      f.setAttribute('frameborder', '0');
      f.style.cssText = 'width:100%;height:100%;border:0;display:block;';
      f.src = 'https://player.twitch.tv/?channel=' + encodeURIComponent(this._ch) + '&__tutorial=1';
      el.appendChild(f);
      setTimeout(() => { this._emit(EV.READY); this._emit(EV.PLAYING); }, 50);
      return new Proxy(this, { get: (t, k) => (k in t ? t[k] : (() => undefined)) });
    }
    _emit(e) { (this._l[e] || []).forEach((fn) => { try { fn(); } catch (_) {} }); }
    addEventListener(e, fn) { (this._l[e] = this._l[e] || []).push(fn); }
    removeEventListener(e, fn) { this._l[e] = (this._l[e] || []).filter((x) => x !== fn); }
    getVolume() { return this._vol; } setVolume(v) { this._vol = v; }
    getMuted() { return this._muted; } setMuted(m) { this._muted = !!m; }
    isPaused() { return false; } play() {} pause() {}
    getChannel() { return this._ch; } setChannel(c) { this._ch = c; }
    getCurrentTime() { return 0; } getQualities() { return []; } setQuality() {}
    getPlaybackStats() { return {}; } getEnded() { return false; }
  }
  Object.assign(Player, EV);
  window.Twitch = window.Twitch || {};
  window.Twitch.Player = Player;
  window.Twitch.Embed = Player;
})();`;

/** 直播畫面示意：純 CSS 插畫（不是任何真實直播） */
function fakePlayerHtml(channel) {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;font-family:system-ui,sans-serif}
.s{position:absolute;inset:0;background:linear-gradient(180deg,#1e1b4b 0%,#4c1d95 45%,#be185d 78%,#f59e0b 100%)}
.sun{position:absolute;left:68%;top:52%;width:18vmin;height:18vmin;margin:-9vmin 0 0 -9vmin;border-radius:50%;background:radial-gradient(circle,#fde68a,#f59e0b 70%);opacity:.55}
.hill{position:absolute;left:-10%;right:-10%;bottom:-30%;height:60%;border-radius:50%;background:#0f172a}
.hill2{position:absolute;left:30%;right:-30%;bottom:-36%;height:62%;border-radius:50%;background:#1e293b}
.tag{position:absolute;left:16px;top:14px;display:flex;align-items:center;gap:8px;color:#fff;font-size:14px;font-weight:600;text-shadow:0 1px 2px #0008}
.live{background:#e91916;color:#fff;font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px}
</style></head><body><div class="s"></div><div class="sun"></div><div class="hill"></div><div class="hill2"></div>
<div class="tag"><span class="live">LIVE</span>${escapeHtml(channel)}</div></body></html>`;
}

const CHAT_LINES = [
    ['#a78bfa', 'viewer_01', '👋'], ['#34d399', 'demo_fan', 'こんばんは / hello!'], ['#f472b6', 'night_owl', 'GG'],
    ['#60a5fa', 'lofi_listener', '🎧🎧'], ['#fbbf24', 'guest_42', 'LUL'], ['#f87171', 'viewer_07', '+1'],
    ['#a3e635', 'chat_demo', '♪♪♪'], ['#22d3ee', 'sample_user', 'nice'],
];
function fakeChatHtml(channel) {
    const rows = CHAT_LINES.map(([c, n, m]) => `<div class="r"><b style="color:${c}">${n}</b>: ${escapeHtml(m)}</div>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#18181b;color:#efeff1;font:13px/1.5 system-ui,sans-serif;overflow:hidden}
.h{height:50px;display:flex;align-items:center;justify-content:center;border-bottom:1px solid #2f2f35;font-weight:600;font-size:13px}
.l{position:absolute;top:50px;bottom:92px;left:0;right:0;display:flex;flex-direction:column;justify-content:flex-end;padding:8px 12px}
.r{padding:3px 0}
.f{position:absolute;left:10px;right:10px;bottom:10px;height:72px}
.i{height:36px;border:1px solid #3a3a3d;border-radius:6px;background:#0e0e10;color:#adadb8;display:flex;align-items:center;padding:0 10px}
.b{margin-top:8px;float:right;background:#9147ff;color:#fff;font-weight:600;border-radius:4px;padding:5px 12px}
</style></head><body><div class="h">STREAM CHAT · ${escapeHtml(channel)}</div><div class="l">${rows}</div>
<div class="f"><div class="i">Send a message</div><div class="b">Chat</div></div></body></html>`;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

let placeholderPng = null;
async function placeholderImage() {
    placeholderPng ??= await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#312e81"/><stop offset="1" stop-color="#be185d"/></linearGradient></defs><rect width="480" height="270" fill="url(#g)"/><circle cx="240" cy="135" r="46" fill="#ffffff" fill-opacity="0.18"/></svg>`)).png().toBuffer();
    return placeholderPng;
}

// ---------------------------------------------------------------------------
// 路由
// ---------------------------------------------------------------------------
const json = (body, status = 200, extra = {}) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra }, body: JSON.stringify(body) });
const html = (body) => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body });

const corsFor = (request) => {
    const reqHeaders = request.headers?.['Access-Control-Request-Headers'] ?? request.headers?.['access-control-request-headers'];
    return {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
        'access-control-allow-headers': reqHeaders || 'authorization,apikey,content-type,x-client-info,prefer,accept-profile,content-profile,x-supabase-api-version,range',
        'access-control-expose-headers': 'content-range,x-total-count',
    };
};

async function responseToMock(res) {
    const body = Buffer.from(await res.arrayBuffer());
    const headers = {};
    res.headers.forEach((v, k) => { if (k !== 'content-length') headers[k] = v; });
    return { status: res.status, headers, body };
}

/**
 * 建立路由函式。
 * state：{ lang, base, signedIn, embedUsageSites, apiResponses, onApiRequest, authSession, log }
 */
export function createRouter(state) {
    const { base } = state;
    return async (request) => {
        const url = new URL(request.url);
        const method = request.method;

        // ---- 本機 dev server ----
        if (url.origin === base) {
            if (url.pathname.startsWith('/api/')) return apiMock(url, method, state);
            // 嵌入小工具與週表圖由 Pages Functions 產生：在 Node 端用同一支函式＋假資料算好回應
            const embedM = /^\/embed\/schedule\/([^/]+)(\/card)?$/.exec(url.pathname);
            if (embedM) {
                const ctx = { request: new Request(url.href), env: {}, params: { slug: embedM[1] }, waitUntil: () => {} };
                const resolve = async () => (embedM[1] === DEMO_SLUG ? demoFoundPerson(state.lang, state.platformTbd) : { kind: 'notfound' });
                const res = embedM[2]
                    ? await handleCard(ctx, { resolve, avatar: async () => null, record: async () => {}, cache: null })
                    : await handleEmbed(ctx, { resolve, record: async () => {} });
                return responseToMock(res);
            }
            return { continue: true };
        }

        // ---- 假 Supabase ----
        if (url.hostname === FAKE_SUPABASE_HOST) {
            if (method === 'OPTIONS') return { status: 204, headers: corsFor(request), body: '' };
            const mock = supabaseMock(url, method, state);
            // mock 自帶的標頭（例如 auth 失敗回應的 x-supabase-api-version）蓋過預設的 CORS 標頭
            return { ...mock, headers: { 'content-type': 'application/json; charset=utf-8', ...corsFor(request), ...mock.headers } };
        }

        // ---- 第三方替身（只回假內容，不連外）----
        if (url.hostname === 'player.twitch.tv') {
            if (url.pathname === '/js/embed/v1.js') return { status: 200, headers: { 'content-type': 'application/javascript' }, body: FAKE_TWITCH_SDK };
            if (method === 'GET') return html(fakePlayerHtml(url.searchParams.get('channel') ?? 'demo'));
        }
        if (url.hostname === 'www.twitch.tv' && /^\/embed\/[^/]+\/chat/.test(url.pathname) && method === 'GET') {
            return html(fakeChatHtml(decodeURIComponent(url.pathname.split('/')[2] ?? 'demo')));
        }
        if (url.hostname === 'player.kick.com' && method === 'GET') return html(fakePlayerHtml(decodeURIComponent(url.pathname.slice(1)) || 'demo'));
        if (url.hostname === 'kick.com' && /^\/popout\/[^/]+\/chat$/.test(url.pathname) && method === 'GET') {
            return html(fakeChatHtml(decodeURIComponent(url.pathname.split('/')[2])));
        }
        if (method === 'GET' && /(^|\.)(ytimg\.com|ggpht\.com|jtvnw\.net|googleusercontent\.com)$/.test(url.hostname)) {
            return { status: 200, headers: { 'content-type': 'image/png' }, body: await placeholderImage() };
        }

        // 其餘一律擋掉（分析、廣告、同意管理、字型 CDN、任何 POST）
        return null;
    };
}

function apiMock(url, method, state) {
    const p = url.pathname;
    // 驗證 journey 想知道「頁面打了哪些 API」時用（verify.mjs 的 routeState.onApiRequest）：每個 /api 請求先通知它，不影響回應
    state.onApiRequest?.(method, url);
    // 驗證 journey 指定的回應（verify.mjs 的 routeState.apiResponses）：鍵是「方法 路徑」，值是 { status, body }、
    // 或回傳它的函式；函式也可以回傳 Promise（用來模擬伺服器慢，例如驗「回應前按取消」），回傳 undefined 就照下面的預設回應
    const override = state.apiResponses?.[`${method} ${p}`];
    if (override) {
        const toResponse = (r) => json(r.body, r.status ?? 200);
        const r = typeof override === 'function' ? override(url) : override;
        if (r !== undefined) return typeof r?.then === 'function' ? r.then(toResponse) : toResponse(r);
    }
    if (p === '/api/supabase-config') return json({ url: FAKE_SUPABASE_URL, anonKey: 'demo-anon-key' });
    if (p === '/api/account/mfa' && method === 'GET') return json({ enabled: false, codesLeft: 0 });
    if (p === '/api/turnstile-config') return json({ siteKey: null });
    if (p === '/api/ga-config') return json({});
    if (p.startsWith('/api/announcements')) return json({ announcements: [] });
    if (p === '/api/status') return json({});
    if (p === '/api/youtube/search-channels') {
        const hit = DEMO_NAME.toLowerCase().includes((url.searchParams.get('q') ?? '').trim().toLowerCase());
        return json({ channels: hit ? [{ channelId: 'UCdemoTutorialChannel00', title: DEMO_NAME, thumbnail: null, subscriber: 12000, isVtuber: true, nationality: 'TW' }] : [] });
    }
    // 寫入類一律不處理（也不會往外送）：回 403
    if (method !== 'GET') return json({ error: 'tutorial_capture_readonly' }, 403);
    state.log?.(`[api 404] ${method} ${p}`);
    return json({ error: 'not_found' }, 404);
}

/**
 * 假 Supabase 的 auth 狀態（state.authSession，journey 可在途中改）：
 *   alive（預設）：登入一直有效，續期與取使用者都成功
 *   kicked：這個登入已被其他裝置的新登入結束。續期回 400 refresh_token_not_found，取使用者回 403 session_not_found
 *   expired：session 過期但不是被踢。續期回 400 session_expired，取使用者回 401 bad_jwt（不能是 session_not_found，那會被當成被踢）
 * 只有 grant_type=refresh_token 受影響；grant_type=pkce（登入換 code）維持回假 session。
 */
export const AUTH_SESSION_MODES = ['alive', 'kicked', 'expired'];
const AUTH_FAILURES = {
    kicked: {
        refresh: [400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' }],
        user: [403, { code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist' }],
    },
    expired: {
        refresh: [400, { code: 'session_expired', message: 'Invalid Refresh Token: Session Expired' }],
        user: [401, { code: 'bad_jwt', message: 'invalid JWT' }],
    },
};
/** 真的 Supabase 帶這個標頭，SDK 才會把回應裡的 code 當錯誤碼；跨來源要明寫 expose，JS 才讀得到 */
const authFailureHeaders = {
    'x-supabase-api-version': '2024-01-01',
    'access-control-expose-headers': 'content-range,x-total-count,x-supabase-api-version',
};

function supabaseMock(url, method, state) {
    const p = url.pathname;
    // ---- Auth ----
    const mode = state.authSession ?? 'alive';
    if (!AUTH_SESSION_MODES.includes(mode)) throw new Error(`state.authSession 只能是 ${AUTH_SESSION_MODES.join('、')}：${mode}`);
    if (mode !== 'alive' && p === '/auth/v1/user') return json(AUTH_FAILURES[mode].user[1], AUTH_FAILURES[mode].user[0], authFailureHeaders);
    if (mode !== 'alive' && p === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
        return json(AUTH_FAILURES[mode].refresh[1], AUTH_FAILURES[mode].refresh[0], authFailureHeaders);
    }
    if (p === '/auth/v1/user') return json(fakeUser(state.lang));
    if (p === '/auth/v1/token') return json(fakeSession(state.lang));
    if (p === '/auth/v1/logout') return { status: 204, body: '' };
    if (p.startsWith('/auth/v1/')) return json({});

    // ---- REST ----
    const table = p.replace(/^\/rest\/v1\//, '');
    // 驗證 journey 指定的資料表回應（verify.mjs 的 routeState.restResponses）：鍵是表名，值是 (url) => ({ status?, body })；回傳 undefined 就照預設
    const override = state.restResponses?.[table]?.(url);
    if (override) return json(override.body, override.status ?? 200);
    if (table === 'vtubers') {
        return json([{
            id: DEMO_VTUBER_ID, name: DEMO_NAME, img_url: null, nationality: 'TW', youtube_channel_id: 'UCdemoTutorialChannel00', twitch_channel_id: state.platformTbd?.twitch ?? null,
            slug: DEMO_SLUG, schedule_indexable: true, typical_hour: 21, bio: null, x_url: null, facebook_url: null, instagram_url: null,
            threads_url: null, discord_url: null, vtuber_groups: null,
        }]);
    }
    if (table === 'streams') {
        const rows = state.platformTbd ? tbdPersonRows(state.lang, state.platformTbd) : demoStreamRows(state.lang);
        return json(url.searchParams.get('status') === 'eq.ended' ? rows.past : rows.active);
    }
    // 驗證 journey 指定的團體清單（verify.mjs 的 routeState.groups）：陣列照回；'error'＝讀取失敗
    if (table === 'vtuber_groups' && state.groups) {
        state.groupsServed = true;
        return state.groups === 'error' ? json({ message: 'demo failure' }, 500) : json(state.groups);
    }
    if (table === 'embed_usage') return json(state.embedUsageSites ? [{ sites: state.embedUsageSites, last_seen: new Date().toISOString() }] : []);
    if (table === 'rpc/schedule_person_related') return json({ agency: null, siblings: [], neighbors: [] });
    if (table === 'rpc/my_submissions') {
        const subs = textFor(state.lang).subs;
        return json(subs.map(([kind, title, status], i) => ({ kind, id: `demo-sub-${i}`, title, status, created_at: new Date(Date.now() - (i * 3 + 2) * DAY).toISOString() })));
    }
    if (table.startsWith('user_favorite')) {
        if (method === 'GET') return json(state.cloudFavorites?.[table] ?? []);
        return { status: 201, body: '[]' };
    }
    if (method !== 'GET') return { status: 201, body: '[]' };
    state.log?.(`[supabase] ${method} ${p}${url.search.slice(0, 80)}`);
    return json([]);
}
