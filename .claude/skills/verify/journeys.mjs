// 驗證 journey：每一條對應 features/ 裡的一個功能檔。
// 規則：走使用者真的會走的路（點擊、輸入、導覽），不呼叫 store 的 setter；結果用畫面上看得到的東西判定。
// ctx：{ page, lang, base, url(path), act(label, fn), expect(label, predicateInPage, { args, timeout }),
//        check(label, nodeFn, { timeout })        在 Node 端反覆呼叫 nodeFn 直到回傳真值（讀剪貼簿、取走 prompt 這類 predicate 做不到的事）
//        readClipboard() / writeClipboard(text)    需要 journey 宣告 clipboard: 'allow'
//        waitForPrompt({ timeout })               取走並關閉 window.prompt，回傳 { type, message, defaultPrompt }（逾時 null）；只接它等待期間跳出的
//        actTakingPrompt(label, fn)               會跳 prompt 的使用者動作（prompt 開著時頁面被卡住，不能用 act）
//        fresh()                                   再開一個全新分頁（全新 browser context），回傳綁在它身上的 ctx
//        sibling()                                 在同一個 browser context 再開一個分頁（共用 localStorage、BroadcastChannel、Web Locks、同一個假後端；
//                                                  不會再清空、重種 localStorage），回傳綁在它身上的 ctx，等於同一個瀏覽器的第二個分頁
//        server                                    假後端的狀態，這條 journey 的所有分頁共用同一個物件，途中改了下一個請求就照新的回：
//                                                  server.authSession = 'alive'（預設）｜'kicked'（登入被其他裝置踢掉）｜'expired'（session 過期，不是被踢）
//        sleep, DEMO_SLUG, DEMO_NAME }
// journey 欄位：id、feature、desc、run；選用 signedIn、storage、viewport、
//   authSession: 'alive' | 'kicked' | 'expired'（假後端 auth 回應的起始值，見 ctx.server；storage 可以是函式 (lang) => 物件，用來種過期的 session）、
//   clipboard: 'allow' | 'deny'（該分頁 browser context 的剪貼簿權限）、lang（固定語言，覆蓋 --lang）、
//   timeout（整條 journey 的毫秒上限，預設 120000；--timeout 旗標優先）、
//   routeState（物件，或 (lang) => 物件；假後端的狀態，ctx.fresh() 開的分頁共用同一份）：
//     apiResponses：以「方法 路徑」（例 'POST /api/report'）為鍵，值是 { status?, body }，或 (url) => { status?, body }（函式也可回傳 Promise 來模擬伺服器慢）。
//                   沒指定時，寫入一律回 403（tutorial_capture_readonly）。要「第一次失敗、第二次成功」就在函式裡用閉包計數。
//     groups：假 Supabase 的 vtuber_groups 內容（陣列），或 'error'（讀取失敗）。沒指定時是空清單。
//     restResponses：以資料表名為鍵，值是 (url) => ({ status?, body })，蓋掉假 Supabase 的 REST 預設回應；回傳 undefined 就照預設。
//     onApiRequest：(method, url) => void，每個 /api 請求先通知它（用來記頁面打了哪些 API，不影響回應）。
// 不會卡死：act／expect／check 進行中若跳出沒被預期的 prompt／alert／confirm（沒走 actTakingPrompt／waitForPrompt），
//   harness 會關掉它並讓該步驟失敗（訊息含對話框類型與內容）；journey 超過 timeout 記為失敗，照樣寫 report.json，再跑下一條。
// predicate 在頁面內執行，拿不到這個檔案的變數：要用的值一律經 args 傳入。

import { fakeSession, FAKE_SESSION_KEY, demoTbdSnapshot, TBD_DEMO } from '../../../scripts/capture-tutorial-mocks.mjs';

const DEMO_CHANNEL = 'demo_channel';

/** 空畫布中央的大搜尋框（動態島上那個小的平常收在畫面下緣，不用它） */
// 這幾個 finder 會被整段搬進頁面執行，彼此不能互相引用
const centerSearchForm = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]') && f.querySelector('input[type=text]'));
const centerSearchInput = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]'))?.querySelector('input[type=text]');
const centerSearchSubmit = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('input[type=text]'))?.querySelector('button[type=submit]');

// 「試試新版畫布」提示也是 role=dialog（aria-labelledby=room-prompt-title），要排除
const restoreButton = () => [...(document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])')?.querySelectorAll('button') ?? [])].filter((b) => b.innerText.trim()).pop();


// ---------------------------------------------------------------------------
// 分享連結 journey 共用的 Node 端小工具（predicate／finder 不能用它們：那些會被搬進頁面）
// ---------------------------------------------------------------------------

/** 滑鼠移到視窗最下緣中間，動態島浮出（做法同 scripts/capture-tutorial-shots.mjs 的 showIsland） */
async function showIsland(page, sleep, fn = 'share') {
    for (let i = 0; i < 6; i++) {
        await page.mouseMove(720 + i * 7, 897 - (i % 2));
        await sleep(900);
        const ok = await page.eval((f) => {
            const b = document.querySelector(`[data-island-fn="${f}"]`);
            return !!b && b.getBoundingClientRect().height > 0;
        }, fn);
        if (ok) return;
    }
    throw new Error(`動態島沒有浮出（[data-island-fn="${fn}"] 高度仍是 0）`);
}

/** 空畫布：在中央搜尋框貼 Twitch 網址送出（使用者路徑），等播放器與聊天室都出現。typed 是實際輸入的頻道名（預設同 channel；要驗大小寫時傳大寫版） */
async function addChannelViaSearch(ctx, channel, label, typed = channel) {
    const { page, act, expect } = ctx;
    await act(`在搜尋框輸入 https://www.twitch.tv/${typed}`, async () => {
        await page.clickEl(centerSearchInput);
        await page.type(`https://www.twitch.tv/${typed}`);
    });
    await act('按「開始觀看」', () => page.clickEl(centerSearchSubmit));
    await expect(`${label}：畫布出現 ${channel} 的播放器與聊天室`, (ch) => {
        const all = [...document.querySelectorAll('iframe')].map((x) => x.src);
        const player = all.some((u) => u.includes('player.twitch.tv') && u.includes(`channel=${ch}`));
        const chat = all.some((u) => u.includes(`/embed/${ch}/chat`));
        return player && chat ? true : null;
    }, { args: [channel] });
}

/** 按動態島的「分享畫布」：先讓動態島浮出再點擊 */
async function clickShare(ctx, label = '按動態島的「分享畫布」') {
    await ctx.act(label, async () => {
        await showIsland(ctx.page, ctx.sleep, 'share');
        await ctx.page.clickEl('[data-island-fn="share"]');
    });
}

/** mock 模式印在 console 的 GA 事件（`[GA4 Mock] event <名稱> {參數}`）：回傳該事件的每一行 */
const gaLines = (page, name) => page.consoleLines.filter((l) => l.startsWith('[GA4 Mock] event ') && l.split(' ')[3] === name);

/**
 * 記下頁面之後印出的 GA 事件，換頁後用 leaveLog 讀回來。
 * 離開頁面那一刻（pagehide）印的 console，CDP 來不及送到 page.consoleLines，所以另外寫進 sessionStorage。
 */
const recordLeaveLog = (page) => page.eval(() => {
    sessionStorage.removeItem('verify_leave_log');
    const info = console.info.bind(console);
    console.info = (...args) => {
        if (args[0] === '[GA4 Mock]') sessionStorage.setItem('verify_leave_log', `${sessionStorage.getItem('verify_leave_log') ?? ''}${args[2]}\n`);
        info(...args);
    };
});
const leaveLog = async (page) => ((await page.eval(() => sessionStorage.getItem('verify_leave_log'))) ?? '').split('\n').filter(Boolean);

/** 把頁面的時鐘往後撥（模擬分頁放了一段時間；只影響 Date.now，換頁後失效） */
const advanceClock = (page, minutes) => page.eval((ms) => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + ms;
}, minutes * 60_000);

/** mock 模式印在 console 的使用者屬性（`[GA4 Mock] set user_properties {…}`）：回傳目前的 login_state */
const loginStateLines = (page) => page.consoleLines.filter((l) => l.startsWith('[GA4 Mock] set user_properties') && l.includes('"login_state"'));
const lastLoginState = (page) => /"login_state":"(\w+)"/.exec(loginStateLines(page).at(-1) ?? '')?.[1] ?? null;

// 帳號區的按鈕沒有不分語言的選擇器，用位置找（finder 會被搬進頁面執行，不能互相引用）
/** 已登入帳號區最下面那一列（登出、刪除帳號）的第一顆 */
const signOutButton = () => [...document.querySelectorAll('#account div')].filter((d) => d.querySelectorAll(':scope > button').length === 2).at(-1)?.querySelector('button');
/** 登入方式清單裡 Google 那一列的按鈕（已綁定時是「解除」） */
const googleLinkButton = () => [...document.querySelectorAll('#account li')].find((li) => li.textContent.includes('Google'))?.querySelector('button');
// 這幾個 finder／predicate 會被整段搬進頁面執行，彼此不能互相引用
/** 帳號區是未登入卡片而且有被踢提示（role=status）：回傳提示文字 */
const signedOutWithHint = () => {
    const card = document.querySelector('#account [data-slot=account-signed-out]');
    const hint = card?.querySelector('[role=status]')?.innerText.trim();
    return card && card.querySelector('button') && hint ? hint : null;
};
/** 帳號區是未登入卡片而且沒有被踢提示 */
const signedOutNoHint = () => {
    const card = document.querySelector('#account [data-slot=account-signed-out]');
    return card && card.querySelector('button') && !card.querySelector('[role=status]') ? 'no-hint' : null;
};
/** 帳號區是已登入（登入方式清單有三列以上） */
const signedInAccount = () => document.querySelectorAll('#account li').length >= 3;
/** 合成的 visibilitychange：headless 的 document.visibilityState 一直是 visible，不能真的切換分頁，用事件代替（SDK 與站上的處理函式都掛在 document 上） */
const fireVisibilityChange = (page) => page.eval(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
/** 時鐘撥過權杖效期：假 session 效期 30 天，撥 31 天 */
const PAST_TOKEN_EXPIRY_MIN = 31 * 24 * 60;
/**
 * 畫面穩定後再等 1.5 秒，斷言所有分頁合起來的 logout 恰好一次、reason 如預期（where 給分頁名稱就要求是那個分頁送的）。
 * tabs：[[名稱, page], …]。多送或少送都丟錯並印出實際的行
 */
async function expectLogoutOnce(ctx, label, tabs, reason, where) {
    await ctx.sleep(1500);
    await ctx.check(label, () => {
        const all = tabs.flatMap(([name, pg]) => gaLines(pg, 'logout').map((l) => `${name}: ${l}`));
        const bad = all.length !== 1 || !all[0].includes(`"reason":"${reason}"`) || (where && !all[0].startsWith(`${where}: `));
        if (bad) throw new Error(`logout 共 ${all.length} 次（要 1 次、reason ${reason}${where ? `、在 ${where}` : ''}）：${all.length ? `\n${all.join('\n')}` : '（沒有）'}`);
        return all[0];
    }, { timeout: 3000 });
}
/** 切到這個分頁（真的切換：同一個 browser context 的兩個分頁，只有最前面的是 visible；另一個變 hidden，計時器被節流、截圖會卡住） */
const switchToTab = (ctx, label) => ctx.act(label, () => ctx.page.send('Page.bringToFront'));
const tabIsVisible = () => (document.visibilityState === 'visible' ? 'visible' : null);
/** 權杖早就過期的假 session（storage 欄位用）：SDK 開頁時會先續期 */
const expiredSessionStorage = (lang) => ({ [FAKE_SESSION_KEY]: { ...fakeSession(lang), expires_at: Math.floor(Date.now() / 1000) - 3600, expires_in: 3600 } });
/** 登入頁的「用 Twitch 登入」 */
const twitchLoginButton = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.includes('Twitch'));

// ---------------------------------------------------------------------------
// 第二批功能事件（add-feature-analytics-events）journey 共用的小工具
// ---------------------------------------------------------------------------

/** 空畫布中央搜尋框的平台切換鈕（動態島那個小的不用） */
const centerPlatformToggle = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]') && f.querySelector('input[type=text]'))?.querySelector('[data-search-platform]');
/** 空畫布搜尋框目前選的平台（圖示是 lucide 的 youtube／twitch，不分語言） */
const centerPlatformIcon = () => {
    const b = [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]') && f.querySelector('input[type=text]'))?.querySelector('[data-search-platform]');
    return b?.querySelector('.lucide-youtube') ? 'youtube' : b?.querySelector('.lucide-twitch') ? 'twitch' : null;
};
/** 搜尋結果清單的每一列（清單在 Radix ScrollArea 的 viewport 底下） */
const searchResultRows = () => [...document.querySelectorAll('[data-search-results] [data-radix-scroll-area-viewport] > div > div')];
/** 公告回應的假後端模式：'ok' 回成功、'already' 回「這個裝置已經回應過」（journey 在步驟之間切換） */
const announcementReply = { mode: 'ok' };
/** 歌回投稿的假後端：POST 回哪一種（new／revision）、慢多久（毫秒；讓 journey 有時間在回應前按取消） */
const songReply = { kind: 'revision', delayMs: 0 };
const SONG_REVISION_VIDEO = 'dQw4w9WgXcQ';
const SONG_NEW_VIDEO = 'aqz-KE-bpKQ';
/**
 * 先把元素捲進視窗中央再點（等於使用者往下捲）：長頁面的按鈕常在第一屏之外。
 * finder 可以是選擇器、函式，或 [選擇器, 第幾個] 這種「同一個選擇器的第 k 個」。
 */
const scrollThenClick = async (page, finder) => {
    if (Array.isArray(finder)) {
        const [selector, k] = finder;
        const c = await page.eval((s, i) => {
            const el = document.querySelectorAll(s)[i];
            if (!el) return null;
            el.scrollIntoView({ block: 'center' });
            const b = el.getBoundingClientRect();
            return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        }, selector, k);
        if (!c) throw new Error(`找不到元素：${selector}[${k}]`);
        await page.click(c.x, c.y);
        return;
    }
    await page.eval(`(() => { const el = ${typeof finder === 'function' ? `(${finder.toString()})()` : `document.querySelector(${JSON.stringify(finder)})`}; el?.scrollIntoView({ block: 'center' }); })()`);
    await page.clickEl(finder);
};
/** 頁面打過的 YouTube 頻道搜尋（查詢字）：假後端的 routeState.onApiRequest 記進來；用來證明「真的有搜尋、只是沒送事件」 */
const searchRequests = [];
/** 一行 GA 事件的參數（JSON）；沒有參數物件時回 {} */
const gaParams = (line) => {
    const i = line.indexOf('{');
    return i < 0 ? {} : JSON.parse(line.slice(i));
};

/** 假 Supabase 的網域：按登入後瀏覽器會被帶去這裡的 /auth/v1/authorize（真的站台是再轉到 Twitch） */
const leftForProvider = (page) => async () => {
    const href = await page.eval(() => location.href).catch(() => '');
    return /\/auth\/v1\/authorize\?/.test(href) && /provider=twitch/.test(href) ? href.slice(0, 80) : null;
};

/** check 用：剪貼簿內容要等於 want；不等時丟錯，讓逾時訊息帶出實際內容（不是只有 null） */
const clipboardIs = (ctx, want) => async () => {
    const got = await ctx.readClipboard();
    if (got !== want) throw new Error(`剪貼簿目前是 ${JSON.stringify(got)}`);
    return want;
};

/** 提示訊息（sonner toast）：文字隨語言變，只記下 type 與文字當觀察結果 */
const toastObserved = (want) => {
    const t = [...document.querySelectorAll('[data-sonner-toast]')].find((x) => x.getAttribute('data-type') === want);
    return t ? { type: want, text: t.innerText.trim().slice(0, 80) } : null;
};

/** 網址已換回乾淨路徑 → 連結裡的直播都處理完了：之後才能放心斷言「沒有出現」 */
const urlIsClean = () => (location.search === '' ? { pathname: location.pathname } : null);

// 畫布上的 Twitch 播放器：exact=true 時頻道集合要完全相同，否則只要求 want 都在
const playersMatch = (want, exact) => {
    const got = [...document.querySelectorAll('iframe')].map((f) => /player\.twitch\.tv\/\?channel=([^&]+)/.exec(f.src)?.[1]).filter(Boolean);
    const ok = want.every((c) => got.includes(c)) && (!exact || got.length === want.length);
    return ok ? got : null;
};
// 已經有至少 min 個播放器、而且 unwant 裡的頻道都不在：用在「沒有出現」，先有正面條件才斷言反面
const playersWithout = (unwant, min) => {
    const got = [...document.querySelectorAll('iframe')].map((f) => /player\.twitch\.tv\/\?channel=([^&]+)/.exec(f.src)?.[1]).filter(Boolean);
    return got.length >= min && unwant.every((c) => !got.includes(c)) ? { players: got.length } : null;
};
// 畫布上的 Twitch 聊天室頻道
const chatsMatch = (want) => {
    const got = [...document.querySelectorAll('iframe')].map((f) => /\/embed\/([^/]+)\/chat/.exec(f.src)?.[1]).filter(Boolean);
    return want.every((c) => got.includes(c)) ? got : null;
};
// 沒有任何 Twitch 聊天室；players 一併回傳，證明頁面不是空的
const noTwitchChats = () => {
    const srcs = [...document.querySelectorAll('iframe')].map((f) => f.src);
    const players = srcs.filter((u) => u.includes('player.twitch.tv')).length;
    return players > 0 && !srcs.some((u) => /\/embed\/[^/]+\/chat/.test(u)) ? { players, chats: 0 } : null;
};

// ---------------------------------------------------------------------------
// 推薦 VTuber（/schedule/submit）的所屬團體
// ---------------------------------------------------------------------------

const CONTRIB_API = {
    'POST /api/vtuber/contribute': { body: { ok: true, id: 'demo' } },
    'GET /api/vtuber/channel-lookup': { body: { channel: { channelId: 'UCverifyDemoChannel0000000', title: 'Verify Demo', avatarUrl: null, handle: '@verifydemo' }, exists: null, pending: false } },
};
const GROUPS = [
    { name: 'hololive -Myth-', kind: 'agency', nationality: 'JP', parent_id: 'holo' },
    { name: 'hololive production', kind: 'agency', nationality: 'JP', parent_id: null },
    { name: 'ぶいすぽっ！（VSPO）', kind: 'agency', nationality: 'JP', parent_id: null },
    { name: '未查證小團', kind: 'unverified', nationality: null, parent_id: null },
];
// 說明文字：團體名稱欄下方的 live region；連結欄位：#cf-group-url
const newGroupShown = () => (document.getElementById('cf-group-url') && document.querySelector('form p[aria-live=polite]')?.innerText.trim()) || null;
const newGroupHidden = () => (document.getElementById('cf-group') && !document.querySelector('form p[aria-live=polite]')?.innerText.trim() && !document.getElementById('cf-group-url') ? true : null);
const submittedShown = () => document.querySelector('[role=status] h2')?.innerText.trim() || null;

/** 開表單、填頻道、選「企業勢」；等團體清單請求結束才往下（否則「沒有說明」會在清單讀完前誤判通過） */
async function openContributeForm(ctx, S) {
    const { page, url, act, expect, check, server } = ctx;
    await act(`${S} 開啟 /schedule/submit`, () => page.goto(url('/schedule/submit')));
    await expect(`${S} 表單出現`, () => !!document.getElementById('cf-youtube'));
    await act(`${S} 貼上頻道網址`, async () => {
        await page.clickEl('#cf-youtube');
        await page.type('https://www.youtube.com/@verifydemo');
    });
    await expect(`${S} 名稱自動帶入`, () => document.getElementById('cf-name')?.value || null);
    await act(`${S} 所屬選「企業勢」`, async () => {
        await page.eval(() => document.querySelector('form [role=radio][value=agency]').scrollIntoView({ block: 'center' }));
        await page.clickEl('form [role=radio][value=agency]');
    });
    await expect(`${S} 出現團體名稱欄`, () => !!document.getElementById('cf-group'));
    await check(`${S} 頁面已經讀過團體清單`, () => (server.groupsServed ? true : null));
}

/** 捲到欄位、全選、改填 text（空字串＝清空） */
async function fillField(ctx, label, selector, text) {
    const { page, act } = ctx;
    await act(label, async () => {
        await page.eval((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), selector);
        await page.clickEl(selector);
        await page.eval((sel) => document.querySelector(sel).select(), selector);
        if (text) await page.type(text);
        else await page.key('Backspace', { code: 'Backspace', keyCode: 8 });
    });
}

async function submitContributeForm(ctx, label) {
    const { page, act, expect } = ctx;
    await expect(`${label}：送出鈕可按`, () => { const b = document.querySelector('form button[type=submit]'); return b && !b.disabled ? true : null; });
    await act(label, async () => {
        await page.eval(() => document.querySelector('form button[type=submit]').scrollIntoView({ block: 'center' }));
        await page.clickEl('form button[type=submit]');
    });
}

// ---------------------------------------------------------------------------
// Kick（features/kick.md）
// ---------------------------------------------------------------------------

/** 新直播預設會靜音，關掉才驗得到「有聲」；不跳「試試新版畫布」提示 */
const KICK_SETTINGS = { userSettings: { autoMuteNewStream: false, roomPromptSeen: true } };

/** 空畫布中央搜尋框輸入後送出；beforeSubmit 在送出前檢查畫面 */
async function searchFor(ctx, text, label, beforeSubmit) {
    const { page, act, expect } = ctx;
    await expect(`${label} 空畫布中央有搜尋框`, centerSearchForm);
    await act(`${label} 輸入 ${text}`, async () => {
        await page.clickEl(centerSearchInput);
        await page.type(text);
    });
    await beforeSubmit?.();
    await act(`${label} 按「開始觀看」`, () => page.clickEl(centerSearchSubmit));
}

async function openMedia(ctx, label) {
    await ctx.act(`${label} 打開媒體控制`, async () => {
        await showIsland(ctx.page, ctx.sleep, 'media');
        await ctx.page.clickEl('[data-island-fn="media"]');
    });
    await ctx.expect(`${label} 媒體控制打開`, () => [...document.querySelectorAll('button[aria-pressed]')].some((b) => b.innerText.trim() === 'M' && b.getBoundingClientRect().height > 0));
}

/** demo_kick 與 demo_channel 有聲播放；兩個播放器都打上記號，換成新元素記號就不見 */
async function openKickAndTwitch(ctx, label) {
    const { page, url, act, expect } = ctx;
    await act(`${label} 開啟 demo_kick 與 demo_channel`, () => page.goto(url('/canvas?streams=ki:demo_kick,tw:demo_channel')));
    await expect(`${label} 兩個播放器都出現`, () => !!document.querySelector('iframe[src*="player.kick.com"]') && !!document.querySelector('iframe[src*="player.twitch.tv"]'));
    await expect(`${label} demo_kick 有聲播放`, kickMutedIs, { args: [false] });
    await page.eval(() => document.querySelectorAll('iframe[src*="player."]').forEach((f) => { f.__tag = true; }));
}

// 媒體控制裡的 M：第 1 顆是總靜音
const masterMuteButton = () => [...document.querySelectorAll('button[aria-pressed]')].filter((b) => b.innerText.trim() === 'M')[0];

/** 媒體控制不列出 Kick，單路靜音走快捷鍵：滑鼠停在 demo_kick 的視窗上按 M */
async function toggleKickMute(ctx, label) {
    const { page, sleep } = ctx;
    await ctx.act(`${label}（滑鼠停在 demo_kick 的視窗上按 M）`, async () => {
        const c = await page.center('[data-canvas-window-id]:has(iframe[src*="player.kick.com"])');
        await page.mouseMove(c.x, c.y);
        await sleep(200);
        await page.key('m', { code: 'KeyM', keyCode: 77, text: 'm' });
    });
}

async function setMaster(ctx, label, value) {
    await ctx.act(label, async () => {
        await ctx.page.clickEl(() => document.querySelector('input[inputmode=numeric]'));
        await ctx.page.type(value);
        await ctx.page.key('Enter', { code: 'Enter', keyCode: 13 });
    });
}

/** 把 demo_kick 視窗的右緣拖到 toX */
async function dragRightEdge(ctx, label, toX) {
    const { page, sleep } = ctx;
    await ctx.act(label, async () => {
        const c = await page.center('[data-canvas-window-id]:has(iframe[src*="player.kick.com"]) [data-edge="e"]');
        const mouse = (type, x) => page.send('Input.dispatchMouseEvent', { type, x, y: c.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
        await page.mouseMove(c.x, c.y);
        await mouse('mousePressed', c.x);
        for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', c.x + ((toX - c.x) * i) / 12); await sleep(25); }
        await mouse('mouseReleased', toX);
        await sleep(500);
    });
}

/** demo_kick 的播放器在畫布上；withChat 時聊天室也要在 */
const kickOnCanvas = (withChat) => {
    const srcs = [...document.querySelectorAll('iframe')].map((f) => f.src);
    const player = srcs.find((u) => u.startsWith('https://player.kick.com/demo_kick?'));
    const chat = srcs.find((u) => u === 'https://kick.com/popout/demo_kick/chat');
    return player && (!withChat || chat) ? { player, chat } : null;
};
const kickMutedIs = (want) => {
    const f = [...document.querySelectorAll('iframe[src*="player.kick.com/demo_kick"]')];
    return f.length === 1 && f[0].src.includes(`muted=${want}`) ? f[0].src : null;
};
/** 播放器縮放後剛好等於外框（沒裁切、沒留白）、內部寬度在範圍內；可再要求沒換過元素、是靜音、外框不寬於 maxBox */
const kickFits = (min, max = min, sameElement = false, muted = false, maxBox = Infinity) => {
    const f = document.querySelector('iframe[src*="player.kick.com"]');
    if (!f) return null;
    const box = f.parentElement.getBoundingClientRect(), r = f.getBoundingClientRect();
    const fits = Math.abs(box.width - r.width) <= 1 && Math.abs(box.height - r.height) <= 1;
    const v = { box: [box.width, box.height], inner: f.offsetWidth, same: !!f.__tag, src: f.src };
    if (!fits || f.offsetWidth < min || f.offsetWidth > max || (sameElement && !f.__tag) || (muted && !f.src.includes('muted=true')) || box.width > maxBox) throw new Error(JSON.stringify(v));
    return v;
};
/** 看得到音量提示：每個 Kick 播放器下方各一、不重疊、文字沒有被裁掉；總音量旁的說明有 master 個 */
const kickVolumeHints = (master) => {
    const shown = (s) => [...document.querySelectorAll(`[data-kick-volume-hint=${s}]`)].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    const frames = [...document.querySelectorAll('iframe[src*="player.kick.com"]')], hints = shown('stream');
    const below = hints.every((h, i) => { const r = h.getBoundingClientRect(), f = frames[i].getBoundingClientRect(); return r.top >= f.bottom - 1 && r.bottom <= innerHeight + 1 && h.scrollWidth <= h.clientWidth; });
    return frames.length > 0 && hints.length === frames.length && below && shown('master').length === master ? [...hints, ...shown('master')].map((h) => h.innerText.trim()) : null;
};
/** 播放器範圍內（外緣 4px 是透明的縮放把手，不算）沒有看得到的本站按鈕、文字或底色 */
const kickUncovered = () => {
    const f = document.querySelector('iframe[src*="player.kick.com"]');
    if (!f) return null;
    const p = f.parentElement.getBoundingClientRect();
    // 放大時其他視窗墊在底下，不算遮蓋
    const win = f.closest('[data-canvas-window-id]');
    const z = (e) => Number(getComputedStyle(e).zIndex) || 0;
    const covers = [...document.body.querySelectorAll('*')].filter((e) => {
        const other = e.closest('[data-canvas-window-id]');
        if (other && other !== win && z(other) < z(win)) return false;
        if (e === f || e.contains(f) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const r = e.getBoundingClientRect();
        if (!(r.width && r.height && r.left < p.right - 4 && r.right > p.left + 4 && r.top < p.bottom - 4 && r.bottom > p.top + 4)) return false;
        const cs = getComputedStyle(e);
        const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        return own || e.tagName === 'svg' || e.tagName === 'IFRAME' || cs.backgroundImage !== 'none' || !/rgba\(.*, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) > 0;
    });
    if (covers.length) throw new Error(`疊在播放器上：${covers.slice(0, 4).map((e) => e.outerHTML.slice(0, 160)).join(' ｜ ')}`);
    return { player: [p.left, p.top, p.right, p.bottom] };
};

// ---------------------------------------------------------------------------
// 平台未定（openspec/.../specs/schedule-platform-undecided）：標籤 [Scenario: …] 對應 spec 的 Scenario
// ---------------------------------------------------------------------------
const TBD_LABEL = { 'zh-TW': '平台未定', en: 'Platform TBD' };
const tbdLabel = (lang) => TBD_LABEL[lang] ?? TBD_LABEL.en;
const boardRouteState = () => ({ apiResponses: { 'GET /api/schedule/snapshot': () => ({ body: demoTbdSnapshot() }) } });

/** 頁面內：打開中的平台選單 */
const menuItems = () => {
    const items = [...document.querySelectorAll('[role=menu] [role=menuitem]')];
    return items.length ? items.map((i) => i.innerText.trim()).join('／') : null;
};
const noHorizontalOverflow = () => {
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > w) throw new Error(`scrollWidth=${document.documentElement.scrollWidth} w=${w}`);
    return `寬 ${w}`;
};
/** 「平台未定」標籤沒有被 truncate 或欄寬切掉 */
const tagsNotClipped = (l) => {
    const tags = [...document.querySelectorAll('li span')].filter((s) => !s.children.length && s.innerText.replace(/\s+/g, ' ').trim() === l);
    if (!tags.length) return null;
    const cut = tags.filter((tag) => {
        const box = tag.closest('button, a, label') ?? tag.parentElement;
        return tag.getBoundingClientRect().right > box.getBoundingClientRect().right + 0.5 || tag.scrollWidth > tag.clientWidth + 1;
    });
    if (cut.length) throw new Error(`${cut.length} 個標籤被截掉`);
    return `${tags.length} 個完整`;
};
/** 「開原站」走 window.open：新分頁不在 harness 裡，改記下要開的網址 */
const recordWindowOpen = (page) => page.eval(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
const switchToDetailed = (ctx) => ctx.act('切到詳細檢視', () => ctx.page.clickEl(() => [...document.querySelectorAll('button[aria-pressed], [role=radio]')].find((b) => /^(詳細|Detailed)$/.test(b.innerText.trim()))));
/** page.clickEl 的 finder 不能帶參數：這裡帶參數找元素、捲到畫面內再點 */
const clickWith = async (page, finder, ...args) => {
    const c = await page.eval(`(() => {
        const el = (${finder.toString()})(...${JSON.stringify(args)});
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    })()`);
    if (!c) throw new Error(`找不到元素：${finder.toString().slice(0, 120)}（${JSON.stringify(args)}）`);
    await page.click(c.x, c.y);
};
const clickRowTitle = (ctx, label, title) => ctx.act(label, () => clickWith(ctx.page, (t) => [...document.querySelectorAll('li button[title]')].find((b) => b.getAttribute('title').startsWith(t)), title));
const clickMenuItem = (ctx, label, text) => ctx.act(label, () => clickWith(ctx.page, (t) => [...document.querySelectorAll('[role=menu] [role=menuitem]')].find((i) => i.innerText.trim() === t), text));

// ---------------------------------------------------------------------------
// 週表與歌回互相連結
// ---------------------------------------------------------------------------

const LINK_VTUBER = '00000000-0000-4000-8000-00000000d3e0';
const LISTED_VIDEO = 'listedSong1';
const missingId = (n) => `missingSng${n}`;
const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
const linkRow = (id, over) => ({
    id: `row-${id}`, platform: 'youtube', external_id: id, source: 'yt_waiting_room', status: 'ended', title: '【歌回】verify', category: null,
    scheduled_start: null, time_tbd: false, actual_start: hoursFromNow(-30), actual_end: hoursFromNow(-28), merged_with: null, vod_id: null, vod_status: null, ...over,
});
const LINK_ENDED = () => [
    ...[1, 2, 3, 4].map((n) => linkRow(missingId(n), { title: `【歌回】verify 還沒有時間軸的長標題場次 ${n} KARAOKE STREAM 晚安之前再唱一首`, actual_start: hoursFromNow(-24 * n - 3), actual_end: hoursFromNow(-24 * n) })),
    linkRow(LISTED_VIDEO, { title: '【歌回】已有時間軸', actual_end: hoursFromNow(-120) }),
    linkRow('chatStream1', { title: '雜談 !點歌 !discord', actual_end: hoursFromNow(-121) }),
    linkRow('goneArchive', { title: '【歌回】存檔遺失', vod_status: 'missing', actual_end: hoursFromNow(-122) }),
    linkRow('12345678901', { platform: 'twitch', source: 'twitch_live', title: '【歌回】Twitch', actual_end: hoursFromNow(-123) }),
    linkRow('sub:abcde:1', { source: 'community_post', title: '【歌回】投稿場次', actual_end: hoursFromNow(-124) }),
];
const LINK_UPCOMING = () => [
    linkRow('chatTomorrw', { status: 'scheduled', title: '明天雜談', scheduled_start: hoursFromNow(24), actual_start: null, actual_end: null }),
    linkRow('singDayAftr', { status: 'scheduled', title: '【歌回】後天唱歌', scheduled_start: hoursFromNow(48), actual_start: null, actual_end: null }),
];
const LINK_LIVE = () => [linkRow('liveNowTest', { status: 'live', title: '直播測試標題', actual_start: hoursFromNow(-1), actual_end: null })];
const linkCatalog = () => ({ body: [
    { v: LISTED_VIDEO, t: '【歌回】已有時間軸', d: hoursFromNow(-122), vt: { i: LINK_VTUBER, n: 'Mira Demo', img: null }, s: [['aaaaaaa1', 10, 200, 'Song One', 'Artist One', 3, 1, null]] },
    { songs: [[1, 'Song One', 'Artist One']] },
] });
/** 個人頁讀 streams 表；/songs 的 VTuber 頁讀 vtubers 內嵌 streams（select 帶 active:streams） */
const linkState = ({ active = LINK_UPCOMING, ended = LINK_ENDED, catalog = linkCatalog, vtuberPageFails = false } = {}) => () => ({
    apiResponses: { 'GET /api/songs/catalog': catalog },
    restResponses: {
        streams: (u) => ({ body: u.searchParams.get('status') === 'eq.ended' ? ended() : active() }),
        vtubers: (u) => {
            if (!u.searchParams.get('select')?.includes('active:streams')) return undefined;
            return vtuberPageFails ? { status: 500, body: { message: 'verify' } } : { body: [{ slug: 'mira-demo', active: active(), recent: ended().filter((r) => r.platform === 'youtube') }] };
        },
    },
});
const recentState = () => ({
    apiResponses: {
        'GET /api/songs/catalog': linkCatalog,
        'GET /api/schedule/snapshot': () => ({ body: {
            version: 1, generated_at: new Date().toISOString(), heavy_refreshed_at: new Date().toISOString(),
            channels: { [LINK_VTUBER]: { name: 'Mira Demo', nationality: 'TW', youtube: 'UCdemoTutorialChannel00', slug: 'mira-demo', group: '子午計畫' } },
            live: [], upcoming: [],
            recent: [missingId(1), LISTED_VIDEO].map((id, i) => ({ vtuber_id: LINK_VTUBER, platform: 'youtube', external_id: id, source: 'yt_waiting_room', status: 'ended', title: `【歌回】剛結束 ${id}`, actual_start: hoursFromNow(-4 - i), actual_end: hoursFromNow(-1 - i) })),
        } }),
    },
});
const noSideScroll = () => {
    const w = document.documentElement.clientWidth;
    const over = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && !e.closest('[data-radix-scroll-area-viewport], .overflow-x-auto, .overflow-hidden'); });
    if (document.documentElement.scrollWidth > w || over.length) throw new Error(`scrollWidth=${document.documentElement.scrollWidth} w=${w} over=${over.slice(0, 3).map((e) => e.className).join(' | ')}`);
    return `寬 ${w}`;
};

export const JOURNEYS = [
    {
        id: 'landing-to-canvas',
        feature: 'landing',
        desc: '首頁載入（語言正確），從導覽列進入畫布',
        async run({ page, url, lang, act, expect }) {
            await act('開啟首頁', () => page.goto(url('/')));
            await expect('首頁有 h1 且 <html lang> 是目前語言', (want) => {
                const h1 = document.querySelector('h1')?.innerText.trim();
                return h1 && document.documentElement.lang === want ? { h1, lang: document.documentElement.lang } : null;
            }, { args: [lang] });
            await act('點導覽列的畫布連結', () => page.clickEl(() => [...document.querySelectorAll('header a[href], nav a[href]')].find((a) => /\/canvas$/.test(a.getAttribute('href')) && a.getBoundingClientRect().width > 0)));
            await expect('網址變成 /canvas 且動態島出現', () => (/\/canvas$/.test(location.pathname) && document.querySelector('[data-island-fn="add"]') ? location.pathname : null));
        },
    },
    {
        id: 'canvas-add-stream',
        feature: 'canvas',
        desc: '畫布：在空畫布的搜尋框貼 Twitch 網址，直播與聊天室出現在畫布上，重新整理後可恢復',
        async run({ page, url, act, expect }) {
            await act('開啟畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await expect('起始畫布沒有任何播放器', () => document.querySelectorAll('iframe[src*="player.twitch.tv"]').length === 0);
            await act('在搜尋框輸入 Twitch 網址', async () => {
                await page.clickEl(centerSearchInput);
                await page.type(`https://www.twitch.tv/${DEMO_CHANNEL}`);
            });
            await act('按「開始觀看」', () => page.clickEl(centerSearchSubmit));
            await expect('畫布出現該頻道的播放器 iframe', (ch) => {
                const f = [...document.querySelectorAll('iframe')].find((x) => x.src.includes('player.twitch.tv') && x.src.includes(`channel=${ch}`));
                return f ? f.src.slice(0, 120) : null;
            }, { args: [DEMO_CHANNEL] });
            await expect('同一頻道的聊天室 iframe 也出現', (ch) => {
                const f = [...document.querySelectorAll('iframe')].find((x) => x.src.includes(`/embed/${ch}/chat`));
                return f ? f.src.slice(0, 120) : null;
            }, { args: [DEMO_CHANNEL] });
            await act('重新整理頁面', () => page.goto(url('/canvas')));
            await expect('跳出「恢復上次的觀看畫面？」對話框，且畫布還是空的', () => {
                const d = document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])');
                const empty = document.querySelectorAll('iframe[src*="player.twitch.tv"]').length === 0;
                return d && empty ? d.querySelector('h1, h2, h3')?.innerText.trim() || true : null;
            });
            await act('按「恢復」（對話框最後一顆有文字的按鈕）', () => page.clickEl(restoreButton));
            await expect('恢復後同一頻道的播放器回到畫布', (ch) => [...document.querySelectorAll('iframe')].some((x) => x.src.includes(`channel=${ch}`)), { args: [DEMO_CHANNEL] });
        },
    },
    {
        id: 'schedule-person',
        feature: 'schedule',
        desc: '個人週表頁：顯示實況主名稱、未來場次與嵌入入口',
        async run({ page, url, act, expect, DEMO_SLUG, DEMO_NAME }) {
            await act('開啟個人週表頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('h1 是實況主名稱', (name) => (document.querySelector('h1')?.innerText.trim() === name ? name : null), { args: [DEMO_NAME] });
            await expect('有「嵌入到我的網站」按鈕', () => !![...document.querySelectorAll('button')].find((b) => b.querySelector('svg[class*="code"]')));
            await act('按「嵌入到我的網站」', () => page.clickEl(() => [...document.querySelectorAll('button')].find((b) => b.querySelector('svg[class*="code"]'))));
            await expect('對話框開啟且預覽 iframe 有內容', () => {
                const f = document.querySelector('[role=dialog] iframe');
                const text = f?.contentDocument?.body?.innerText ?? '';
                return text.length > 20 ? text.slice(0, 60) : null;
            });
        },
    },
    {
        id: 'schedule-platform-tbd-board',
        feature: 'schedule',
        desc: '週表頁的平台未定場次：標籤與色點、兩個平台要選、只有一個直接開、Twitch 篩選',
        routeState: boardRouteState,
        async run(ctx) {
            const { page, url, act, expect, lang } = ctx;
            const label = tbdLabel(lang);
            await act('開啟開台週表', () => page.goto(url('/schedule')));
            await expect('[Scenario: 卡片不宣稱平台] 時段檢視：兩場未定寫「平台未定」且頭像沒有色點；一般場次有色點', (args) => {
                const cell = (name, i) => [...document.querySelectorAll('li')].filter((li) => li.querySelector('[title]')?.getAttribute('title')?.startsWith(name))[i];
                const both = cell(args.both, 0);
                const tube = cell(args.tube, 0);
                const regular = cell(args.tube, 1);
                if (!both || !tube || !regular) return null;
                const ok = [both, tube].every((li) => li.innerText.includes(args.label) && !li.querySelector('[data-platform-dot]'))
                    && !regular.innerText.includes(args.label) && !!regular.querySelector('[data-platform-dot]');
                return ok ? both.innerText.replace(/\s+/g, ' ') : null;
            }, { args: [{ both: TBD_DEMO.both, tube: TBD_DEMO.tubeOnly, label }] });

            await switchToDetailed(ctx);
            await expect('[Scenario: 卡片不宣稱平台] 詳細檢視也一樣', (t, l) => {
                const li = [...document.querySelectorAll('li')].find((x) => !x.querySelector('li') && x.querySelector('[role=checkbox]') && x.innerText.includes(t));
                return li && li.innerText.includes(l) && !li.querySelector('[data-platform-dot]') ? li.innerText.replace(/\s+/g, ' ') : null;
            }, { args: ['Board TBD both', label] });

            await clickRowTitle(ctx, '[Scenario: 兩個平台都有] 點未定場次', 'Board TBD both');
            await expect('[Scenario: 兩個平台都有] 出現 YouTube 與 Twitch 兩個選項', menuItems);
            await expect('[Scenario: 兩個平台都有] 選之前沒有離開週表、沒有播放器', () => location.pathname.endsWith('/schedule') && !document.querySelector('iframe[src*="player.twitch.tv"]'));
            await act('[Scenario: 兩個平台都有] 按 Esc 關掉選單', () => page.key('Escape', { keyCode: 27 }));
            await act('[Scenario: 兩個平台都有] 按「開原站」小圖示', () => clickWith(page, (t) => [...document.querySelectorAll('li')].find((x) => !x.querySelector('li') && x.innerText.includes(t))?.querySelector('button[aria-label*="YouTube"]'), 'Board TBD both'));
            await expect('[Scenario: 兩個平台都有] 開原站的兩個選項各連自己的頻道', (yt, tw) => {
                const hrefs = [...document.querySelectorAll('[role=menu] a[role=menuitem]')].map((a) => a.href);
                return hrefs.length === 2 && hrefs.some((h) => h.includes(yt)) && hrefs.some((h) => h.endsWith(`twitch.tv/${tw}`)) ? hrefs.join(' ') : null;
            }, { args: [TBD_DEMO.youtube, TBD_DEMO.twitchLogin] });
            await act('按 Esc 關掉選單', () => page.key('Escape', { keyCode: 27 }));

            await recordWindowOpen(page);
            await clickRowTitle(ctx, '[Scenario: 只有一個平台] 點只有 YouTube 的未定場次', 'Board TBD tube');
            await expect('[Scenario: 只有一個平台] 直接開 YouTube 頻道，沒有跳選單', (yt) => {
                if (document.querySelector('[role=menu]')) return null;
                return window.__opened?.length === 1 && window.__opened[0].includes(yt) ? window.__opened[0] : null;
            }, { args: [TBD_DEMO.youtubeOnly] });

            await act('[Scenario: 篩選 Twitch] 平台篩選按「Twitch」', () => page.clickEl(() => [...document.querySelectorAll('[role=radiogroup] [role=radio], [role=radiogroup] button')].find((b) => b.innerText.trim() === 'Twitch')));
            await expect('[Scenario: 篩選 Twitch] 有 Twitch 頻道的未定場次還在（仍標未定），沒有的不列', (args) => {
                const text = document.querySelector('main')?.innerText ?? document.body.innerText;
                return text.includes('Board TBD both') && text.includes(args.label) && !text.includes('Board TBD tube') && !text.includes('Board regular') ? true : null;
            }, { args: [{ label }] });

            await clickRowTitle(ctx, '[Scenario: 兩個平台都有] 再點一次未定場次', 'Board TBD both');
            await clickMenuItem(ctx, '[Scenario: 兩個平台都有] 選「Twitch」', 'Twitch');
            await expect('[Scenario: 兩個平台都有] 選了才加入畫布：出現該實況主的 Twitch 播放器', (ch) => [...document.querySelectorAll('iframe')].some((f) => f.src.includes('player.twitch.tv') && f.src.includes(`channel=${ch}`)), { args: [TBD_DEMO.twitchLogin] });
        },
    },
    {
        id: 'schedule-platform-tbd-mobile',
        feature: 'schedule',
        desc: '375px 寬：平台未定標籤與平台選單不造成橫向捲動，觸控尺寸下點得開',
        viewport: { width: 375, height: 812 },
        routeState: boardRouteState,
        async run(ctx) {
            const { page, url, act, expect, lang } = ctx;
            const label = tbdLabel(lang);
            await act('開啟開台週表', () => page.goto(url('/schedule')));
            await expect('時段檢視看得到「平台未定」', (l) => [...document.querySelectorAll('li')].some((li) => li.innerText.includes(l)), { args: [label] });
            await expect('時段檢視沒有橫向捲動', noHorizontalOverflow);
            await expect('時段檢視的標籤整個看得到，沒有被截掉', tagsNotClipped, { args: [label] });
            await clickRowTitle(ctx, '點兩個平台都有的那一格', TBD_DEMO.both);
            await expect('出現平台選項', menuItems);
            await clickMenuItem(ctx, '選「YouTube」', 'YouTube');
            await expect('那一格變成已勾選，出現選取列', (n) => !!document.querySelector('[role=region] button') && [...document.querySelectorAll('li input[type=checkbox]')].some((c) => c.checked && c.closest('label')?.title.startsWith(n)), { args: [TBD_DEMO.both] });
            await recordWindowOpen(page);
            await act('按「在畫布同時觀看」（只勾了一場沒有影片網址的 YouTube）', () => page.clickEl(() => [...document.querySelectorAll('[role=region] button')].find((b) => /在畫布同時觀看|Watch/.test(b.innerText))));
            await expect('改開 YouTube 頻道，而不是跳「沒有加入任何直播」', (yt) => (window.__opened?.[0]?.includes(yt) ? window.__opened[0] : null), { args: [TBD_DEMO.youtube] });
            await switchToDetailed(ctx);
            await expect('詳細檢視也看得到「平台未定」', (l) => [...document.querySelectorAll('li')].some((li) => li.innerText.includes(l)), { args: [label] });
            await expect('詳細檢視沒有橫向捲動', noHorizontalOverflow);
            await expect('詳細檢視的標籤整個看得到，沒有被截掉', tagsNotClipped, { args: [label] });
            await clickRowTitle(ctx, '點未定場次的整列', 'Board TBD both');
            await expect('選單兩個選項都在畫面內', () => {
                const items = [...document.querySelectorAll('[role=menu] [role=menuitem]')];
                const w = document.documentElement.clientWidth;
                return items.length === 2 && items.every((i) => i.getBoundingClientRect().left >= 0 && i.getBoundingClientRect().right <= w) ? true : null;
            });
        },
    },
    {
        id: 'schedule-platform-tbd-person',
        feature: 'schedule',
        desc: '個人週表頁與嵌入小工具寫「平台未定」；開台後併成一場 Twitch 直播、不列「也在 YouTube」',
        routeState: () => ({ platformTbd: { twitch: 'demo_channel' } }),
        async run(ctx) {
            const { page, base, url, act, expect, lang, server, DEMO_SLUG } = ctx;
            const label = tbdLabel(lang);
            await act('開啟個人週表頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('[Scenario: 個人頁與嵌入小工具] 個人頁那一列寫「平台未定」、不寫 YouTube、沒有色點', (l) => {
                const rows = [...document.querySelectorAll('li')].filter((li) => !li.querySelector('li') && li.querySelector('[role=checkbox]'));
                const tbd = rows.filter((li) => li.innerText.includes(l));
                return tbd.length === 1 && !tbd[0].innerText.includes('YouTube') && !tbd[0].querySelector('[data-platform-dot]') ? tbd[0].innerText.replace(/\s+/g, ' ') : null;
            }, { args: [label] });
            await expect('個人頁沒有橫向捲動', noHorizontalOverflow);
            await act('開啟嵌入小工具', () => page.goto(`${base}/embed/schedule/${DEMO_SLUG}?lang=${lang === 'zh-TW' ? 'zh-TW' : 'en'}`)); // 嵌入端點沒有語言前綴，不能用 url()
            await expect('[Scenario: 個人頁與嵌入小工具] 嵌入小工具第一場寫「平台未定」、不寫平台名', (l) => {
                const li = document.querySelector('li');
                return li && li.innerText.includes(l) && !/YouTube|Twitch/.test(li.innerText) ? li.innerText.replace(/\s+/g, ' ') : null;
            }, { args: [label] });

            server.platformTbd = { twitch: 'demo_channel', merged: true };
            await act('[Scenario: 預告猜不到平台，實際開在 Twitch] 開台後重新開啟個人頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('[Scenario: 預告猜不到平台，實際開在 Twitch] 只有一場 Twitch 直播，沒有「也在 YouTube」', () => {
                const text = document.body.innerText;
                if (!text.includes('Now on Twitch')) return null;
                return !/也在 YouTube|Also on YouTube/.test(text) ? true : null;
            });
        },
    },
    {
        id: 'schedule-platform-tbd-canvas-home',
        feature: 'schedule',
        desc: '空畫布首頁「即將開台」的平台未定卡片寫「平台未定」，不掛 YouTube／Twitch 標籤',
        routeState: () => ({ apiResponses: { 'GET /api/schedule/snapshot': () => ({ body: demoTbdSnapshot({ soon: true }) }) } }),
        async run({ page, url, act, expect, lang }) {
            await act('開啟空畫布', () => page.goto(url('/canvas')));
            // 限時活動頁籤可能排在前面；「即將開台」固定是最後一個
            await expect('頁籤出現', () => document.querySelectorAll('[role=tab]').length || null);
            await act('點「即將開台」頁籤', () => page.clickEl(() => [...document.querySelectorAll('[role=tab]')].at(-1)));
            await expect('即將開台：未定卡片寫「平台未定」、沒有平台標籤；一般卡片有 YouTube 標籤', (l) => {
                const card = (title) => [...document.querySelectorAll('a, div')].filter((e) => e.querySelector('.aspect-video') && e.innerText.includes(title)).pop();
                const tbd = card('Board TBD both');
                const regular = card('Board regular');
                if (!tbd || !regular) return null;
                return tbd.innerText.includes(l) && !/YouTube|Twitch/.test(tbd.innerText) && regular.innerText.includes('YouTube') ? tbd.innerText.replace(/\s+/g, ' ') : null;
            }, { args: [tbdLabel(lang)] });
        },
    },
    {
        id: 'admin-schedule-health',
        feature: 'schedule',
        desc: '後台總覽的每日週表排程健康卡：異常列出原因、恢復後顯示正常、讀不到顯示未知',
        lang: 'zh-TW',
        storage: () => ({ [FAKE_SESSION_KEY]: JSON.stringify(fakeSession('zh-TW', { aal: 'aal2' })) }),
        routeState: () => ({
            apiResponses: { 'GET /api/admin/schedule-health': { body: { ok: true, health: { status: 'alert', last_finished_at: new Date(Date.now() - 40 * 3_600_000).toISOString(), problems: [{ code: 'stalled', detail: '超過 30 小時沒有跑完' }], sources: {} } } } },
        }),
        async run({ page, url, act, expect, server }) {
            const respond = (health) => { server.apiResponses = { 'GET /api/admin/schedule-health': health ? { body: { ok: true, health } } : { status: 500, body: { ok: false } } }; };
            const card = (word) => {
                const s = document.querySelector('section[aria-label="每日週表排程"]');
                return s && s.querySelector('[role=status]')?.innerText.trim() === word ? s.innerText.replace(/\s+/g, ' ') : null;
            };
            await act('開啟後台', () => page.goto(url('/admin')));
            await expect('異常：紅燈與原因說明', card, { args: ['異常'] });
            await expect('列出每個問題的說明', () => document.body.innerText.includes('超過 30 小時沒有跑完'));
            respond({ status: 'ok', last_finished_at: new Date().toISOString(), problems: [], sources: {} });
            await act('重新整理', () => page.goto(url('/admin')));
            await expect('正常：綠燈與最後完成時間', card, { args: ['正常'] });
            respond(null);
            await act('重新整理（健康端點壞掉）', () => page.goto(url('/admin')));
            await expect('讀不到：顯示未知，不是正常', card, { args: ['未知'] });
        },
    },
    {
        id: 'settings-login-entry',
        feature: 'account',
        desc: '設定頁（未登入）：帳號區有登入入口，點了到登入頁看到三種登入方式',
        async run({ page, url, act, expect }) {
            await act('開啟設定頁', () => page.goto(url('/settings')));
            await expect('帳號區顯示未登入卡片', () => !!document.querySelector('#account [data-slot=account-signed-out] button'));
            await act('按「登入」', () => page.clickEl('#account [data-slot=account-signed-out] button'));
            await expect('到登入頁且有三顆登入按鈕', () => (/\/login$/.test(location.pathname) && document.querySelectorAll('main button').length >= 3
                ? [...document.querySelectorAll('main button')].slice(0, 3).map((b) => b.innerText.trim()) : null));
        },
    },
    // ---------------------------------------------------------------------------
    // 分享連結（openspec/specs/canvas-share-link）：標籤 [Scenario: …] 對應 spec 的 Scenario 名稱
    // ---------------------------------------------------------------------------
    {
        id: 'share-link-open',
        feature: 'share-link',
        desc: '開啟 /canvas?streams=…：一個頻道不帶聊天室、帶 chat=1、多個頻道、YouTube 影片、五台帶 chat=1 只顯示直播',
        async run({ page, url, act, expect, sleep }) {
            await act('[Scenario: 一個 Twitch 頻道、不帶聊天室] 開啟 /canvas?streams=tw:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel')));
            await expect('[Scenario: 一個 Twitch 頻道、不帶聊天室] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('等連結處理完（網址換回乾淨路徑）', urlIsClean);
            await sleep(1500);
            await expect('[Scenario: 一個 Twitch 頻道、不帶聊天室] 畫布上沒有 demo_channel 的聊天室', noTwitchChats);

            await act('[Scenario: 帶 chat=1 時聊天室一起出現] 開啟 /canvas?streams=tw:demo_channel&chat=1', () => page.goto(url('/canvas?streams=tw:demo_channel&chat=1')));
            await expect('[Scenario: 帶 chat=1 時聊天室一起出現] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 帶 chat=1 時聊天室一起出現] 畫布出現 demo_channel 的聊天室', chatsMatch, { args: [['demo_channel']] });

            await act('[Scenario: 多個頻道] 開啟 /canvas?streams=tw:demo_channel,tw:night_radio', () => page.goto(url('/canvas?streams=tw:demo_channel,tw:night_radio')));
            await expect('[Scenario: 多個頻道] 畫布同時出現 demo_channel 與 night_radio 兩個播放器', playersMatch, { args: [['demo_channel', 'night_radio'], true] });

            await act('[Scenario: 連結含 YouTube 影片] 開啟 /canvas?streams=yt:dQw4w9WgXcQ&chat=1', () => page.goto(url('/canvas?streams=yt:dQw4w9WgXcQ&chat=1')));
            await expect('[Scenario: 連結含 YouTube 影片] 畫布出現影片 dQw4w9WgXcQ 的聊天室', (id) => {
                const f = [...document.querySelectorAll('iframe')].find((x) => x.src.includes('youtube.com/live_chat') && x.src.includes(`v=${id}`));
                return f ? f.src.slice(0, 120) : null;
            }, { args: ['dQw4w9WgXcQ'] });

            // 只有 1、2、3、4、6 台有含聊天室的版型：先看 4 台有聊天室（對照組，證明聊天室在這個環境本來就出得來），再看 5 台沒有，最後 6 台又有
            const five = ['ch01', 'ch02', 'ch03', 'ch04', 'ch05'];
            const link = (list) => `/canvas?streams=${list.map((c) => `tw:${c}`).join(',')}&chat=1`;
            await act('[觀察] 開啟列了 4 個頻道、帶 chat=1 的連結（有含聊天室的版型）', () => page.goto(url(link(five.slice(0, 4)))));
            await expect('[觀察] 4 台：4 個播放器都在', playersMatch, { args: [five.slice(0, 4), true] });
            await expect('[觀察] 4 台：每台都有聊天室', chatsMatch, { args: [five.slice(0, 4)] });

            await act('[Scenario: 五台帶 chat=1 只顯示直播] 開啟列了 5 個不同 Twitch 頻道（ch01…ch05）、帶 chat=1 的連結', () => page.goto(url(link(five))));
            await expect('[Scenario: 五台帶 chat=1 只顯示直播] 畫布出現這 5 個頻道的播放器，共 5 個', playersMatch, { args: [five, true] });
            await expect('等連結處理完（網址換回乾淨路徑）', urlIsClean);
            await sleep(1500);
            await expect('[Scenario: 五台帶 chat=1 只顯示直播] 畫布上沒有任何聊天室', noTwitchChats);

            await act('[觀察] 開啟列了 6 個頻道、帶 chat=1 的連結（又回到有含聊天室的版型）', () => page.goto(url(link([...five, 'ch06']))));
            await expect('[觀察] 6 台：6 個播放器都在', playersMatch, { args: [[...five, 'ch06'], true] });
            await expect('[觀察] 6 台：每台都有聊天室', chatsMatch, { args: [[...five, 'ch06']] });
        },
    },
    {
        id: 'share-link-clean-url-zh',
        feature: 'share-link',
        lang: 'zh-TW',
        desc: '繁中：開啟 /zh-TW/canvas?streams=… 處理完，網址換回 /zh-TW/canvas（固定繁中，不受 --lang 影響）',
        async run({ page, url, act, expect }) {
            await act('[Scenario: 繁中網址保留語言前綴] 開啟 /zh-TW/canvas?streams=tw:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel')));
            await expect('[Scenario: 繁中網址保留語言前綴] 播放器已出現', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 繁中網址保留語言前綴] 網址列路徑是 /zh-TW/canvas、沒有查詢參數', (want) => (location.pathname === want && location.search === '' ? { pathname: location.pathname, search: location.search } : null), { args: ['/zh-TW/canvas'] });
        },
    },
    {
        id: 'share-link-clean-url-en',
        feature: 'share-link',
        lang: 'en',
        desc: '英文：開啟 /canvas?streams=… 處理完，網址換回 /canvas（固定英文，不受 --lang 影響）',
        async run({ page, url, act, expect }) {
            await act('[Scenario: 英文網址] 以英文語系開啟 /canvas?streams=tw:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel')));
            await expect('[Scenario: 英文網址] 播放器已出現', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 英文網址] 網址列路徑是 /canvas、沒有查詢參數', (want) => (location.pathname === want && location.search === '' ? { pathname: location.pathname, search: location.search } : null), { args: ['/canvas'] });
        },
    },
    {
        id: 'share-link-replaces-existing',
        feature: 'share-link',
        desc: '畫布上原本有 night_radio，開啟分享連結後只剩連結裡的頻道，且不問是否恢復',
        async run(ctx) {
            const { page, url, act, expect, sleep } = ctx;
            await act('[Scenario: 原本正在看別台] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'night_radio', '[Scenario: 原本正在看別台] 前置');
            await act('[Scenario: 原本正在看別台] 開啟 /canvas?streams=tw:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel')));
            await expect('[Scenario: 原本正在看別台] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], false] });
            await expect('等連結處理完（網址換回乾淨路徑）', urlIsClean);
            await sleep(1500);
            await expect('[Scenario: 原本正在看別台] 畫布上沒有 night_radio 的播放器', playersWithout, { args: [['night_radio'], 1] });
            await expect('[Scenario: 原本正在看別台] 沒有出現「恢復上次的觀看畫面？」對話框', () => (document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])') ? null : { restoreDialogs: 0 }));
        },
    },
    {
        id: 'share-link-tolerance',
        feature: 'share-link',
        desc: '清單容錯：不合法項目被忽略、重複與大小寫只出現一次、ID 前後的空白被去掉',
        async run({ page, url, act, expect }) {
            await act('[Scenario: 不合法的項目被忽略] 開啟 /canvas?streams=bad,xx:foo,tw:demo_channel,tw:has.dot', () => page.goto(url('/canvas?streams=bad,xx:foo,tw:demo_channel,tw:has.dot')));
            await expect('[Scenario: 不合法的項目被忽略] 網址換回乾淨路徑（處理完）', urlIsClean);
            await expect('[Scenario: 不合法的項目被忽略] 畫布只出現 demo_channel 一個播放器', playersMatch, { args: [['demo_channel'], true] });

            await act('[Scenario: 重複與大小寫不同的同一台只出現一次] 開啟 /canvas?streams=tw:demo_channel,tw:DEMO_CHANNEL,tw:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel,tw:DEMO_CHANNEL,tw:demo_channel')));
            await expect('[Scenario: 重複與大小寫不同的同一台只出現一次] 網址換回乾淨路徑（處理完）', urlIsClean);
            await expect('[Scenario: 重複與大小寫不同的同一台只出現一次] 畫布只出現一個 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });

            await act('[Scenario: ID 前後的空白被去掉] 開啟 /canvas?streams=tw:%20demo_channel（ID 前面有一個空白）', () => page.goto(url('/canvas?streams=tw:%20demo_channel')));
            await expect('[Scenario: ID 前後的空白被去掉] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: ID 前後的空白被去掉] 網址換回乾淨路徑（處理完）', urlIsClean);
        },
    },
    {
        id: 'share-link-over-limit',
        feature: 'share-link',
        desc: '超過 16 台：連結列 17 個頻道，只收前 16 個、第 17 個不出現',
        async run({ page, url, act, expect }) {
            const channels = Array.from({ length: 17 }, (_, i) => `ch${String(i + 1).padStart(2, '0')}`);
            const first16 = channels.slice(0, 16);
            await act('[Scenario: 超過 16 台] 開啟列了 17 個不同 Twitch 頻道（ch01…ch17）的分享連結', () => page.goto(url(`/canvas?streams=${channels.map((c) => `tw:${c}`).join(',')}`)));
            await expect('[Scenario: 超過 16 台] 網址換回乾淨路徑（處理完）', urlIsClean, { timeout: 60_000 });
            await expect('[觀察] 畫布上實際的播放器 iframe：數量、頻道清單、不重複的頻道數', () => {
                const got = [...document.querySelectorAll('iframe')].map((f) => /player\.twitch\.tv\/\?channel=([^&]+)/.exec(f.src)?.[1]).filter(Boolean);
                return got.length ? { count: got.length, unique: new Set(got).size, channels: got.slice().sort().join(' ') } : null;
            });
            await expect('[Scenario: 超過 16 台] 畫布出現前 16 個頻道（ch01…ch16）的播放器，共 16 個', playersMatch, { args: [first16, true], timeout: 5_000 });
            await expect('[Scenario: 超過 16 台] 第 17 個頻道 ch17 的播放器沒有出現', playersWithout, { args: [['ch17'], 16], timeout: 5_000 });
        },
    },
    {
        id: 'share-link-no-valid-items',
        feature: 'share-link',
        desc: '清單沒有任何合法項目：空畫布維持空白與搜尋框；原本有直播時照常問是否恢復',
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            await act('[Scenario: 沒有任何合法項目] 在空的畫布狀態開啟 /canvas?streams=bad,xx:foo&utm_source=verify', () => page.goto(url('/canvas?streams=bad,xx:foo&utm_source=verify')));
            await expect('[Scenario: 沒有任何合法項目] 畫布顯示空畫布的搜尋框', centerSearchForm);
            await sleep(1500);
            await expect('[Scenario: 沒有任何合法項目] 畫布維持空白（沒有任何播放器 iframe）', () => (document.querySelectorAll('iframe[src*="player.twitch.tv"]').length === 0 ? { players: 0, search: location.search } : null));

            const cleanCanvasPath = ctx.lang === 'zh-TW' ? '/zh-TW/canvas' : '/canvas';
            await expect(`[Scenario: 沒有任何合法項目時網址換回乾淨路徑] 網址列路徑是 ${cleanCanvasPath}、沒有查詢參數`, (want) => (location.pathname === want && location.search === '' ? { pathname: location.pathname, search: location.search } : null), { args: [cleanCanvasPath] });

            await check('[不變的行為] GA 的 page_view 仍帶原始網址（utm_source 還在）', () => page.consoleLines.find((l) => l.includes('page_view') && l.includes('utm_source=verify')) ?? null);

            // 第二個 Scenario 需要「原本的畫布上有直播」：用搜尋框加入 night_radio（使用者路徑），再開一次沒有合法項目的連結
            await addChannelViaSearch(ctx, 'night_radio', '[Scenario: 沒有任何合法項目時不影響原本的畫布] 前置');
            await act('[Scenario: 沒有任何合法項目時不影響原本的畫布] 開啟 /canvas?streams=bad,xx:foo', () => page.goto(url('/canvas?streams=bad,xx:foo')));
            await expect('[Scenario: 沒有任何合法項目時不影響原本的畫布] 出現「恢復上次的觀看畫面？」對話框（排除「試試新版畫布」提示），畫布還沒放回直播', () => {
                const d = document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])');
                return d ? { title: d.querySelector('h1, h2, h3')?.innerText.trim() || null, players: document.querySelectorAll('iframe[src*="player.twitch.tv"]').length } : null;
            });
            await expect(`[Scenario: 沒有任何合法項目時網址換回乾淨路徑] 原本有直播時網址列一樣是 ${cleanCanvasPath}、沒有查詢參數`, (want) => (location.pathname === want && location.search === '' ? { pathname: location.pathname, search: location.search } : null), { args: [cleanCanvasPath] });
        },
    },
    {
        id: 'share-link-button',
        feature: 'share-link',
        clipboard: 'allow',
        desc: '分享按鈕：複製連結與提示，複製出來的連結在全新瀏覽器狀態可還原同一個畫布',
        async run(ctx) {
            const { page, url, base, act, expect, check, fresh } = ctx;
            await act('[Scenario: 有直播與聊天室時複製連結] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'demo_channel', '[Scenario: 有直播與聊天室時複製連結] 前置');
            await clickShare(ctx, '[Scenario: 有直播與聊天室時複製連結] 按動態島的「分享畫布」');
            const want = `${base}/canvas?streams=tw:demo_channel&chat=1`;
            const copied = await check(`[Scenario: 有直播與聊天室時複製連結] 剪貼簿的內容是 ${want}`, clipboardIs(ctx, want));
            await expect('[Scenario: 有直播與聊天室時複製連結] 畫面顯示已複製的提示（success toast）', toastObserved, { args: ['success'] });

            const other = await fresh();
            await other.act('[Scenario: 複製出來的連結可以還原同一個畫布] 在全新的瀏覽器狀態開啟剪貼簿裡的連結', () => other.page.goto(copied));
            await other.expect('[Scenario: 複製出來的連結可以還原同一個畫布] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await other.expect('[Scenario: 複製出來的連結可以還原同一個畫布] 畫布出現 demo_channel 的聊天室', chatsMatch, { args: [['demo_channel']] });
        },
    },
    {
        id: 'share-link-no-lang-prefix',
        feature: 'share-link',
        lang: 'zh-TW',
        clipboard: 'allow',
        desc: '繁中介面按分享：複製出來的連結不帶 /zh-TW（固定繁中，不受 --lang 影響）',
        async run(ctx) {
            const { page, url, base, act, expect, check } = ctx;
            await act('[Scenario: 繁中介面複製的連結不帶語言前綴] 開啟 /zh-TW/canvas', () => page.goto(url('/canvas')));
            await expect('[Scenario: 繁中介面複製的連結不帶語言前綴] 網址列路徑是 /zh-TW/canvas', () => (location.pathname === '/zh-TW/canvas' ? { pathname: location.pathname } : null));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'demo_channel', '[Scenario: 繁中介面複製的連結不帶語言前綴] 前置');
            await clickShare(ctx, '[Scenario: 繁中介面複製的連結不帶語言前綴] 按動態島的「分享畫布」');
            const want = `${base}/canvas?streams=tw:demo_channel&chat=1`;
            await check(`[Scenario: 繁中介面複製的連結不帶語言前綴] 剪貼簿的內容是 ${want}`, clipboardIs(ctx, want));
        },
    },
    {
        id: 'share-link-recipient-language-en',
        feature: 'share-link',
        lang: 'en',
        // 反過來：偏好英文、瀏覽器語言是繁中
        acceptLanguage: 'zh-TW',
        desc: '偏好英文的收件人（瀏覽器語言繁中）開無前綴的分享連結：網址維持 /canvas、頁面是英文',
        async run({ page, base, act, expect }) {
            await act('[Scenario: 偏好英文的收件人開啟連結] 開啟 /canvas?streams=tw:demo_channel（語言偏好英文、瀏覽器語言繁中）', () => page.goto(`${base}/canvas?streams=tw:demo_channel`));
            await expect('[Scenario: 偏好英文的收件人開啟連結] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 偏好英文的收件人開啟連結] 網址列是 /canvas、沒有查詢參數', () => (location.pathname === '/canvas' && location.search === '' ? { pathname: location.pathname } : null));
            await expect('[Scenario: 偏好英文的收件人開啟連結] 頁面語言是英文', () => (document.documentElement.lang.toLowerCase().startsWith('en') ? { htmlLang: document.documentElement.lang } : null));
        },
    },
    {
        id: 'share-link-recipient-language',
        feature: 'share-link',
        lang: 'en',
        // 收件人的語言偏好是繁中（localStorage），瀏覽器語言是英文：偏好沒被讀到的話會變成英文，這條才擋得住
        storage: { i18nextLng: 'zh-TW' },
        acceptLanguage: 'en-US',
        desc: '偏好繁中的收件人開無前綴的分享連結：播放器出現、網址換成 /zh-TW/canvas、頁面是繁中',
        async run({ page, base, act, expect }) {
            await act('[Scenario: 偏好繁中的收件人開啟連結] 開啟 /canvas?streams=tw:demo_channel（語言偏好繁中）', () => page.goto(`${base}/canvas?streams=tw:demo_channel`));
            await expect('[Scenario: 偏好繁中的收件人開啟連結] 畫布出現 demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 偏好繁中的收件人開啟連結] 網址列變成 /zh-TW/canvas、沒有查詢參數', () => (location.pathname === '/zh-TW/canvas' && location.search === '' ? { pathname: location.pathname } : null));
            await expect('[Scenario: 偏好繁中的收件人開啟連結] 頁面語言是繁體中文', () => (document.documentElement.lang.toLowerCase().startsWith('zh-tw') ? { htmlLang: document.documentElement.lang } : null));
        },
    },
    {
        id: 'share-link-lowercase',
        feature: 'share-link',
        clipboard: 'allow',
        desc: '頻道名有大寫：用 twitch.tv/DEMO_CHANNEL 加入再按分享，連結裡的頻道名是小寫',
        async run(ctx) {
            const { page, url, base, act, expect, check } = ctx;
            await act('[Scenario: 頻道名有大寫時連結裡是小寫] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            // 前置：頻道名從使用者輸入的大寫進到畫布；畫布上的 id 可能保留大寫，所以等待條件不分大小寫
            await act('[Scenario: 頻道名有大寫時連結裡是小寫] 在搜尋框輸入 https://www.twitch.tv/DEMO_CHANNEL', async () => {
                await page.clickEl(centerSearchInput);
                await page.type('https://www.twitch.tv/DEMO_CHANNEL');
            });
            await act('按「開始觀看」', () => page.clickEl(centerSearchSubmit));
            await expect('[Scenario: 頻道名有大寫時連結裡是小寫] 前置：畫布出現 DEMO_CHANNEL 的播放器與聊天室（觀察 iframe 實際的頻道名）', () => {
                const all = [...document.querySelectorAll('iframe')].map((x) => x.src);
                const player = all.find((u) => /player\.twitch\.tv\/\?channel=demo_channel/i.test(u));
                const chat = all.find((u) => /\/embed\/demo_channel\/chat/i.test(u));
                return player && chat ? { player: /channel=([^&]+)/.exec(player)[1], chat: /\/embed\/([^/]+)\/chat/.exec(chat)[1] } : null;
            });
            await clickShare(ctx, '[Scenario: 頻道名有大寫時連結裡是小寫] 按動態島的「分享畫布」');
            const want = `${base}/canvas?streams=tw:demo_channel&chat=1`;
            await check(`[Scenario: 頻道名有大寫時連結裡是小寫] 剪貼簿的內容是 ${want}（頻道名是小寫）`, clipboardIs(ctx, want));
        },
    },
    {
        id: 'share-link-empty-canvas',
        feature: 'share-link',
        clipboard: 'allow',
        desc: '空畫布按分享：顯示要先加入直播的提示，剪貼簿不變',
        async run(ctx) {
            const { page, url, act, expect, check, writeClipboard } = ctx;
            await act('[Scenario: 空畫布按分享] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await expect('起始畫布沒有任何播放器', () => document.querySelectorAll('iframe[src*="player.twitch.tv"]').length === 0);
            await act('[Scenario: 空畫布按分享] 把剪貼簿設成 sentinel', () => writeClipboard('sentinel'));
            await check('[Scenario: 空畫布按分享] 剪貼簿目前是 sentinel', clipboardIs(ctx, 'sentinel'));
            await clickShare(ctx, '[Scenario: 空畫布按分享] 按動態島的「分享畫布」');
            await expect('[Scenario: 空畫布按分享] 畫面顯示要先加入直播的提示（error toast）', toastObserved, { args: ['error'] });
            await check('[Scenario: 空畫布按分享] 剪貼簿內容仍是 sentinel', clipboardIs(ctx, 'sentinel'));
        },
    },
    {
        id: 'share-link-clipboard-denied',
        feature: 'share-link',
        clipboard: 'deny',
        desc: '剪貼簿權限被拒：跳出 prompt 對話框，預填分享連結',
        async run(ctx) {
            const { page, url, base, act, expect, check, actTakingPrompt } = ctx;
            await act('[Scenario: 剪貼簿權限被拒] 開啟空畫布（瀏覽器已拒絕寫入剪貼簿）', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'demo_channel', '[Scenario: 剪貼簿權限被拒] 前置');
            const want = `${base}/canvas?streams=tw:demo_channel&chat=1`;
            await showIsland(page, ctx.sleep, 'share');
            const dialog = await actTakingPrompt('[Scenario: 剪貼簿權限被拒] 按動態島的「分享畫布」', () => page.clickEl('[data-island-fn="share"]'));
            await check(`[Scenario: 剪貼簿權限被拒] 跳出瀏覽器的輸入對話框（prompt），預填內容是 ${want}`, async () => (dialog.type === 'prompt' && dialog.defaultPrompt === want ? dialog : null));
        },
    },
    {
        id: 'analytics-reserved-params',
        feature: 'analytics',
        desc: 'GA 事件參數不撞保留字：換畫布外殼用 entry_point，整段沒有任何事件帶 source',
        async run(ctx) {
            const { page, url, act, expect, check } = ctx;
            const prompt = '[role=dialog][aria-labelledby=room-prompt-title]';
            await act('[Scenario: 從提示切換到新版畫布] 開啟 /canvas', () => page.goto(url('/canvas')));
            await expect('[Scenario: 從提示切換到新版畫布] 出現「試試新版畫布」提示', (sel) => !!document.querySelector(sel), { args: [prompt] });
            await act('[Scenario: 從提示切換到新版畫布] 按提示裡的切換按鈕', () => page.clickEl(`${prompt} button:last-of-type`));
            await check('[Scenario: 從提示切換到新版畫布] canvas_shell_switch 帶 entry_point: prompt', () => {
                const line = gaLines(page, 'canvas_shell_switch').at(-1);
                if (!line) return null;
                if (!line.includes('"entry_point":"prompt"') || !line.includes('"to":"room"')) throw new Error(line);
                return line;
            });
            await check('[Scenario: 從提示切換到新版畫布] 這段操作送出的事件都沒有 source、medium、campaign 參數', () => {
                const events = page.consoleLines.filter((l) => l.startsWith('[GA4 Mock] event '));
                const bad = events.filter((l) => /"(source|medium|campaign|term|content)":/.test(l));
                if (bad.length) throw new Error(bad.join('\n'));
                return `${events.length} 個事件`;
            });
        },
    },
    {
        id: 'analytics-page-path',
        feature: 'analytics',
        desc: 'page_view 的 page_path 不含查詢字串，page_location 保留完整網址',
        async run(ctx) {
            const { page, url, act, expect, check } = ctx;
            await act('[Scenario: 帶查詢字串的網址] 開啟 /canvas?streams=bad&utm_source=verify', () => page.goto(url('/canvas?streams=bad&utm_source=verify')));
            await expect('畫布顯示空畫布的搜尋框', centerSearchForm);
            const path = ctx.lang === 'zh-TW' ? '/zh-TW/canvas' : '/canvas';
            await check(`[Scenario: 帶查詢字串的網址] page_view 的 page_path 是 ${path}，page_location 還帶著 utm_source=verify`, () => {
                const line = gaLines(page, 'page_view')[0];
                if (!line) return null;
                if (!line.includes(`"page_path":"${path}"`) || !/"page_location":"[^"]*utm_source=verify/.test(line)) throw new Error(line);
                return line;
            });
        },
    },
    {
        id: 'analytics-session-revival',
        feature: 'analytics',
        clipboard: 'allow',
        desc: '閒置超過 30 分鐘：回來後的第一個事件前補 page_view；正要離開的 session_end 不送',
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            await act('[Scenario: 閒置後回來操作] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'demo_channel', '[Scenario: 閒置後回來操作] 前置');
            const pageViewsBefore = gaLines(page, 'page_view').length;
            await act('[Scenario: 閒置後回來操作] 時鐘往後撥 31 分鐘', () => advanceClock(page, 31));
            await clickShare(ctx, '[Scenario: 閒置後回來操作] 按動態島的「分享畫布」');
            await check('[Scenario: 閒置後回來操作] copy_link 之前多了一個 page_view', () => {
                const lines = page.consoleLines;
                const copy = lines.findIndex((l) => l.startsWith('[GA4 Mock] event copy_link'));
                if (copy < 0) return null;
                const views = gaLines(page, 'page_view');
                if (views.length !== pageViewsBefore + 1) throw new Error(`page_view 共 ${views.length} 次，閒置前 ${pageViewsBefore} 次`);
                if (lines.lastIndexOf(views.at(-1)) > copy) throw new Error('補的 page_view 排在 copy_link 之後');
                return views.at(-1);
            });

            await act('[Scenario: 30 分鐘內離開] 沒有閒置，直接換到首頁（整頁載入）', async () => {
                await recordLeaveLog(page);
                await page.goto(url('/'));
            });
            await check('[Scenario: 30 分鐘內離開] 離開畫布時送出 session_end', async () => {
                const log = await leaveLog(page);
                return log.includes('session_end') ? log : null;
            });

            // 上一個事件的時間記在 localStorage，是畫布那一頁撥快 31 分鐘時記的；換頁後時鐘回到真實時間，所以這裡要撥 62 分鐘
            await act('[Scenario: 閒置後直接離開] 時鐘再往後撥 31 分鐘，再換到 /faq（整頁載入）', async () => {
                await sleep(1500);
                await advanceClock(page, 62);
                await recordLeaveLog(page);
                await page.goto(url('/faq'));
            });
            await sleep(1500);
            await check('[Scenario: 閒置後直接離開] 離開首頁時沒有送任何事件（沒有 session_end，也沒有補 page_view）', async () => {
                const log = await leaveLog(page);
                if (log.length) throw new Error(`離開時送了：${log.join(', ')}`);
                return '沒有事件';
            });
        },
    },
    {
        id: 'analytics-add-favorite',
        feature: 'analytics',
        desc: '加入收藏送出 add_favorite，只帶平台',
        async run(ctx) {
            const { page, url, act, expect, check } = ctx;
            await act('[Scenario: 把畫布上的直播加入收藏] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('空畫布中央有搜尋框', centerSearchForm);
            await addChannelViaSearch(ctx, 'demo_channel', '[Scenario: 把畫布上的直播加入收藏] 前置');
            await act('[Scenario: 把畫布上的直播加入收藏] 按動態島的一鍵收藏', async () => {
                await showIsland(page, ctx.sleep, 'save');
                await page.clickEl('[data-island-fn="save"]');
            });
            await check('[Scenario: 把畫布上的直播加入收藏] add_favorite 帶 platform: twitch，沒有頻道名稱', () => {
                const line = gaLines(page, 'add_favorite').at(-1);
                if (!line) return null;
                if (!line.includes('"platform":"twitch"') || line.includes('demo_channel')) throw new Error(line);
                return line;
            });
        },
    },
    {
        id: 'account-analytics-login-state',
        feature: 'analytics',
        signedIn: true,
        desc: '使用者屬性 login_state 跟著登入狀態；按登出送 logout',
        async run(ctx) {
            const { page, url, act, expect, check } = ctx;
            await act('[Scenario: 已登入的使用者] 以已登入的狀態開啟設定頁', () => page.goto(url('/settings')));
            await expect('[Scenario: 已登入的使用者] 帳號區顯示登入方式清單', () => document.querySelectorAll('#account li').length >= 3);
            await check('[Scenario: 已登入的使用者] 使用者屬性 login_state 是 signed_in', () => (lastLoginState(page) === 'signed_in' ? loginStateLines(page).at(-1) : null));

            await act('[Scenario: 按登出] 按帳號區的「登出」', () => page.clickEl(signOutButton));
            await check('[Scenario: 按登出] 送出一次 logout，reason 是 user', () => {
                const lines = gaLines(page, 'logout');
                if (!lines.length) return null;
                if (lines.length > 1 || !lines[0].includes('"reason":"user"')) throw new Error(lines.join('\n'));
                return lines[0];
            });
            await expect('[Scenario: 登出後] 帳號區變回未登入卡片', () => !!document.querySelector('#account [data-slot=account-signed-out] button'));
            await check('[Scenario: 登出後] 使用者屬性 login_state 變成 anon，而且排在 logout 之後', () => {
                if (lastLoginState(page) !== 'anon') return null;
                const lines = page.consoleLines;
                if (lines.lastIndexOf(loginStateLines(page).at(-1)) < lines.indexOf(gaLines(page, 'logout')[0])) throw new Error('login_state 在 logout 之前就改了');
                return loginStateLines(page).at(-1);
            });

            const before = page.consoleLines.length;
            await act('[Scenario: 未登入的訪客] 沒有登入資料了，重新開啟設定頁（整頁載入）', () => page.goto(url('/settings')));
            await expect('[Scenario: 未登入的訪客] 帳號區顯示未登入卡片', () => !!document.querySelector('#account [data-slot=account-signed-out] button'));
            await check('[Scenario: 未登入的訪客] 這次載入設定的 login_state 是 anon，沒有 login 或 logout 事件', () => {
                const lines = page.consoleLines.slice(before);
                const state = lines.filter((l) => l.startsWith('[GA4 Mock] set user_properties') && l.includes('"login_state"'));
                if (!state.length) return null;
                const bad = [...state.filter((l) => !l.includes('"login_state":"anon"')), ...lines.filter((l) => /^\[GA4 Mock\] event (login|logout|sign_up) /.test(l))];
                if (bad.length) throw new Error(bad.join('\n'));
                return state.at(-1);
            });
        },
    },
    {
        id: 'account-analytics-login',
        feature: 'analytics',
        desc: '按登入、從平台回來：失敗送 login_error，成功送一次 login（帶平台、不帶帳號資料），重新整理不再送',
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            await act('[Scenario: 平台回報錯誤] 未登入，開啟登入頁', () => page.goto(url('/login')));
            await expect('[Scenario: 平台回報錯誤] 有「用 Twitch 登入」', twitchLoginButton);
            await act('[Scenario: 平台回報錯誤] 按「用 Twitch 登入」', () => page.clickEl(twitchLoginButton));
            await check('[Scenario: 平台回報錯誤] 瀏覽器被帶去登入服務（provider=twitch）', leftForProvider(page));
            await act('[Scenario: 平台回報錯誤] 平台帶著 error_code=unexpected_failure 把人送回登入頁', () => page.goto(url('/login?error=server_error&error_code=unexpected_failure&error_description=Database+error+saving+new+user')));
            await expect('[Scenario: 平台回報錯誤] 登入頁顯示錯誤，網址上的錯誤參數已拿掉', () => (document.querySelector('main [role=alert]') && !location.search ? document.querySelector('main [role=alert]').innerText.trim() : null));
            await check('[Scenario: 平台回報錯誤] 送出 login_error，reason 是 unexpected_failure；沒有 login', () => {
                const line = gaLines(page, 'login_error').at(-1);
                if (!line) return null;
                if (!line.includes('"reason":"unexpected_failure"') || gaLines(page, 'login').length) throw new Error([line, ...gaLines(page, 'login')].join('\n'));
                return line;
            });

            await act('[Scenario: 從平台登入回來] 再按一次「用 Twitch 登入」', () => page.clickEl(twitchLoginButton));
            await check('[Scenario: 從平台登入回來] 瀏覽器被帶去登入服務（provider=twitch）', leftForProvider(page));
            await act('[Scenario: 從平台登入回來] 平台登入完成，帶著 ?code= 回到登入頁', () => page.goto(url('/login?code=verify-demo-code')));
            await check('[Scenario: 從平台登入回來] 送出一次 login，method 是 twitch，沒有帳號名稱、Email、user id', () => {
                const lines = gaLines(page, 'login');
                if (!lines.length) return null;
                if (lines.length > 1 || lines[0] !== '[GA4 Mock] event login {"method":"twitch"}') throw new Error(lines.join('\n'));
                return lines[0];
            });
            await check('[Scenario: 從平台登入回來] 使用者屬性 login_state 是 signed_in；舊帳號不送 sign_up', () => {
                if (gaLines(page, 'sign_up').length) throw new Error(gaLines(page, 'sign_up').join('\n'));
                return lastLoginState(page) === 'signed_in' ? loginStateLines(page).at(-1) : null;
            });

            await act('[Scenario: 已登入的人重新整理] 開啟設定頁（整頁載入）', () => page.goto(url('/settings')));
            await expect('[Scenario: 已登入的人重新整理] 帳號區顯示登入方式清單', () => document.querySelectorAll('#account li').length >= 3);
            await act('[Scenario: 已登入的人重新整理] 再重新整理一次', () => page.goto(url('/settings')));
            await expect('[Scenario: 已登入的人重新整理] 帳號區仍是已登入', () => document.querySelectorAll('#account li').length >= 3);
            await sleep(1500);
            await check('[Scenario: 已登入的人重新整理] login 仍然只有登入那一次', () => {
                const lines = gaLines(page, 'login');
                if (lines.length !== 1) throw new Error(`login 共 ${lines.length} 次`);
                return 'login 1 次';
            });
        },
    },
    {
        id: 'account-analytics-abandoned-login',
        feature: 'analytics',
        desc: '按了登入又在平台按上一頁：之後這個分頁還原別處完成的登入，不送 login',
        async run(ctx) {
            const { page, url, lang, act, expect, check, sleep } = ctx;
            await act('[Scenario: 按了登入又放棄] 未登入，開啟登入頁', () => page.goto(url('/login')));
            await expect('[Scenario: 按了登入又放棄] 有「用 Twitch 登入」', twitchLoginButton);
            await act('[Scenario: 按了登入又放棄] 按「用 Twitch 登入」', () => page.clickEl(twitchLoginButton));
            await check('[Scenario: 按了登入又放棄] 瀏覽器被帶去登入服務（provider=twitch）', leftForProvider(page));
            await act('[Scenario: 按了登入又放棄] 在平台頁按上一頁，回到登入頁（網址沒有 code 也沒有 error）', () => page.goto(url('/login')));
            await expect('[Scenario: 按了登入又放棄] 仍是未登入的登入頁', twitchLoginButton);
            // 同一個瀏覽器的另一個分頁共用 localStorage：直接放進登入資料，等於在那邊登入完成
            await act('[Scenario: 按了登入又放棄] 在另一個分頁完成登入（登入資料進了共用的 localStorage）', () => page.eval(([k, v]) => localStorage.setItem(k, v), [FAKE_SESSION_KEY, JSON.stringify(fakeSession(lang))]));
            await act('[Scenario: 按了登入又放棄] 回到這個分頁，開啟設定頁（整頁載入）', () => page.goto(url('/settings')));
            await expect('[Scenario: 按了登入又放棄] 帳號區顯示已登入', () => document.querySelectorAll('#account li').length >= 3);
            await check('[Scenario: 按了登入又放棄] 使用者屬性 login_state 是 signed_in', () => (lastLoginState(page) === 'signed_in' ? loginStateLines(page).at(-1) : null));
            await sleep(1500);
            await check('[Scenario: 按了登入又放棄] 這個分頁沒有送 login', () => {
                const lines = [...gaLines(page, 'login'), ...gaLines(page, 'sign_up')];
                if (lines.length) throw new Error(lines.join(' | '));
                return '沒有 login';
            });
        },
    },
    {
        id: 'account-analytics-unlink-failed',
        feature: 'analytics',
        signedIn: true,
        desc: '解除登入方式被伺服器拒絕：畫面顯示失敗，不送 account_unlink',
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            await act('[Scenario: 解除綁定失敗] 以已登入的狀態開啟設定頁', () => page.goto(url('/settings')));
            await expect('[Scenario: 解除綁定失敗] 登入方式清單有 Google，而且可以解除', () => {
                const b = [...document.querySelectorAll('#account li')].find((li) => li.textContent.includes('Google'))?.querySelector('button');
                return b && !b.disabled ? b.getAttribute('aria-label') : null;
            });
            await act('[Scenario: 解除綁定失敗] 按 Google 那一列的「解除」（假後端對寫入一律回 403）', () => page.clickEl(googleLinkButton));
            await expect('[Scenario: 解除綁定失敗] 清單下方顯示失敗訊息', () => document.querySelector('#account [role=alert]')?.innerText.trim() || null);
            await sleep(1000);
            await check('[Scenario: 解除綁定失敗] 沒有送 account_unlink', () => {
                const lines = gaLines(page, 'account_unlink');
                if (lines.length) throw new Error(lines.join('\n'));
                return '沒有 account_unlink';
            });
        },
    },
    // ---------------------------------------------------------------------------
    // 第二批功能事件（openspec/changes/add-feature-analytics-events）
    // ---------------------------------------------------------------------------
    {
        id: 'feature-analytics-search',
        feature: 'analytics',
        desc: '空畫布搜尋框（YouTube）：查到結果與查不到都送 view_search_results；重搜、貼網址、Email、搜尋沒查成、離開畫布後才回來的結果都不送',
        routeState: {
            onApiRequest: (method, u) => { if (u.pathname === '/api/youtube/search-channels') searchRequests.push(u.searchParams.get('q')); },
            apiResponses: {
                // ServerDown：伺服器錯誤；SlowQuery：3 秒後才回（查無結果）；其餘照假後端的預設
                'GET /api/youtube/search-channels': (u) => {
                    const q = u.searchParams.get('q');
                    if (q === 'ServerDown') return { status: 500, body: { error: 'internal' } };
                    if (q === 'SlowQuery') return new Promise((resolve) => setTimeout(() => resolve({ body: { channels: [] } }), 3000));
                },
            },
        },
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            searchRequests.length = 0;
            const events = () => gaLines(page, 'view_search_results');
            /** 取代搜尋框裡的字（先選取全部，輸入就整段取代；等於 Ctrl+A 再打字） */
            const retype = async (text) => {
                await page.clickEl(centerSearchInput);
                await page.eval(() => {
                    const i = [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]'))?.querySelector('input[type=text]');
                    i?.select();
                });
                await page.type(text);
            };

            await act('[Scenario: 搜尋有結果] 開啟空畫布', () => page.goto(url('/canvas')));
            await expect('[Scenario: 搜尋有結果] 空畫布中央有搜尋框', centerSearchForm);
            await act('[Scenario: 搜尋有結果] 按平台切換鈕，換成 YouTube', () => page.clickEl(centerPlatformToggle));
            await expect('[Scenario: 搜尋有結果] 搜尋框的平台是 YouTube', centerPlatformIcon);
            await act('[Scenario: 搜尋有結果] 輸入 Mira，停下來等防抖（0.5 秒）', async () => {
                await page.clickEl(centerSearchInput);
                await page.type('Mira');
            });
            await expect('[Scenario: 搜尋有結果] 結果清單出現，至少一列', () => {
                const rows = [...document.querySelectorAll('[data-search-results] [data-radix-scroll-area-viewport] > div > div')];
                return rows.length ? { rows: rows.length, first: rows[0].innerText.split('\n')[0] } : null;
            });
            await check('[Scenario: 搜尋有結果] 送出一次 view_search_results：search_term 是 Mira、platform 是 youtube、result_count 等於清單筆數', async () => {
                const lines = events();
                if (!lines.length) return null;
                const rows = await page.eval(() => [...document.querySelectorAll('[data-search-results] [data-radix-scroll-area-viewport] > div > div')].length);
                const p = gaParams(lines[0]);
                if (lines.length !== 1 || p.search_term !== 'Mira' || p.platform !== 'youtube' || String(p.result_count) !== String(rows)) {
                    throw new Error(`清單 ${rows} 筆；事件：${lines.join(' | ')}`);
                }
                return lines[0];
            });

            await act('[Scenario: 搜尋沒有結果] 把搜尋字換成查不到的名字', () => retype('NoSuchVtuber'));
            await check('[Scenario: 搜尋沒有結果] 送出 view_search_results：search_term 是 NoSuchVtuber、result_count 是 0、platform 是 youtube', () => {
                const line = events().find((l) => l.includes('NoSuchVtuber'));
                if (!line) return null;
                const p = gaParams(line);
                if (String(p.result_count) !== '0' || p.platform !== 'youtube') throw new Error(line);
                return line;
            });
            await expect('[Scenario: 搜尋沒有結果] 結果清單沒有出現', () => (document.querySelector('[data-search-results]') ? null : true));

            // 同一個查詢字再按 Enter：沒有結果時，YouTube 平台按 Enter 會立刻重搜（不等防抖）
            const eventsBefore = events().length;
            const searchesBefore = searchRequests.length;
            await act('[Scenario: 同一個查詢字再按 Enter] 對同一個查詢字按 Enter', () => page.key('Enter', { code: 'Enter', keyCode: 13, text: '\r' }));
            await check('[Scenario: 同一個查詢字再按 Enter] 真的又打了一次 YouTube 搜尋（Enter 立刻重搜）', () => (searchRequests.length > searchesBefore ? { 新增的搜尋: searchRequests.slice(searchesBefore) } : null));
            await sleep(1500);
            await check('[Scenario: 同一個查詢字再按 Enter] view_search_results 沒有多送', () => {
                if (events().length !== eventsBefore) throw new Error(events().join('\n'));
                return `共 ${eventsBefore} 次`;
            });

            const eventsBeforeUrl = events().length;
            const searchesBeforeUrl = searchRequests.length;
            await act('[Scenario: 貼網址] 貼上 Twitch 網址（不送出），等超過防抖時間', async () => {
                await retype(`https://www.twitch.tv/${DEMO_CHANNEL}`);
                await sleep(1500);
            });
            await expect('[Scenario: 貼網址] 搜尋框裡是那條網址', (ch) => ([...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]'))?.querySelector('input[type=text]')?.value.includes(ch) ? true : null), { args: [DEMO_CHANNEL] });
            await check('[Scenario: 貼網址] 沒有打搜尋、也沒有新的 view_search_results', async () => {
                if (events().length !== eventsBeforeUrl) throw new Error(events().join('\n'));
                if (searchRequests.length !== searchesBeforeUrl) throw new Error('貼網址卻打了搜尋');
                return '沒有新事件';
            });

            const eventsBeforeMail = events().length;
            const searchesBeforeMail = searchRequests.length;
            await act('[Scenario: 查詢字像 Email] 輸入 someone@example.com，等超過防抖時間', async () => {
                await retype('someone@example.com');
                await sleep(1500);
            });
            await check('[Scenario: 查詢字像 Email] 搜尋有打出去（結果是空的），但沒有新的 view_search_results', async () => {
                if (searchRequests.length <= searchesBeforeMail) return null;
                if (events().length !== eventsBeforeMail) throw new Error(events().join('\n'));
                return '搜尋有打、沒有事件';
            });

            /** 輸入一個查詢字，確認搜尋有打出去，而且等夠久也沒有新的 view_search_results */
            const searchedButNotReported = async (scenario, term) => {
                const eventsBefore = events().length;
                await act(`[Scenario: ${scenario}] 輸入 ${term}，等超過防抖時間`, async () => {
                    await retype(term);
                    await sleep(1500);
                });
                await check(`[Scenario: ${scenario}] 搜尋有打出去，但沒有新的 view_search_results`, () => {
                    if (!searchRequests.includes(term)) return null;
                    if (events().length !== eventsBefore) throw new Error(events().join(' | '));
                    return '搜尋有打、沒有事件';
                });
            };
            await searchedButNotReported('Email 打到一半', 'someone@exam');
            await searchedButNotReported('搜尋沒查成', 'ServerDown');
            await expect('[Scenario: 搜尋沒查成] 畫面當成沒有結果（結果清單沒有出現）', () => (document.querySelector('[data-search-results]') ? null : true));

            const eventsBeforeLeave = events().length;
            await act('[Scenario: 結果回來時搜尋框已經不在] 輸入 SlowQuery（假後端 3 秒後才回），等搜尋打出去', async () => {
                await retype('SlowQuery');
                await sleep(1000);
            });
            await check('[Scenario: 結果回來時搜尋框已經不在] 搜尋已經打出去、還沒回來', () => (searchRequests.includes('SlowQuery') ? true : null));
            await act('[Scenario: 結果回來時搜尋框已經不在] 從動態島按「首頁」離開畫布', async () => {
                await page.eval(() => { window.__verifySamePage = true; });
                await showIsland(page, sleep, 'home');
                await page.clickEl('[data-island-fn="home"]');
            });
            await expect('[Scenario: 結果回來時搜尋框已經不在] 已經離開畫布，而且是站內換頁（頁面沒有重新載入，搜尋請求沒有被瀏覽器中斷）', () => (!/\/canvas\/?$/.test(location.pathname) && window.__verifySamePage === true ? location.pathname : null));
            await sleep(3500);
            await check('[Scenario: 結果回來時搜尋框已經不在] 結果回來後沒有新的 view_search_results', () => {
                if (events().length !== eventsBeforeLeave) throw new Error(events().join(' | '));
                return '沒有新事件';
            });
        },
    },
    {
        id: 'feature-analytics-report',
        feature: 'analytics',
        desc: '個人頁回報：伺服器拒絕時不送 report_submit；送出成功送一次，不帶使用者填的說明與聯絡方式',
        // 第一次送出回 403，之後回 { ok: true }
        routeState: () => {
            let posts = 0;
            return { apiResponses: { 'POST /api/report': () => (++posts === 1 ? { status: 403, body: { error: 'forbidden' } } : { body: { ok: true } }) } };
        },
        async run(ctx) {
            const { page, url, act, expect, check, sleep, DEMO_SLUG } = ctx;
            const NOTE = 'verify-secret-note';
            const CONTACT = 'verify-secret-contact';
            const reportButton = () => [...document.querySelectorAll('[aria-labelledby=person-help] button')].find((b) => b.querySelector('.lucide-flag'));
            const firstReason = () => document.querySelector('#report-form fieldset label');
            const submitButton = () => document.querySelector('button[type=submit][form=report-form]');

            await act('[Scenario: 回報被伺服器拒絕] 開啟個人頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('[Scenario: 回報被伺服器拒絕] 個人頁有回報按鈕（旗子圖示）', () => !!document.querySelector('[aria-labelledby=person-help] button .lucide-flag'));
            await act('[Scenario: 回報被伺服器拒絕] 按回報按鈕', () => page.clickEl(reportButton));
            await expect('[Scenario: 回報被伺服器拒絕] 回報對話框開啟，有原因可勾', () => (document.querySelectorAll('#report-form fieldset label').length > 1 ? document.querySelectorAll('#report-form fieldset label').length : null));
            await act('[Scenario: 回報被伺服器拒絕] 勾第一個原因（不需要補說明的那種）', () => page.clickEl(firstReason));
            await expect('[Scenario: 回報被伺服器拒絕] 該原因已勾選', () => document.querySelector('#report-form fieldset label [role=checkbox]')?.getAttribute('aria-checked') === 'true');
            await act('[Scenario: 回報被伺服器拒絕] 在說明欄填一段字', async () => {
                await page.clickEl('#report-desc');
                await page.type(NOTE);
            });
            await act('[Scenario: 回報被伺服器拒絕] 在聯絡方式欄填一段字', async () => {
                await page.clickEl('#report-contact');
                await page.type(CONTACT);
            });
            await expect('[Scenario: 回報被伺服器拒絕] 送出鈕可按', () => { const b = document.querySelector('button[type=submit][form=report-form]'); return b && !b.disabled ? true : null; });
            await act('[Scenario: 回報被伺服器拒絕] 按送出（假後端第一次回 403）', () => page.clickEl(submitButton));
            await expect('[Scenario: 回報被伺服器拒絕] 表單顯示錯誤，對話框仍開著', () => document.querySelector('#report-form [role=alert]')?.innerText.trim() || null);
            await sleep(1000);
            await check('[Scenario: 回報被伺服器拒絕] 沒有送 report_submit', () => {
                const lines = gaLines(page, 'report_submit');
                if (lines.length) throw new Error(lines.join('\n'));
                return '沒有 report_submit';
            });

            await act('[Scenario: 回報送出成功] 同一份表單再按送出（假後端這次回 ok）', () => page.clickEl(submitButton));
            await expect('[Scenario: 回報送出成功] 出現成功提示', toastObserved, { args: ['success'] });
            await expect('[Scenario: 回報送出成功] 對話框關閉', () => (document.querySelector('[role=dialog]') ? null : true));
            await check('[Scenario: 回報送出成功] report_submit 剛好一行，kind 是 vtuber_info', () => {
                const lines = gaLines(page, 'report_submit');
                if (!lines.length) return null;
                if (lines.length > 1 || gaParams(lines[0]).kind !== 'vtuber_info') throw new Error(lines.join('\n'));
                return lines[0];
            });
            await sleep(1000);
            await check('[Scenario: 回報送出成功] 事件那一行沒有使用者填的說明與聯絡方式；之後也沒有多送', () => {
                const lines = gaLines(page, 'report_submit');
                if (lines.length !== 1) throw new Error(`共 ${lines.length} 行`);
                const leaked = [NOTE, CONTACT].filter((s) => lines[0].includes(s));
                if (leaked.length) throw new Error(`事件帶了使用者填的內容：${leaked.join(', ')}`);
                return lines[0];
            });
        },
    },
    {
        id: 'feature-analytics-contribute',
        feature: 'analytics',
        desc: '投稿：提供週表成功送 contribute_submit（schedule），推薦 VTuber 成功送 contribute_submit（vtuber）；事件不帶填的內容',
        routeState: () => ({
            apiResponses: {
                'POST /api/schedule/entries': { body: { ok: true, id: 'demo' } },
                'POST /api/vtuber/contribute': { body: { ok: true, id: 'demo' } },
                // 查得到、不在週表、沒有人在審的頻道
                'GET /api/vtuber/channel-lookup': { body: { channel: { channelId: 'UCverifyDemoChannel0000000', title: 'Verify Demo', avatarUrl: null, handle: '@verifydemo' }, exists: null, pending: false } },
            },
        }),
        async run(ctx) {
            const { page, url, act, expect, check, sleep, DEMO_SLUG } = ctx;
            const TITLE = 'verify-secret-title';
            const NOTE = 'verify-secret-note';
            const scheduleButton = () => [...document.querySelectorAll('main button')].find((b) => b.querySelector('.lucide-calendar-plus'));
            const submitSchedule = () => document.querySelector('button[type=submit][form=schedule-entries-form]');
            const digit = (d) => page.key(d, { code: `Digit${d}`, keyCode: 48 + Number(d), text: d });

            await act('[Scenario: 投稿週表成功] 開啟個人頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('[Scenario: 投稿週表成功] 個人頁有「提供週表」按鈕（日曆加號圖示）', () => !![...document.querySelectorAll('main button')].find((b) => b.querySelector('.lucide-calendar-plus')));
            await act('[Scenario: 投稿週表成功] 按「提供週表」', () => page.clickEl(scheduleButton));
            await expect('[Scenario: 投稿週表成功] 週表對話框開啟，第一列有時間欄', () => !!document.querySelector('#schedule-entries-form #sched-time-0'));
            await act('[Scenario: 投稿週表成功] 在時間欄用鍵盤輸入 10:30', async () => {
                // 時間欄的欄位順序與有沒有上午／下午跟瀏覽器語言（作業系統），不跟網站語言：照瀏覽器語言的格式依序輸入（時 10、分 30、上午／下午用上鍵選）
                const parts = await page.eval(() => new Intl.DateTimeFormat(navigator.language, { hour: 'numeric', minute: '2-digit' }).formatToParts(new Date(2000, 0, 1, 10, 30)).filter((p) => ['hour', 'minute', 'dayPeriod'].includes(p.type)).map((p) => p.type));
                await page.eval(() => document.getElementById('sched-time-0').focus());
                for (const [i, part] of parts.entries()) {
                    if (part === 'dayPeriod') {
                        // 分鐘輸入完是否自動跳到下一格不確定：先按右鍵（已在最後一格時不動）
                        if (i > 0) await page.key('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
                        await page.key('ArrowUp', { code: 'ArrowUp', keyCode: 38 });
                        if (i < parts.length - 1) await page.key('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
                    } else {
                        for (const d of part === 'hour' ? ['1', '0'] : ['3', '0']) await digit(d);
                    }
                }
            });
            await expect('[Scenario: 投稿週表成功] 時間欄有值，分鐘是 30', () => {
                const i = document.getElementById('sched-time-0');
                if (/^\d\d:30$/.test(i.value)) return i.value;
                throw new Error('value=' + JSON.stringify(i.value) + ' lang=' + document.documentElement.lang);
            });
            await act('[Scenario: 投稿週表成功] 在標題欄填一段字', async () => {
                await page.clickEl('#sched-title-0');
                await page.type(TITLE);
            });
            await act('[Scenario: 投稿週表成功] 在備註欄填一段字', async () => {
                await page.clickEl('#sched-note');
                await page.type(NOTE);
            });
            await expect('[Scenario: 投稿週表成功] 送出鈕可按', () => { const b = document.querySelector('button[type=submit][form=schedule-entries-form]'); return b && !b.disabled ? true : null; });
            await act('[Scenario: 投稿週表成功] 按送出（假後端回 ok）', () => page.clickEl(submitSchedule));
            await expect('[Scenario: 投稿週表成功] 對話框換成成功畫面', () => document.querySelector('[role=dialog] [role=status]')?.innerText.trim() || null);
            await act('[Scenario: 投稿週表成功] 按「完成」', () => page.clickEl('[role=dialog] [role=status] button'));
            await expect('[Scenario: 投稿週表成功] 對話框關閉', () => (document.querySelector('[role=dialog]') ? null : true));
            await check('[Scenario: 投稿週表成功] contribute_submit 剛好一行，kind 是 schedule，沒有使用者填的內容', () => {
                const lines = gaLines(page, 'contribute_submit');
                if (!lines.length) return null;
                if (lines.length > 1 || gaParams(lines[0]).kind !== 'schedule') throw new Error(lines.join('\n'));
                const leaked = [TITLE, NOTE, 'demo'].filter((x) => lines[0].includes(x));
                if (leaked.length) throw new Error(`事件帶了：${leaked.join(', ')}`);
                return lines[0];
            });

            // 推薦 VTuber：/schedule/submit
            const before = gaLines(page, 'contribute_submit').length;
            await act('[Scenario: 推薦 VTuber 成功] 開啟推薦 VTuber 表單（/schedule/submit）', () => page.goto(url('/schedule/submit')));
            await expect('[Scenario: 推薦 VTuber 成功] 表單有 YouTube 網址欄', () => !!document.getElementById('cf-youtube'));
            await act('[Scenario: 推薦 VTuber 成功] 貼上頻道網址', async () => {
                await page.clickEl('#cf-youtube');
                await page.type('https://www.youtube.com/@verifydemo');
            });
            await expect('[Scenario: 推薦 VTuber 成功] 查到頻道，名稱自動帶入', () => (document.getElementById('cf-name')?.value ? document.getElementById('cf-name').value : null));
            await expect('[Scenario: 推薦 VTuber 成功] 送出鈕可按', () => { const b = document.querySelector('form button[type=submit]'); return b && !b.disabled ? true : null; });
            await act('[Scenario: 推薦 VTuber 成功] 按送出（假後端回 ok）', async () => {
                // 送出鈕在表單最下面：先捲到看得到（等於使用者往下捲）
                await page.eval(() => document.querySelector('form button[type=submit]').scrollIntoView({ block: 'center' }));
                await page.clickEl('form button[type=submit]');
            });
            await expect('[Scenario: 推薦 VTuber 成功] 畫面變成「已收到」', () => (document.querySelector('[role=status] h2') ? document.querySelector('[role=status] h2').innerText.trim() : null));
            await check('[Scenario: 推薦 VTuber 成功] 多一行 contribute_submit，kind 是 vtuber，沒有頻道名稱或網址', () => {
                const lines = gaLines(page, 'contribute_submit');
                if (lines.length <= before) return null;
                if (lines.length !== before + 1) throw new Error(lines.join('\n'));
                const last = lines.at(-1);
                if (gaParams(last).kind !== 'vtuber') throw new Error(last);
                const leaked = ['Verify Demo', 'verifydemo', 'youtube'].filter((x) => last.includes(x));
                if (leaked.length) throw new Error(`事件帶了：${leaked.join(', ')}`);
                return last;
            });
            await sleep(1000);
            await check('[Scenario: 推薦 VTuber 成功] 之後也沒有多送', () => {
                if (gaLines(page, 'contribute_submit').length !== before + 1) throw new Error(gaLines(page, 'contribute_submit').join('\n'));
                return `共 ${before + 1} 次`;
            });
        },
    },
    {
        id: 'feature-analytics-announcement',
        feature: 'analytics',
        desc: '公告：投票與問卷送出成功各送一次 announcement_respond（不帶選項與回答）；伺服器回「已回應過」時不送',
        routeState: () => ({
            apiResponses: {
                'GET /api/announcements/active': {
                    body: {
                        success: true,
                        announcements: [
                            { id: 'verify-poll-id', type: 'poll', title: 'Verify poll title', body: null, payload: { options: [{ id: 'opt-alpha-id', label: 'Alpha choice' }, { id: 'opt-beta-id', label: 'Beta choice' }] }, target_segment: 'all', priority: 20, starts_at: '2026-01-01T00:00:00Z', ends_at: null },
                            {
                                id: 'verify-survey-id',
                                type: 'survey',
                                title: 'Verify survey title',
                                body: null,
                                payload: { questions: [{ id: 'q-single-id', label: 'Single question', type: 'single', options: [{ id: 'opt-gamma-id', label: 'Gamma choice' }, { id: 'opt-delta-id', label: 'Delta choice' }] }, { id: 'q-text-id', label: 'Text question', type: 'text' }] },
                                target_segment: 'all',
                                priority: 10,
                                starts_at: '2026-01-01T00:00:00Z',
                                ends_at: null,
                            },
                        ],
                    },
                },
                // 回應：announcementReply.mode 決定這一次伺服器說什麼
                'POST /api/announcements/respond': () => (announcementReply.mode === 'already' ? { body: { ok: false, reason: 'already_responded' } } : { body: { ok: true } }),
            },
        }),
        async run(ctx) {
            const { page, url, act, expect, check, sleep, fresh } = ctx;
            const ANSWER = 'verify-secret-answer';
            announcementReply.mode = 'ok';
            // 對話框最後一顆按鈕：沒回應前是「送出」，回應後是「關閉」
            const dialogLastButton = () => [...(document.querySelector('[role=dialog]')?.querySelectorAll('button') ?? [])].at(-1);
            const firstRadio = () => document.querySelector('[role=dialog] [role=radio]');
            const leaks = (line, words) => words.filter((w) => line.includes(w));
            const respondLines = () => gaLines(page, 'announcement_respond');

            await act('[Scenario: 投票成功] 開啟頁面，等進站偵測（約 1.5 秒）彈出投票視窗', () => page.goto(url('/faq')));
            await expect('[Scenario: 投票成功] 投票視窗出現，有兩個選項', () => (document.querySelectorAll('[role=dialog] [role=radio]').length === 2 ? 2 : null));
            await act('[Scenario: 投票成功] 選第一個選項', () => page.clickEl(firstRadio));
            await expect('[Scenario: 投票成功] 選項已選取，送出鈕可按', () => { const b = [...document.querySelector('[role=dialog]').querySelectorAll('button')].at(-1); return document.querySelector('[role=dialog] [role=radio]').getAttribute('aria-checked') === 'true' && !b.disabled ? true : null; });
            await act('[Scenario: 投票成功] 按送出（假後端回 ok）', () => page.clickEl(dialogLastButton));
            await expect('[Scenario: 投票成功] 視窗變成結果畫面（有進度條）', () => (document.querySelectorAll('[role=dialog] [role=progressbar]').length === 2 ? 2 : null));
            await check('[Scenario: 投票成功] announcement_respond 剛好一行，kind 是 poll，沒有選項與公告 id', () => {
                const lines = respondLines();
                if (!lines.length) return null;
                if (lines.length > 1 || gaParams(lines[0]).kind !== 'poll') throw new Error(lines.join('\n'));
                const leaked = leaks(lines[0], ['opt-alpha-id', 'Alpha', 'verify-poll-id']);
                if (leaked.length) throw new Error(`事件帶了：${leaked.join(', ')}`);
                return lines[0];
            });

            await act('[Scenario: 問卷送出成功] 關閉投票結果視窗', () => page.clickEl(dialogLastButton));
            await expect('[Scenario: 問卷送出成功] 視窗關了，右下角有問卷的小按鈕', () => (!document.querySelector('[role=dialog]') && document.querySelector('button[aria-label="Verify survey title"]') ? true : null));
            await act('[Scenario: 問卷送出成功] 按問卷的小按鈕', () => page.clickEl('button[aria-label="Verify survey title"]'));
            await expect('[Scenario: 問卷送出成功] 問卷視窗開啟，有單選題與文字題', () => (document.querySelector('[role=dialog] [role=radio]') && document.querySelector('[role=dialog] textarea') ? true : null));
            await act('[Scenario: 問卷送出成功] 單選題選第一個選項', () => page.clickEl(firstRadio));
            await act('[Scenario: 問卷送出成功] 文字題填一段話', async () => {
                await page.clickEl('[role=dialog] textarea');
                await page.type(ANSWER);
            });
            await expect('[Scenario: 問卷送出成功] 送出鈕可按', () => { const b = [...document.querySelector('[role=dialog]').querySelectorAll('button')].at(-1); return !b.disabled ? true : null; });
            await act('[Scenario: 問卷送出成功] 按送出（假後端回 ok）', () => page.clickEl(dialogLastButton));
            await expect('[Scenario: 問卷送出成功] 視窗變成「謝謝填寫」（題目都不見了）', () => (document.querySelector('[role=dialog]') && !document.querySelector('[role=dialog] textarea') && !document.querySelector('[role=dialog] [role=radio]') ? true : null));
            await check('[Scenario: 問卷送出成功] 多一行 announcement_respond，kind 是 survey，沒有回答與選項', () => {
                const lines = respondLines();
                if (lines.length < 2) return null;
                if (lines.length !== 2 || gaParams(lines[1]).kind !== 'survey') throw new Error(lines.join('\n'));
                const leaked = leaks(lines[1], [ANSWER, 'opt-gamma-id', 'Gamma', 'q-single-id', 'verify-survey-id']);
                if (leaked.length) throw new Error(`事件帶了：${leaked.join(', ')}`);
                return lines[1];
            });

            // 已經投過：另一個全新的瀏覽器狀態（沒有「投過」的記號），伺服器說這個裝置回應過了
            await act('[Scenario: 已經投過] 假後端改成回「這個裝置已經回應過」', async () => { announcementReply.mode = 'already'; });
            const other = await fresh();
            await other.act('[Scenario: 已經投過] 在全新分頁開啟頁面，彈出投票視窗', () => other.page.goto(url('/faq')));
            await other.expect('[Scenario: 已經投過] 投票視窗出現', () => (document.querySelectorAll('[role=dialog] [role=radio]').length === 2 ? 2 : null));
            await other.act('[Scenario: 已經投過] 選第一個選項', () => other.page.clickEl(firstRadio));
            await other.act('[Scenario: 已經投過] 按送出', () => other.page.clickEl(dialogLastButton));
            await other.expect('[Scenario: 已經投過] 畫面照樣當成已投：視窗變成結果畫面', () => (document.querySelectorAll('[role=dialog] [role=progressbar]').length === 2 ? 2 : null));
            await sleep(1500);
            await check('[Scenario: 已經投過] 這個分頁沒有送 announcement_respond', () => {
                const lines = gaLines(other.page, 'announcement_respond');
                if (lines.length) throw new Error(lines.join('\n'));
                return '沒有 announcement_respond';
            });
        },
    },
    {
        id: 'feature-analytics-song-submit',
        feature: 'analytics',
        desc: '歌回投稿：修正既有歌回送 song_submit（revision，3 個片段）；回應前按取消不送；新歌回送 song_submit（new）',
        routeState: () => ({
            apiResponses: {
                // 既有歌回：3 個片段；其他影片回 404（＝新歌回）
                'GET /api/songs/timeline': (u) => (u.searchParams.get('v') === SONG_REVISION_VIDEO
                    ? { body: { ok: true, data: { videoId: SONG_REVISION_VIDEO, title: 'Verify song stream', vtuber: { id: '00000000-0000-4000-8000-00000000d3e0', name: 'Mira Demo', img: null }, streamedAt: null, durationSeconds: 3600, rev: 'rev-1', locked: false, clipSource: null, segments: [{ code: 'aaaaaaa1', start: 10, end: 200, title: 'Song One', artist: 'Artist One', note: null, performers: [] }, { code: 'aaaaaaa2', start: 300, end: 500, title: 'Song Two', artist: null, note: null, performers: [] }, { code: 'aaaaaaa3', start: 600, end: 800, title: 'Song Three', artist: null, note: null, performers: [] }] } } }
                    : { status: 404, body: { error: 'not_found' } }),
                // 回應：songReply 決定回哪一種、慢多久（慢＝讓 journey 有時間在回應前按取消）
                'POST /api/songs/submissions': () => {
                    const { kind, delayMs } = songReply;
                    const res = { status: 201, body: { ok: true, id: 'demo', kind } };
                    return delayMs ? new Promise((resolve) => setTimeout(() => resolve(res), delayMs)) : res;
                },
            },
        }),
        async run(ctx) {
            const { page, url, act, expect, check, sleep } = ctx;
            songReply.kind = 'revision';
            songReply.delayMs = 0;
            const segmentRows = 'section[aria-labelledby=songs-submit-segments-h] tbody tr';
            // 送出區只有「送出」與（送出中才有的）「取消」兩顆按鈕
            const extraButtons = () => [...document.querySelectorAll('section[aria-labelledby=songs-submit-extra-h] button')];
            const sendButton = () => document.querySelector('section[aria-labelledby=songs-submit-extra-h] button');
            const cancelButton = () => document.querySelectorAll('section[aria-labelledby=songs-submit-extra-h] button')[1];
            const songLines = () => gaLines(page, 'song_submit');

            await act('[Scenario: 修正既有歌回] 開啟歌回投稿頁', () => page.goto(url('/songs/submit')));
            await expect('[Scenario: 修正既有歌回] 有影片網址欄', () => !!document.getElementById('songs-submit-url'));
            await act('[Scenario: 修正既有歌回] 貼上已有時間軸的影片網址', async () => {
                await page.clickEl('#songs-submit-url');
                await page.type(`https://www.youtube.com/watch?v=${SONG_REVISION_VIDEO}`);
            });
            await expect('[Scenario: 修正既有歌回] 切到修正模式，預填 3 個片段', (sel) => (document.querySelectorAll(sel).length === 3 ? 3 : null), { args: [segmentRows] });
            await expect('[Scenario: 修正既有歌回] 送出鈕可按', () => { const b = document.querySelector('section[aria-labelledby=songs-submit-extra-h] button'); return b && !b.disabled ? true : null; });

            // 送出後在伺服器回應前按取消
            await act('[Scenario: 歌回投稿中途取消] 假後端改成 3 秒後才回應', async () => { songReply.delayMs = 3000; });
            await act('[Scenario: 歌回投稿中途取消] 按送出', () => scrollThenClick(page, sendButton));
            await expect('[Scenario: 歌回投稿中途取消] 送出中：出現「取消」鈕，送出鈕停用', () => { const b = [...document.querySelectorAll('section[aria-labelledby=songs-submit-extra-h] button')]; return b.length === 2 && b[0].disabled ? true : null; });
            await act('[Scenario: 歌回投稿中途取消] 在回應前按「取消」', () => scrollThenClick(page, cancelButton));
            await expect('[Scenario: 歌回投稿中途取消] 回到可送出的狀態：沒有成功畫面、沒有錯誤訊息', () => { const b = [...document.querySelectorAll('section[aria-labelledby=songs-submit-extra-h] button')]; return b.length === 1 && !b[0].disabled && !document.querySelector('[role=status]') && !document.querySelector('section[aria-labelledby=songs-submit-extra-h] [role=alert]') ? true : null; });
            await sleep(3500);
            await check('[Scenario: 歌回投稿中途取消] 等過了伺服器本來會回應的時間，仍沒有 song_submit，也沒有成功畫面', () => {
                if (songLines().length) throw new Error(songLines().join('\n'));
                return '沒有 song_submit';
            });
            await expect('[Scenario: 歌回投稿中途取消] 頁面仍是表單（沒有成功畫面）', () => (!document.querySelector('[role=status]') && document.getElementById('songs-submit-url') ? true : null));

            // 修正送出成功
            await act('[Scenario: 修正既有歌回] 假後端改回馬上回應', async () => { songReply.delayMs = 0; });
            await act('[Scenario: 修正既有歌回] 再按送出', () => scrollThenClick(page, sendButton));
            await expect('[Scenario: 修正既有歌回] 出現成功畫面', () => (document.querySelector('[role=status]') ? document.querySelector('[role=status]').innerText.split('\n')[0] : null));
            await check('[Scenario: 修正既有歌回] song_submit 剛好一行：kind 是 revision、song_count 是 3，沒有歌名與影片 id', () => {
                const lines = songLines();
                if (!lines.length) return null;
                const p = gaParams(lines[0]);
                if (lines.length > 1 || p.kind !== 'revision' || String(p.song_count) !== '3') throw new Error(lines.join('\n'));
                const leaked = ['Song One', 'Artist One', SONG_REVISION_VIDEO, 'Verify song stream'].filter((w) => lines[0].includes(w));
                if (leaked.length) throw new Error(`事件帶了：${leaked.join(', ')}`);
                return lines[0];
            });

            // 新歌回（時間軸 404）：投一首
            await act('[Scenario: 修正既有歌回] 按「再投一支」回到空表單', () => page.clickEl('[role=status] button'));
            await expect('[Scenario: 修正既有歌回] 表單回來了，網址欄是空的', () => (document.getElementById('songs-submit-url') && document.getElementById('songs-submit-url').value === '' ? true : null));
            await act('[補充: 新歌回] 假後端改成回「新歌回」', async () => { songReply.kind = 'new'; });
            await act('[補充: 新歌回] 貼上沒有時間軸的影片網址', async () => {
                await page.clickEl('#songs-submit-url');
                await page.type(`https://www.youtube.com/watch?v=${SONG_NEW_VIDEO}`);
            });
            await act('[補充: 新歌回] 填影片標題', async () => {
                await page.clickEl('#songs-submit-title');
                await page.type('Verify new stream');
            });
            await act('[補充: 新歌回] 貼上 VTuber 的 uuid 選定 VTuber', async () => {
                await page.clickEl('#songs-submit-vtuber');
                await page.type('00000000-0000-4000-8000-00000000d3e0');
            });
            await act('[補充: 新歌回] 按「新增一列」', () => scrollThenClick(page, () => document.querySelector('section[aria-labelledby=songs-submit-segments-h] button .lucide-plus')?.closest('button')));
            await act('[補充: 新歌回] 填開始 0:10、結束 3:20、歌名', async () => {
                for (const [k, text] of [[0, '0:10'], [1, '3:20'], [2, 'Brand new song']]) {
                    await scrollThenClick(page, ['section[aria-labelledby=songs-submit-segments-h] tbody tr:last-child td input', k]);
                    await page.type(text);
                }
            });
            await expect('[補充: 新歌回] 送出鈕可按', () => { const b = document.querySelector('section[aria-labelledby=songs-submit-extra-h] button'); return b && !b.disabled ? true : null; });
            await act('[補充: 新歌回] 按送出', () => scrollThenClick(page, sendButton));
            await expect('[補充: 新歌回] 出現成功畫面', () => (document.querySelector('[role=status]') ? true : null));
            await check('[補充: 新歌回] 多一行 song_submit：kind 是 new、song_count 是 1', () => {
                const lines = songLines();
                if (lines.length < 2) return null;
                const p = gaParams(lines[1]);
                if (lines.length !== 2 || p.kind !== 'new' || String(p.song_count) !== '1') throw new Error(lines.join('\n'));
                return lines[1];
            });
        },
    },
    {
        id: 'account-kicked-reload-expired',
        feature: 'account',
        authSession: 'kicked',
        storage: expiredSessionStorage,
        desc: '被踢之後才開頁、權杖已過期：帳號區是未登入卡片並顯示被踢提示，logout 一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 被踢之後才開頁，權杖已經過期]';
            await act(`${S} 瀏覽器裡存著過期的登入、後端已踢掉這個登入（續期回 refresh_token_not_found），開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是未登入卡片，並顯示被踢提示（role=status）`, signedOutWithHint);
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 kicked`, [['A', page]], 'kicked');
        },
    },
    {
        id: 'account-kicked-reload',
        feature: 'account',
        signedIn: true,
        authSession: 'kicked',
        desc: '被踢之後重新整理、權杖還沒過期：帳號區是未登入卡片並顯示被踢提示，logout 一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 被踢之後重新整理，權杖還沒過期]';
            await act(`${S} 瀏覽器裡存著還沒過期的登入、後端已踢掉這個登入（取使用者回 session_not_found），開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是未登入卡片，並顯示被踢提示（role=status）`, signedOutWithHint);
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 kicked`, [['A', page]], 'kicked');
        },
    },
    {
        id: 'account-kicked-return',
        feature: 'account',
        signedIn: true,
        desc: '分頁放到權杖過期、期間被踢，切回分頁：帳號區是未登入卡片並顯示被踢提示，logout 一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 分頁放到權杖過期才切回來]';
            await act(`${S} 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是已登入`, signedInAccount);
            await act(`${S} 這個登入在別的裝置被踢掉（後端之後的續期與取使用者都回「登入不存在」）`, () => { ctx.server.authSession = 'kicked'; });
            await act(`${S} 分頁放著，時鐘撥到權杖過期之後（改 Date.now 往後 31 天）`, () => advanceClock(page, PAST_TOKEN_EXPIRY_MIN));
            await act(`${S} 切回分頁（headless 不能真的切分頁：對 document 送合成的 visibilitychange 事件）`, () => fireVisibilityChange(page));
            await expect(`${S} 帳號區變成未登入卡片，並顯示被踢提示（role=status）`, signedOutWithHint);
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 kicked`, [['A', page]], 'kicked');
        },
    },
    {
        id: 'account-kicked-foreground',
        feature: 'account',
        signedIn: true,
        timeout: 180_000,
        desc: '分頁一直開在前景、權杖過期後自動續期被拒：帳號區變成未登入卡片並顯示被踢提示，logout 一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 分頁一直開著等到續期被拒]';
            await act(`${S} 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是已登入`, signedInAccount);
            // 頁面啟動時有些請求會呼叫 getSession（公告在載入後 1.5 秒抓）：等它們跑完，之後觸發續期的才會是 SDK 自己的計時器
            await ctx.sleep(4000);
            await act(`${S} 記下之後送出續期請求的是誰（呼叫堆疊），以及有沒有 visibilitychange`, () => page.eval(() => {
                window.__verifyRefreshCallers = [];
                window.__verifyVisibilityChanges = 0;
                Error.stackTraceLimit = 80; // 預設只留 10 層，從 SDK 計時器到 fetch 比這深
                document.addEventListener('visibilitychange', () => { window.__verifyVisibilityChanges++; });
                const realFetch = window.fetch;
                window.fetch = function (input, ...rest) {
                    const target = typeof input === 'string' ? input : input.url;
                    if (target.includes('/auth/v1/token') && target.includes('grant_type=refresh_token')) window.__verifyRefreshCallers.push(new Error().stack);
                    return realFetch.call(this, input, ...rest);
                };
            }));
            await act(`${S} 這個登入在別的裝置被踢掉（後端之後的續期與取使用者都回「登入不存在」）`, () => { ctx.server.authSession = 'kicked'; });
            await act(`${S} 時鐘撥到權杖過期之後（改 Date.now 往後 31 天），之後不做任何事，等 SDK 每 30 秒一次的自動續期檢查（不送 visibilitychange）`, () => advanceClock(page, PAST_TOKEN_EXPIRY_MIN));
            await expect(`${S} 帳號區變成未登入卡片，並顯示被踢提示（role=status）`, signedOutWithHint, { timeout: 90_000 });
            await expect(`${S} 觸發續期的是 SDK 的自動續期檢查（_autoRefreshTokenTick），不是切分頁，也不是頁面自己的請求`, () => {
                const callers = window.__verifyRefreshCallers;
                return callers.length && callers[0].includes('_autoRefreshTokenTick') && window.__verifyVisibilityChanges === 0 ? { refreshRequests: callers.length, visibilityChanges: window.__verifyVisibilityChanges } : null;
            }, { timeout: 3_000 });
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 kicked`, [['A', page]], 'kicked');
        },
    },
    {
        id: 'account-session-expired',
        feature: 'account',
        authSession: 'expired',
        storage: expiredSessionStorage,
        desc: '登入過期（不是被踢）：帳號區是未登入卡片、沒有被踢提示，logout 一次、reason expired',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 登入過期而不是被踢]';
            await act(`${S} 瀏覽器裡存著過期的登入、後端拒絕續期的原因是 session_expired，開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是未登入卡片，沒有被踢提示`, signedOutNoHint);
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 expired`, [['A', page]], 'expired');
            await ctx.check(`${S} 等了一陣子之後仍然沒有被踢提示`, () => page.eval(signedOutNoHint), { timeout: 3000 });
        },
    },
    {
        id: 'account-session-rejected-reload',
        feature: 'account',
        signedIn: true,
        authSession: 'expired',
        desc: '權杖還沒過期、伺服器不認這個登入但沒說它不存在（取使用者回 401 bad_jwt）：未登入卡片、沒有被踢提示，logout 一次、reason expired',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 權杖還沒過期，伺服器不認這個登入但沒說它不存在]';
            await act(`${S} 瀏覽器裡存著還沒過期的登入、後端取使用者回 401 bad_jwt，開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 帳號區是未登入卡片，沒有被踢提示`, signedOutNoHint);
            await expectLogoutOnce(ctx, `${S} 送出一次 logout，reason 是 expired`, [['A', page]], 'expired');
            await expect(`${S} 過了一陣子仍然沒有被踢提示`, signedOutNoHint);
        },
    },
    {
        id: 'account-other-tab-signout',
        feature: 'account',
        signedIn: true,
        desc: '同一個瀏覽器兩個已登入的分頁，在 A 按登出：B 跟著變成未登入卡片、沒有被踢提示，logout 合計一次（A、reason user）',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 另一個分頁按登出]';
            await act(`${S} 分頁 A 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 分頁 A 的帳號區是已登入`, signedInAccount);
            const b = await ctx.sibling();
            await b.act(`${S} 同一個瀏覽器開第二個分頁 B，開啟設定頁（B 變成前景，A 變 hidden）`, () => b.page.goto(b.url('/settings')));
            await b.expect(`${S} 分頁 B 的帳號區是已登入`, signedInAccount);
            await switchToTab(ctx, `${S} 切回分頁 A`);
            await expect(`${S} 分頁 A 是前景分頁（visibilityState 是 visible）`, tabIsVisible);
            await act(`${S} 在分頁 A 按帳號區的「登出」`, () => page.clickEl(signOutButton));
            await expect(`${S} 分頁 A 的帳號區變回未登入卡片`, signedOutNoHint);
            await b.expect(`${S} 分頁 B 的帳號區也變成未登入卡片，沒有被踢提示`, signedOutNoHint);
            await expectLogoutOnce(ctx, `${S} 兩個分頁合起來只送一次 logout：在 A、reason 是 user，B 沒有`, [['A', page], ['B', b.page]], 'user', 'A');
            // 先切到 B 再看：在背景分頁執行檢查偶爾會卡住好幾秒（連跑 30 次遇到一次，畫面其實是對的）
            await switchToTab(b, `${S} 過了一陣子切到分頁 B`);
            await b.expect(`${S} 分頁 B 仍然是未登入卡片，沒有被踢提示`, signedOutNoHint);
        },
    },
    {
        id: 'account-other-tab-signout-switch',
        feature: 'account',
        signedIn: true,
        desc: '在 A 按登出後馬上切到 B（B 距上次向伺服器確認已超過一分鐘）：B 是未登入卡片、沒有被踢提示，logout 合計一次、reason user',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 另一個分頁按登出]';
            await act(`${S} 分頁 A 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 分頁 A 的帳號區是已登入`, signedInAccount);
            const b = await ctx.sibling();
            await b.act(`${S} 同一個瀏覽器開第二個分頁 B，開啟設定頁`, () => b.page.goto(b.url('/settings')));
            await b.expect(`${S} 分頁 B 的帳號區是已登入`, signedInAccount);
            // 切回分頁時每分鐘最多向伺服器確認一次：撥過這個間隔，等一下切到 B 才會真的去查
            await b.act(`${S} 分頁 B 已經開了兩分鐘（時鐘撥 2 分鐘，權杖沒過期）`, () => advanceClock(b.page, 2));
            await switchToTab(ctx, `${S} 切回分頁 A`);
            await expect(`${S} 分頁 A 是前景分頁（visibilityState 是 visible）`, tabIsVisible);
            // 120 毫秒：A 寫完紀錄後還握著鎖、B 還沒處理完廣播的那段時間。這時切到 B，B 會自己發現登入資料不見了
            await b.act(`${S} 在分頁 A 按「登出」，120 毫秒後切到分頁 B（真的切分頁）`, async () => {
                await page.clickEl(signOutButton);
                await ctx.sleep(120);
                await b.page.send('Page.bringToFront');
            });
            await b.expect(`${S} 分頁 B 的帳號區變成未登入卡片，沒有被踢提示`, signedOutNoHint);
            await expectLogoutOnce(ctx, `${S} 兩個分頁合起來只送一次 logout：在 A、reason 是 user`, [['A', page], ['B', b.page]], 'user', 'A');
            await b.expect(`${S} 分頁 B 仍然沒有被踢提示`, signedOutNoHint);
        },
    },
    {
        id: 'account-kicked-two-tabs',
        feature: 'account',
        signedIn: true,
        desc: '同一個瀏覽器兩個已登入的分頁，登入被踢、只有 A 發現：兩個分頁都顯示被踢提示，logout 合計一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 另一個分頁也顯示提示／兩個分頁同時被踢]';
            await act(`${S} 分頁 A 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 分頁 A 的帳號區是已登入`, signedInAccount);
            const b = await ctx.sibling();
            await b.act(`${S} 同一個瀏覽器開第二個分頁 B，開啟設定頁（B 變成前景，A 變 hidden）`, () => b.page.goto(b.url('/settings')));
            await b.expect(`${S} 分頁 B 的帳號區是已登入`, signedInAccount);
            // 先切回 A 再讓後端踢人：切分頁時的 visibilitychange 不能搶在「權杖過期」之前就發現被踢
            await switchToTab(ctx, `${S} 切回分頁 A`);
            await expect(`${S} 分頁 A 是前景分頁（visibilityState 是 visible）`, tabIsVisible);
            await act(`${S} 這個登入在別的裝置被踢掉（後端之後的續期與取使用者都回「登入不存在」）`, () => { ctx.server.authSession = 'kicked'; });
            await act(`${S} 只在分頁 A：時鐘撥到權杖過期之後（改 Date.now 往後 31 天）`, () => advanceClock(page, PAST_TOKEN_EXPIRY_MIN));
            await act(`${S} 只在分頁 A：切回分頁（對 document 送合成的 visibilitychange 事件）`, () => fireVisibilityChange(page));
            await expect(`${S} 分頁 A 的帳號區變成未登入卡片，並顯示被踢提示`, signedOutWithHint);
            await b.expect(`${S} 分頁 B（沒做任何事）的帳號區也變成未登入卡片，並顯示被踢提示`, signedOutWithHint);
            await expectLogoutOnce(ctx, `${S} 兩個分頁合起來只送一次 logout，reason 是 kicked`, [['A', page], ['B', b.page]], 'kicked');
        },
    },
    {
        id: 'account-kicked-two-windows',
        feature: 'account',
        signedIn: true,
        desc: '同一個瀏覽器兩個視窗都看得到，登入被踢、只有 A 發現：B 也顯示被踢提示，logout 合計一次、reason kicked',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[Scenario: 另一個分頁也顯示提示／兩個分頁同時被踢]';
            await act(`${S} 視窗 A 以已登入的狀態開啟設定頁`, () => page.goto(url('/settings')));
            await expect(`${S} 視窗 A 的帳號區是已登入`, signedInAccount);
            // 另一個視窗：B 是前景（計時器不被延後），A 的 SIGNED_OUT 廣播一到就處理，比 localStorage 的同步還早
            const b = await ctx.sibling({ newWindow: true });
            await b.act(`${S} 同一個瀏覽器開第二個視窗 B，開啟設定頁`, () => b.page.goto(b.url('/settings')));
            await b.expect(`${S} 視窗 B 的帳號區是已登入`, signedInAccount);
            await expect(`${S} 視窗 A 看得到（visibilityState 是 visible）`, tabIsVisible);
            await b.expect(`${S} 視窗 B 也看得到（visibilityState 是 visible）`, tabIsVisible);
            await act(`${S} 這個登入在別的裝置被踢掉（後端之後的續期與取使用者都回「登入不存在」）`, () => { ctx.server.authSession = 'kicked'; });
            await act(`${S} 只在視窗 A：時鐘撥到權杖過期之後（改 Date.now 往後 31 天）`, () => advanceClock(page, PAST_TOKEN_EXPIRY_MIN));
            await act(`${S} 只在視窗 A：對 document 送合成的 visibilitychange 事件`, () => fireVisibilityChange(page));
            await expect(`${S} 視窗 A 的帳號區變成未登入卡片，並顯示被踢提示`, signedOutWithHint);
            await b.expect(`${S} 視窗 B（沒做任何事）的帳號區也變成未登入卡片，並顯示被踢提示`, signedOutWithHint);
            await expectLogoutOnce(ctx, `${S} 兩個視窗合起來只送一次 logout，reason 是 kicked`, [['A', page], ['B', b.page]], 'kicked');
        },
    },
    {
        id: 'contribute-new-group',
        feature: 'contribute',
        desc: '推薦 VTuber：團體不在資料庫時說明可以送出並多一個連結欄位；既有與未查證團體不出現；連結格式錯誤擋下；連結留空送得出去',
        routeState: () => {
            const posts = [];
            return { groups: GROUPS, posts, apiResponses: CONTRIB_API, onApiRequest: (m, u) => { if (m === 'POST' && u.pathname === '/api/vtuber/contribute') posts.push(u.pathname); } };
        },
        async run(ctx) {
            const { expect, check, sleep, server } = ctx;
            const NEW = '[Scenario: 填入資料庫沒有的團體]';
            await openContributeForm(ctx, NEW);
            await fillField(ctx, `${NEW} 填入「全新的公司」`, '#cf-group', '全新的公司');
            await expect(`${NEW} 出現說明與團體連結欄位`, newGroupShown);
            const OLD = '[Scenario: 填入既有團體]';
            await fillField(ctx, `${OLD} 填入大小寫與空白不同的既有名稱`, '#cf-group', '  HOLOLIVE Production ');
            await expect(`${OLD} 說明與連結欄位都消失`, newGroupHidden);
            const UNV = '[Scenario: 填入未查證的既有團體]';
            await fillField(ctx, `${UNV} 先填新名稱`, '#cf-group', '另一間公司');
            await expect(`${UNV} 說明出現（對照）`, newGroupShown);
            await fillField(ctx, `${UNV} 改填「未查證小團」`, '#cf-group', '未查證小團');
            await expect(`${UNV} 沒有說明`, newGroupHidden);
            const BAD = '[Scenario: 團體連結格式錯誤]';
            await fillField(ctx, `${BAD} 填入新團體`, '#cf-group', '全新的公司');
            await expect(`${BAD} 連結欄位出現`, newGroupShown);
            await fillField(ctx, `${BAD} 連結填「不是網址」`, '#cf-group-url', '不是網址');
            await submitContributeForm(ctx, `${BAD} 按送出`);
            await expect(`${BAD} 連結欄位標示錯誤`, () => (document.getElementById('cf-group-url')?.getAttribute('aria-invalid') === 'true' ? document.getElementById('cf-group-url').parentElement.innerText : null));
            await sleep(800);
            await check(`${BAD} 沒有送出請求`, () => { if (server.posts.length) throw new Error('送出了'); return '0 次'; });
            const OK = '[Scenario: 不填團體連結也能送出]';
            await fillField(ctx, `${OK} 清空連結`, '#cf-group-url', '');
            await submitContributeForm(ctx, `${OK} 按送出`);
            await expect(`${OK} 畫面變成「已收到」`, submittedShown);
            await check(`${OK} 剛好送出一次`, () => (server.posts.length === 1 ? '1 次' : null));
        },
    },
    {
        id: 'contribute-similar-group',
        feature: 'contribute',
        desc: '推薦 VTuber：名稱相近時列出既有團體，公司在子團前面，點了就填入；縮寫也找得到',
        routeState: () => ({ groups: GROUPS, apiResponses: CONTRIB_API }),
        async run(ctx) {
            const { page, act, expect } = ctx;
            const S = '[Scenario: 改用相近的既有團體]';
            await openContributeForm(ctx, S);
            await fillField(ctx, `${S} 填入「hololive」`, '#cf-group', 'hololive');
            await expect(`${S} 第一個相近團體是公司 hololive production，名稱欄沒被改掉`, () => {
                const b = [...document.querySelectorAll('[role=group][aria-labelledby=cf-group-similar] button')].map((x) => x.innerText.trim());
                return b[0] === 'hololive production' && document.getElementById('cf-group').value === 'hololive' ? b.join('、') : null;
            });
            await act(`${S} 點「hololive production」`, () => page.clickEl(() => document.querySelector('[role=group][aria-labelledby=cf-group-similar] button')));
            await expect(`${S} 名稱欄變成 hololive production`, () => (document.getElementById('cf-group').value === 'hololive production' ? true : null));
            await expect(`${S} 說明消失`, newGroupHidden);
            const A = '[Scenario: 用縮寫找到既有團體]';
            await fillField(ctx, `${A} 填入「vspo」`, '#cf-group', 'vspo');
            await expect(`${A} 列出「ぶいすぽっ！（VSPO）」`, () => ([...document.querySelectorAll('[role=group][aria-labelledby=cf-group-similar] button')].some((b) => b.innerText.trim() === 'ぶいすぽっ！（VSPO）') ? true : null));
        },
    },
    {
        id: 'contribute-groups-unavailable',
        feature: 'contribute',
        desc: '推薦 VTuber：團體清單讀不到時不說是新團體，照樣送得出去',
        routeState: () => ({ groups: 'error', apiResponses: CONTRIB_API }),
        async run(ctx) {
            const S = '[Scenario: 團體清單讀不到]';
            await openContributeForm(ctx, S);
            await fillField(ctx, `${S} 填入「全新的公司」`, '#cf-group', '全新的公司');
            await ctx.sleep(1000);
            await ctx.expect(`${S} 沒有新團體的說明`, newGroupHidden);
            await submitContributeForm(ctx, `${S} 按送出`);
            await ctx.expect(`${S} 畫面變成「已收到」`, submittedShown);
        },
    },
    {
        id: 'contribute-new-group-mobile',
        feature: 'contribute',
        desc: '推薦 VTuber：375px 寬時新團體說明、相近團體與連結欄位不造成橫向捲動',
        viewport: { width: 375, height: 812 },
        routeState: () => ({ groups: GROUPS, apiResponses: CONTRIB_API }),
        async run(ctx) {
            const S = '[手機寬度]';
            await openContributeForm(ctx, S);
            await fillField(ctx, `${S} 填入「hololive」`, '#cf-group', 'hololive');
            await ctx.expect(`${S} 說明與連結欄位出現`, newGroupShown);
            await ctx.expect(`${S} 頁面沒有橫向捲動，團體區塊沒有超出畫面`, () => {
                const w = document.documentElement.clientWidth;
                const over = [...document.querySelectorAll('#cf-group, #cf-group-url, [aria-labelledby=cf-group-similar] button')].filter((e) => e.getBoundingClientRect().right > w);
                if (document.documentElement.scrollWidth > w || over.length) throw new Error(`scrollWidth=${document.documentElement.scrollWidth} w=${w} over=${over.length}`);
                return `寬 ${w}`;
            });
        },
    },
    {
        id: 'link-person-missing',
        feature: 'schedule-songs',
        desc: '個人頁：沒有時間軸的歌回顯示「補時間軸」並帶入影片；已有的顯示歌單；不適用的不顯示；補資料區塊與清單',
        routeState: linkState(),
        async run(ctx) {
            const { page, url, act, expect, DEMO_SLUG } = ctx;
            await act('[Scenario: 個人頁的補資料區塊] 開啟個人頁', () => page.goto(url(`/schedule/${DEMO_SLUG}`)));
            await expect('[Scenario: 個人頁的補資料區塊] 三個入口與生效方式', () => {
                const rows = [...document.querySelectorAll('[aria-labelledby=person-help] :is(a, button)')].map((e) => e.innerText.trim().split('\n').filter(Boolean));
                return rows.length === 3 && rows.every((r) => r.length === 2) ? rows : null;
            });
            await expect('[Scenario: 結束的歌回沒有時間軸／不適用的場次] 只有 4 場顯示「補時間軸」', () => {
                const ids = [...document.querySelectorAll('main a[href*="/songs/submit?v="]')].filter((a) => !a.closest('[data-missing-timelines]')).map((a) => new URL(a.href).searchParams.get('v'));
                const all = ['雜談 !點歌', '存檔遺失', 'Twitch', '投稿場次'].every((x) => document.querySelector('main').innerText.includes(x));
                return all && ids.join() === 'missingSng1,missingSng2,missingSng3,missingSng4' ? ids : null;
            });
            await expect('[Scenario: 已有時間軸] 只有一個「歌單」', () => {
                const n = [...document.querySelectorAll('main a[href*="/songs?list="]')].filter((a) => !a.closest('[aria-labelledby=person-songs]')).length;
                return n === 1 ? n : null;
            });
            await expect('[Scenario: 列出缺時間軸] 清單先列 3 場', () => {
                const box = document.querySelector('[data-missing-timelines]');
                return box?.querySelectorAll('li').length === 3 && box.innerText.includes('4') ? box.innerText.split('\n')[0] : null;
            });
            await act('[Scenario: 列出缺時間軸] 展開', async () => {
                await page.eval(() => document.querySelector('[data-missing-timelines]').scrollIntoView({ block: 'center' }));
                await page.clickEl('[data-missing-timelines] button');
            });
            await expect('[Scenario: 列出缺時間軸] 看得到第 4 場', () => (document.querySelectorAll('[data-missing-timelines] li').length === 4 ? 4 : null));
            await act('[Scenario: 結束的歌回沒有時間軸] 點場次列的「補時間軸」', async () => {
                await page.eval(() => document.querySelector('main a[href*="submit?v=missingSng1"]').scrollIntoView({ block: 'center' }));
                await page.clickEl('main a[href*="submit?v=missingSng1"]');
            });
            await expect('[Scenario: 結束的歌回沒有時間軸] 投稿頁已帶入影片', () => (location.pathname.endsWith('/songs/submit') && document.getElementById('songs-submit-url')?.value.includes('missingSng1') ? document.getElementById('songs-submit-url').value : null));
            await expect('[Scenario: 送出前看得到生效方式] 標示立即生效', () => document.querySelector('[data-submit-effect=instant]')?.innerText || null);
        },
    },
    {
        id: 'link-person-only-missing',
        feature: 'schedule-songs',
        desc: '個人頁：沒有已整理的歌回，仍列出 4 場缺時間軸的歌回',
        routeState: linkState({ catalog: () => ({ body: [] }), ended: () => LINK_ENDED().slice(0, 4) }),
        async run(ctx) {
            const S = '[Scenario: 個人頁沒有歌單但有缺時間軸的歌回]';
            await ctx.act(`${S} 開啟個人頁`, () => ctx.page.goto(ctx.url(`/schedule/${ctx.DEMO_SLUG}`)));
            await ctx.expect(`${S} 歌回區有數量與前 3 場`, () => {
                const box = document.querySelector('[aria-labelledby=person-songs] [data-missing-timelines]');
                return box?.querySelectorAll('li').length === 3 ? box.innerText.split('\n')[0] : null;
            });
        },
    },
    {
        id: 'link-person-empty',
        feature: 'schedule-songs',
        desc: '個人頁：沒有任何場次時「幫忙補資料」仍在',
        routeState: linkState({ active: () => [], ended: () => [] }),
        async run(ctx) {
            const S = '[Scenario: 沒有場次的 VTuber]';
            await ctx.act(`${S} 開啟個人頁`, () => ctx.page.goto(ctx.url(`/schedule/${ctx.DEMO_SLUG}`)));
            await ctx.expect(`${S} 三個入口都在，沒有場次`, () => (document.querySelectorAll('[aria-labelledby=person-help] :is(a, button)').length === 3 && !document.querySelector('[aria-labelledby=person-recent]') ? true : null));
        },
    },
    {
        id: 'link-catalog-unavailable',
        feature: 'schedule-songs',
        desc: '歌回目錄讀不到：場次照常顯示，沒有「補時間軸」',
        routeState: linkState({ catalog: () => ({ status: 500, body: { error: 'verify' } }) }),
        async run(ctx) {
            const S = '[Scenario: 歌回目錄讀不到]';
            let calls = 0;
            ctx.server.onApiRequest = (_, p) => { if (String(p).includes('songs/catalog')) calls += 1; };
            await ctx.act(`${S} 開啟個人頁`, () => ctx.page.goto(ctx.url(`/schedule/${ctx.DEMO_SLUG}`)));
            await ctx.expect(`${S} 場次出現`, () => document.querySelector('main').innerText.includes('存檔遺失') || null);
            await ctx.check(`${S} 目錄請求已經失敗並重試過`, () => (calls >= 2 ? calls : null));
            await ctx.sleep(500);
            await ctx.expect(`${S} 沒有任何「補時間軸」`, () => (document.querySelectorAll('main a[href*="/songs/submit?v="]').length === 0 ? true : null));
        },
    },
    {
        id: 'link-schedule-recent',
        feature: 'schedule-songs',
        desc: '週表的「剛結束」：沒有時間軸的歌回顯示「補時間軸」',
        routeState: recentState,
        async run(ctx) {
            const S = '[Scenario: 週表的剛結束也能補]';
            await ctx.act(`${S} 開啟週表`, () => ctx.page.goto(ctx.url('/schedule')));
            await ctx.expect(`${S} 一場「補時間軸」、一場「歌單」`, () => {
                const add = [...document.querySelectorAll('main a[href*="/songs/submit?v="]')].map((a) => a.href.split('?')[1]);
                const list = document.querySelectorAll('main a[href*="/songs?list="]').length;
                return add.join() === 'v=missingSng1' && list === 1 ? add : null;
            });
        },
    },
    {
        id: 'link-schedule-recent-mobile',
        feature: 'schedule-songs',
        desc: '375px 寬：「剛結束」有「補時間軸」時，名字與標題仍看得清楚（日文，文字最長）',
        lang: 'ja',
        viewport: { width: 375, height: 812 },
        routeState: recentState,
        async run(ctx) {
            const S = '[Scenario: 週表的剛結束也能補]';
            await ctx.act(`${S} 開啟週表`, () => ctx.page.goto(ctx.url('/schedule')));
            await ctx.expect(`${S} 名字與標題寬度`, () => {
                const row = document.querySelector('main a[href*="/songs/submit?v="]')?.closest('li');
                if (!row) return null;
                row.scrollIntoView({ block: 'center' });
                const name = row.querySelector('a[href*="/schedule/mira-demo"]').getBoundingClientRect().width;
                const title = row.querySelector('a[href*="watch?v="]').getBoundingClientRect().width;
                if (name < 60 || title < 60) throw new Error(`name=${name} title=${title}`);
                return { name, title };
            });
        },
    },
    {
        id: 'link-schedule-recent-desktop',
        feature: 'schedule-songs',
        desc: '1440px 寬：「剛結束」有「補時間軸」時，名字與標題仍看得清楚（日文，文字最長）',
        lang: 'ja',
        routeState: recentState,
        async run(ctx) {
            const S = '[Scenario: 週表的剛結束也能補]';
            await ctx.act(`${S} 開啟週表`, () => ctx.page.goto(ctx.url('/schedule')));
            await ctx.expect(`${S} 名字與標題寬度`, () => {
                const row = document.querySelector('main a[href*="/songs/submit?v="]')?.closest('li');
                if (!row) return null;
                row.scrollIntoView({ block: 'center' });
                const name = row.querySelector('a[href*="/schedule/mira-demo"]').getBoundingClientRect().width;
                const title = row.querySelector('a[href*="watch?v="]').getBoundingClientRect().width;
                if (name < 60 || title < 60) throw new Error(`name=${name} title=${title}`);
                return { name, title };
            });
        },
    },
    {
        id: 'link-songs-vtuber',
        feature: 'schedule-songs',
        desc: '歌回頁：下一場歌回優先、連到個人週表、列出缺時間軸的場次；單場頁進 VTuber 頁與個人週表',
        routeState: linkState(),
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            await act('[Scenario: 單場頁進個人週表] 開啟單場歌回頁', () => page.goto(url(`/songs?v=${LISTED_VIDEO}`)));
            await expect('[Scenario: 單場頁進個人週表] 有「看開台週表」', () => { const a = document.querySelector('main a[href$="/schedule/mira-demo"]'); return a ? a.innerText.trim() : null; });
            await act('[Scenario: 單場頁進個人週表] 點 VTuber 名字', () => page.clickEl(() => [...document.querySelectorAll('main h1 ~ * button, main h2 ~ * button')].find((b) => b.innerText.trim() === 'Mira Demo')));
            await expect('[Scenario: 下一場歌回優先] VTuber 頁顯示後天的歌回，不是明天的雜談', () => {
                const text = document.querySelector('[data-vtuber-schedule]')?.innerText;
                if (text?.includes('明天雜談')) throw new Error(text);
                return text?.includes('後天唱歌') ? text : null;
            });
            await act('[Scenario: 歌回頁列出缺時間軸的場次] 展開清單', () => page.clickEl('[data-missing-timelines] button'));
            await expect('[Scenario: 歌回頁列出缺時間軸的場次] 4 場都連到帶入影片的投稿頁', () => {
                const ids = [...document.querySelectorAll('[data-missing-timelines] a')].map((a) => new URL(a.href).searchParams.get('v'));
                return ids.length === 4 ? ids : null;
            });
            await act('[Scenario: 下一場歌回優先] 點「看開台週表」', () => page.clickEl('[data-vtuber-schedule] a[href$="/schedule/mira-demo"]'));
            await expect('[Scenario: 下一場歌回優先] 到了個人週表', () => (location.pathname.endsWith('/schedule/mira-demo') && document.querySelector('h1')?.innerText.trim() === 'Mira Demo' ? location.pathname : null));
        },
    },
    {
        id: 'link-songs-live',
        feature: 'schedule-songs',
        desc: '歌回頁：這位正在直播時顯示直播中',
        routeState: linkState({ active: () => [...LINK_LIVE(), ...LINK_UPCOMING()] }),
        async run(ctx) {
            const S = '[Scenario: 正在直播]';
            await ctx.act(`${S} 開啟 VTuber 頁`, () => ctx.page.goto(ctx.url(`/songs?vtuber=${LINK_VTUBER}`)));
            await ctx.expect(`${S} 顯示直播中的標題`, () => { const text = document.querySelector('[data-vtuber-schedule]')?.innerText; return text?.includes('直播測試標題') ? text.split('\n')[0] : null; });
        },
    },
    {
        id: 'link-songs-schedule-unavailable',
        feature: 'schedule-songs',
        desc: '歌回頁：週表資料讀不到時沒有週表區塊，歌單照常',
        routeState: linkState({ vtuberPageFails: true }),
        async run(ctx) {
            const S = '[Scenario: 週表資料讀不到]';
            await ctx.act(`${S} 開啟 VTuber 頁`, () => ctx.page.goto(ctx.url(`/songs?vtuber=${LINK_VTUBER}`)));
            await ctx.sleep(3000);
            await ctx.expect(`${S} 沒有週表區塊與載入框，歌單還在`, () => {
                const header = [...document.querySelectorAll('header')].find((h) => h.innerText.includes('Mira Demo') && h.nextElementSibling);
                return header && !document.querySelector('[data-vtuber-schedule]') && !header.nextElementSibling.matches('[aria-hidden=true]') && document.querySelector('main').innerText.includes('Song One') ? true : null;
            });
        },
    },
    {
        id: 'link-suggest-vtuber',
        feature: 'schedule-songs',
        desc: '找不到人：歌回投稿頁的推薦連結開新分頁並帶入名字，已填的內容還在；/songs 搜尋沒有結果時有兩個入口',
        routeState: () => {
            const state = linkState()();
            state.apiResponses['GET /api/songs/timeline'] = { status: 404, body: { error: 'not_found' } };
            state.restResponses.vtubers = () => ({ body: [] });
            return state;
        },
        async run(ctx) {
            const { page, url, act, expect, sibling } = ctx;
            const S = '[Scenario: 投稿歌回時找不到 VTuber]';
            await act(`${S} 開啟投稿頁並帶入影片`, () => page.goto(url('/songs/submit?v=missingSng1')));
            await expect(`${S} 出現 VTuber 欄`, () => !!document.getElementById('songs-submit-vtuber'));
            await act(`${S} 搜尋「新人小夜」`, async () => {
                await page.eval(() => document.getElementById('songs-submit-vtuber').scrollIntoView({ block: 'center' }));
                await page.clickEl('#songs-submit-vtuber');
                await page.type('新人小夜');
            });
            await expect(`${S} 出現開新分頁的推薦連結`, () => { const a = document.querySelector('a[target=_blank][href*="/schedule/submit?name="]'); return a ? a.innerText.trim() : null; });
            const href = await page.eval(() => document.querySelector('a[target=_blank][href*="/schedule/submit?name="]').href);
            const b = await sibling();
            await b.act(`${S} 在新分頁打開連結`, () => b.page.goto(href));
            await b.expect(`${S} 推薦表單的名稱已填`, () => (document.getElementById('cf-name')?.value === '新人小夜' ? '新人小夜' : null));
            await b.expect(`[Scenario: 送出前看得到生效方式] 標示審核後上架`, () => document.querySelector('[data-submit-effect=review]')?.innerText || null);
            await expect(`${S} 原分頁填的影片與搜尋字還在`, () => (document.getElementById('songs-submit-url').value.includes('missingSng1') && document.getElementById('songs-submit-vtuber').value === '新人小夜' ? true : null));

            const T = '[Scenario: 歌曲目錄搜尋沒有結果]';
            await act(`${T} 開啟 /songs`, () => page.goto(url('/songs')));
            await expect(`${T} 有搜尋框`, () => !!document.querySelector('[aria-labelledby=songs-catalog-h] input'));
            await act(`${T} 搜尋沒有結果的字`, async () => {
                await page.clickEl('[aria-labelledby=songs-catalog-h] input');
                await page.type('zzzz沒有這個人');
            });
            await expect(`${T} 有推薦與補時間軸兩個入口`, () => {
                const links = [...document.querySelectorAll('[aria-labelledby=songs-catalog-h] a')].map((a) => new URL(a.href).pathname);
                return links.some((p) => p.endsWith('/schedule/submit')) && links.some((p) => p.endsWith('/songs/submit')) ? links : null;
            });
            await act(`${T} 點推薦 VTuber`, () => page.clickEl('[aria-labelledby=songs-catalog-h] a[href$="/schedule/submit"]'));
            await expect(`${T} 推薦表單已填搜尋的字`, () => (document.getElementById('cf-name')?.value === 'zzzz沒有這個人' ? 'zzzz沒有這個人' : null));
        },
    },
    {
        id: 'link-mobile',
        feature: 'schedule-songs',
        desc: '375px 寬：個人頁、歌回 VTuber 頁、單場頁沒有橫向捲動',
        viewport: { width: 375, height: 812 },
        routeState: linkState(),
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            const S = '[手機寬度]';
            for (const [name, path, ready] of [
                ['個人頁', '/schedule/mira-demo', '[data-missing-timelines]'],
                ['歌回 VTuber 頁', `/songs?vtuber=${LINK_VTUBER}`, '[data-vtuber-schedule]'],
                ['單場頁', `/songs?v=${LISTED_VIDEO}`, 'main a[href$="/schedule/mira-demo"]'],
            ]) {
                await act(`${S} 開啟${name}`, () => page.goto(url(path)));
                await expect(`${S} ${name}的新內容出現`, (sel) => !!document.querySelector(sel), { args: [ready] });
                await act(`${S} ${name}捲到新內容`, () => page.eval((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), ready));
                await expect(`${S} ${name}沒有橫向捲動`, noSideScroll);
            }
        },
    },
    // -----------------------------------------------------------------------
    // Kick（features/kick.md）
    // -----------------------------------------------------------------------
    {
        id: 'kick-add',
        feature: 'kick',
        desc: '貼 Kick 頻道網址加入、重複與大小寫、只打名稱仍是 Twitch、重新整理後恢復',
        async run(ctx) {
            const { page, url, act, expect, fresh } = ctx;
            await act('[Scenario: 貼上頻道網址] 開啟空畫布', () => page.goto(url('/canvas')));
            await searchFor(ctx, 'https://kick.com/demo_kick', '[Scenario: 貼上頻道網址]');
            await expect('[Scenario: 貼上頻道網址] 畫布出現 demo_kick 的播放器與聊天室', kickOnCanvas, { args: [true] });

            await act('[Scenario: 同一個頻道加兩次] 在動態島的搜尋框貼 https://player.kick.com/DEMO_KICK 並送出', async () => {
                await showIsland(page, ctx.sleep, 'add');
                await page.clickEl('[data-tour="island-search"] input');
                await page.type('https://player.kick.com/DEMO_KICK');
                await page.key('Enter', { code: 'Enter', keyCode: 13, text: '\r' });
            });
            await expect('[Scenario: 同一個頻道加兩次] 畫面顯示這個直播已經在畫布上', () => document.body.innerText.split('\n').find((l) => /已存在|already/i.test(l)) ?? null);
            await expect('[Scenario: 同一個頻道加兩次] 仍只有一個 demo_kick 的播放器', () => document.querySelectorAll('iframe[src*="player.kick.com/"]').length === 1);

            await act('[Scenario: 重新整理後恢復] 重新整理頁面', () => page.goto(url('/canvas')));
            await expect('[Scenario: 重新整理後恢復] 跳出恢復對話框，畫布還是空的', () => !!document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])') && !document.querySelector('iframe[src*="player.kick.com"]'));
            await act('[Scenario: 重新整理後恢復] 按「恢復」', () => page.clickEl(restoreButton));
            await expect('[Scenario: 重新整理後恢復] demo_kick 的播放器與聊天室回到畫布', kickOnCanvas, { args: [true] });

            const second = await fresh();
            await second.act('[Scenario: 不帶 https 的網址] 開啟空畫布', () => second.page.goto(url('/canvas')));
            await searchFor(second, 'kick.com/demo_kick', '[Scenario: 不帶 https 的網址]', async () => {
                await second.sleep(1200);
                await second.expect('[Scenario: 不帶 https 的網址] 沒有出現搜尋結果清單', () => !document.querySelector('[role=listbox], [role=option]'));
            });
            await second.expect('[Scenario: 不帶 https 的網址] 畫布出現 demo_kick 的播放器', kickOnCanvas, { args: [false] });

            const third = await fresh();
            await third.act('[Scenario: 只輸入名稱] 開啟空畫布', () => third.page.goto(url('/canvas')));
            await searchFor(third, 'demo_channel', '[Scenario: 只輸入名稱]');
            await third.expect('[Scenario: 只輸入名稱] 畫布出現 Twitch 的 demo_channel', playersMatch, { args: [['demo_channel'], true] });
            await third.expect('[Scenario: 只輸入名稱] 沒有 Kick 播放器', () => !document.querySelector('iframe[src*="kick.com"]'));
        },
    },
    {
        id: 'kick-unsupported-url',
        feature: 'kick',
        desc: '錄影、剪輯、站內功能頁顯示 Kick 專用訊息；不支援的網站列出三個平台',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            for (const [scenario, link] of [
                ['錄影網址', 'https://kick.com/demo_kick/videos/abc123'],
                ['剪輯網址', 'https://kick.com/demo_kick?clip=clip_abc123'],
                ['剪輯網址', 'https://kick.com/demo_kick/clips/clip_abc123'],
                ['站內功能頁', 'https://kick.com/browse'],
            ]) {
                await act(`[Scenario: ${scenario}] 開啟空畫布`, () => page.goto(url('/canvas')));
                await searchFor(ctx, link, `[Scenario: ${scenario}]`);
                await expect(`[Scenario: ${scenario}] 顯示 Kick 只支援頻道直播網址`, () => document.body.innerText.split('\n').find((l) => /Kick/.test(l) && /頻道直播|live channel|channel URL|live URL/i.test(l) && !/YouTube/.test(l)) ?? null);
                await expect(`[Scenario: ${scenario}] 沒有任何播放器`, () => !document.querySelector('iframe[src*="kick.com"], iframe[src*="player.twitch.tv"]'));
            }
            await act('[Scenario: 不支援的網址] 開啟空畫布', () => page.goto(url('/canvas')));
            await searchFor(ctx, 'https://example.com/live', '[Scenario: 不支援的網址]');
            await expect('[Scenario: 不支援的網址] 錯誤訊息列出 Twitch、YouTube 與 Kick', () => [...document.querySelectorAll('[role=alert], [data-sonner-toast]')].map((e) => e.innerText).find((x) => /Twitch/.test(x) && /YouTube/.test(x) && /Kick/.test(x)) ?? null);
        },
    },
    {
        id: 'kick-mute',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '單路靜音、全部靜音再解除：Kick 換新播放器，其他路不重載',
        async run(ctx) {
            const { page, sleep, act, expect } = ctx;
            const allMuted = (want) => [...document.querySelectorAll('button[aria-pressed]')].filter((b) => b.innerText.trim() === 'M').every((b) => b.getAttribute('aria-pressed') === String(want));
            await openKickAndTwitch(ctx, '[Scenario: 全部靜音再解除]');
            await openMedia(ctx, '[Scenario: 全部靜音再解除]');
            await expect('[Scenario: 全部靜音再解除] 前置：總靜音與 demo_channel 都未靜音', allMuted, { args: [false] });
            await act('[Scenario: 全部靜音再解除] 按「全部靜音」', () => page.clickEl(masterMuteButton));
            await expect('[Scenario: 全部靜音再解除] demo_kick 靜音', kickMutedIs, { args: [true] });
            await expect('[Scenario: 全部靜音再解除] 總靜音與 demo_channel 都是靜音', allMuted, { args: [true] });
            await act('[Scenario: 全部靜音再解除] 按「解除靜音」', () => page.clickEl(masterMuteButton));
            await expect('[Scenario: 全部靜音再解除] demo_kick 恢復有聲', kickMutedIs, { args: [false] });
            await sleep(500);
            await expect('[Scenario: 全部靜音再解除] 總靜音與 demo_channel 都未靜音', allMuted, { args: [false] });
            // 重新開頁：媒體控制收起來，滑鼠才停得到視窗上
            await openKickAndTwitch(ctx, '[Scenario: 單路靜音]');
            await toggleKickMute(ctx, '[Scenario: 單路靜音] 把 demo_kick 靜音');
            await expect('[Scenario: 單路靜音] demo_kick 換成靜音的播放器', () => {
                const f = document.querySelector('iframe[src*="player.kick.com/demo_kick"]');
                return f?.src.includes('muted=true') && !f.__tag ? f.src : null;
            });
            await expect('[Scenario: 單路靜音] demo_channel 沒有重新載入', () => document.querySelector('iframe[src*="player.twitch.tv"]')?.__tag === true);
            // 假播放器沒有聲音：在播放器裡開聲音本站看不到，能驗的是「換了一個靜音的新播放器」
            await page.eval(() => { document.querySelector('iframe[src*="player.kick.com"]').__tag = true; });
            await openMedia(ctx, '[Scenario: 在播放器裡開了聲音後全部靜音]');
            await act('[Scenario: 在播放器裡開了聲音後全部靜音] 按「全部靜音」', () => page.clickEl(masterMuteButton));
            await expect('[Scenario: 在播放器裡開了聲音後全部靜音] 換成靜音的新播放器', () => { const f = document.querySelector('iframe[src*="player.kick.com"]'); return f && !f.__tag && f.src.includes('muted=true'); });
        },
    },
    {
        id: 'kick-mute-history',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '切換靜音不增加上一頁紀錄',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            await act('[Scenario: 切換靜音後按上一頁] 開啟首頁', () => page.goto(url('/')));
            await expect('[Scenario: 切換靜音後按上一頁] 首頁的導覽列有畫布連結', () => [...document.querySelectorAll('header a[href], nav a[href]')].some((a) => /\/canvas$/.test(a.getAttribute('href')) && a.getBoundingClientRect().width > 0));
            await act('[Scenario: 切換靜音後按上一頁] 點導覽列的畫布連結', () => page.clickEl(() => [...document.querySelectorAll('header a[href], nav a[href]')].find((a) => /\/canvas$/.test(a.getAttribute('href')) && a.getBoundingClientRect().width > 0)));
            await searchFor(ctx, 'https://kick.com/demo_kick', '[Scenario: 切換靜音後按上一頁]');
            await expect('[Scenario: 切換靜音後按上一頁] demo_kick 有聲播放', kickMutedIs, { args: [false] });
            for (const want of [true, false, true]) {
                await toggleKickMute(ctx, '[Scenario: 切換靜音後按上一頁] 切換 demo_kick 的靜音');
                await expect(`[Scenario: 切換靜音後按上一頁] muted=${want}`, kickMutedIs, { args: [want] });
            }
            await act('[Scenario: 切換靜音後按上一頁] 按瀏覽器的上一頁', async () => {
                const { currentIndex, entries } = await page.send('Page.getNavigationHistory');
                await page.send('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id });
            });
            await expect('[Scenario: 切換靜音後按上一頁] 回到首頁', () => (!/\/canvas/.test(location.pathname) && document.querySelector('h1') ? location.pathname : null));
        },
    },
    {
        id: 'kick-first-interaction',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '從分享連結開啟、還沒操作過頁面：先靜音，第一次點擊後有聲',
        async run(ctx) {
            const { page, url, check } = ctx;
            // page.eval 會帶使用者手勢，讀一次就把頁面變成「已互動」：這條全程改用不帶手勢的讀法
            const read = async () => (await page.send('Runtime.evaluate', {
                expression: `JSON.stringify({ src: document.querySelector('iframe[src*="player.kick.com"]')?.src ?? null, active: navigator.userActivation.hasBeenActive })`,
                returnByValue: true, userGesture: false,
            })).result.value;
            const label = '[Scenario: 從分享連結開啟且還沒有操作過頁面]';
            await ctx.act(`${label} 開啟 /canvas?streams=ki:demo_kick`, () => page.goto(url('/canvas?streams=ki:demo_kick')));
            await check(`${label} 還沒互動時以靜音播放`, async () => {
                const v = JSON.parse(await read());
                if (v.active) throw new Error('頁面已被當成互動過，這次量到的不算');
                return v.src?.includes('muted=true') ? v : null;
            });
            await ctx.act(`${label} 在頁面上按第一下（Kick 視窗的工具列名稱）`, () => page.click(120, 20));
            await check(`${label} 之後以有聲播放`, async () => {
                const v = JSON.parse(await read());
                return v.active && v.src?.includes('muted=false') ? v : null;
            });
        },
    },
    {
        id: 'kick-volume',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '媒體控制：不列出 Kick、排序跳過 Kick、只有 Kick 時顯示說明、總音量不重載 Kick、總音量 0 時跟著靜音',
        async run(ctx) {
            const { page, url, sleep, act, expect } = ctx;
            const listed = (want) => {
                const names = [...document.querySelectorAll('[role=group][aria-label]')].filter((g) => g.querySelector('[role=slider]')).map((g) => g.getAttribute('aria-label')).slice(1);
                return JSON.stringify(names) === JSON.stringify(want) ? names : null;
            };
            await act('[Scenario: 畫布上只有 Kick] 開啟只有 demo_kick 的畫布', () => page.goto(url('/canvas?streams=ki:demo_kick')));
            await expect('[Scenario: 畫布上只有 Kick] 播放器出現', kickMutedIs, { args: [false] });
            await openMedia(ctx, '[Scenario: 畫布上只有 Kick]');
            await expect('[Scenario: 畫布上只有 Kick] 沒有任何一路，改顯示音量請在 Kick 播放器調整', () => {
                const panel = [...document.querySelectorAll('[role=group][aria-label]')].find((g) => g.querySelector('[role=slider]'))?.parentElement;
                const text = panel?.innerText.split(/\s+/).join(' ');
                return panel && document.querySelectorAll('[role=slider]').length === 1 && /Kick/.test(text) && !/demo_kick|暫無串流|No Streams/.test(text) ? text : null;
            });
            await act('[Scenario: 兩路直播中間隔著 Kick 時排序] 開啟 demo_channel、demo_kick、demo_other', () => page.goto(url('/canvas?streams=tw:demo_channel,ki:demo_kick,tw:demo_other')));
            await expect('[Scenario: 兩路直播中間隔著 Kick 時排序] demo_kick 出現', kickMutedIs, { args: [false] });
            await openMedia(ctx, '[Scenario: 兩路直播中間隔著 Kick 時排序]');
            await expect('[Scenario: 兩路直播中間隔著 Kick 時排序] 只列出兩路 Twitch', listed, { args: [['demo_channel', 'demo_other']] });
            await act('[Scenario: 兩路直播中間隔著 Kick 時排序] 選取 demo_other 按「左移」', async () => {
                await page.clickEl(() => document.querySelector('[role=group][aria-label=demo_other] button'));
                await sleep(200);
                await page.clickEl(() => [...document.querySelectorAll('button[aria-label]')].find((b) => /^(左移|Move left)$/i.test(b.getAttribute('aria-label'))));
            });
            await expect('[Scenario: 兩路直播中間隔著 Kick 時排序] demo_other 排到 demo_channel 前面', listed, { args: [['demo_other', 'demo_channel']] });
            await openKickAndTwitch(ctx, '[Scenario: 媒體控制不列出 Kick]');
            await openMedia(ctx, '[Scenario: 媒體控制不列出 Kick]');
            await expect('[Scenario: 媒體控制不列出 Kick] 只列出 demo_channel，看不到 demo_kick', listed, { args: [['demo_channel']] });
            await expect('[Scenario: 媒體控制不列出 Kick] demo_channel 有推桿、數字框與 M', () => {
                const g = document.querySelector('[role=group][aria-label=demo_channel]');
                return !!g?.querySelector('[role=slider]') && !!g.querySelector('input[inputmode=numeric]') && [...g.querySelectorAll('button')].some((b) => b.innerText.trim() === 'M') && !document.querySelector('[role=group][aria-label=demo_kick]');
            });
            await expect('[Scenario: 總音量旁的說明] 媒體控制說明總音量調不到 Kick', kickVolumeHints, { args: [1] });
            const before = await page.eval(() => [...document.querySelectorAll('input[inputmode=numeric]')].map((i) => Number(i.value)));
            await setMaster(ctx, '[Scenario: 調整總音量] 總音量改成 30', '30');
            await expect('[Scenario: 調整總音量] demo_channel 等比例變小', ([m, s]) => {
                const v = [...document.querySelectorAll('input[inputmode=numeric]')].map((i) => Number(i.value));
                return v[0] === 30 && Math.abs(v[1] - (s * 30) / m) <= 1 && v[1] < s ? v : null;
            }, { args: [before] });
            await sleep(500);
            await expect('[Scenario: 調整總音量] demo_kick 的播放器沒有重新載入', () => document.querySelector('iframe[src*="player.kick.com"]')?.__tag === true);
            await setMaster(ctx, '[Scenario: 總音量調到 0 再調回] 總音量改成 0', '0');
            await expect('[Scenario: 總音量調到 0 再調回] demo_kick 以靜音播放', kickMutedIs, { args: [true] });
            await setMaster(ctx, '[Scenario: 總音量調到 0 再調回] 總音量改成 50', '50');
            await expect('[Scenario: 總音量調到 0 再調回] demo_kick 以有聲播放', kickMutedIs, { args: [false] });
        },
    },
    {
        id: 'kick-mobile',
        feature: 'kick',
        viewport: { width: 375, height: 812 },
        storage: KICK_SETTINGS,
        desc: '手機寬度的觀看頁：標示 Kick、說明音量、沒有橫向捲動',
        async run({ page, url, act, expect }) {
            await act('[Scenario: 手機版] 開啟 /canvas?streams=ki:demo_kick', () => page.goto(url('/canvas?streams=ki:demo_kick')));
            await expect('[Scenario: 手機版] 播放器下方有音量提示，總音量旁有說明', kickVolumeHints, { args: [1] });
            await expect('[Scenario: 手機版] 沒有橫向捲動', () => document.documentElement.scrollWidth <= innerWidth);
            await expect('[Scenario: 手機版] 播放器縮放後剛好等於卡片寬、內部 800px', kickFits, { args: [800] });
            await expect('[Scenario: 手機版總音量調到 0] 前置：demo_kick 有聲', kickMutedIs, { args: [false] });
            await act('[Scenario: 手機版總音量調到 0] 總音量拉到最左', async () => { await page.eval(() => document.querySelector('[role=slider]').focus()); await page.key('Home', { code: 'Home', keyCode: 36 }); });
            await expect('[Scenario: 手機版總音量調到 0] demo_kick 靜音', kickMutedIs, { args: [true] });
            await act('[Scenario: 手機版總音量調到 0] 調回 50', async () => { await page.eval(() => document.querySelector('[role=slider]').focus()); for (let i = 0; i < 5; i++) await page.key('PageUp', { code: 'PageUp', keyCode: 33 }); });
            await expect('[Scenario: 手機版總音量調到 0] demo_kick 有聲', kickMutedIs, { args: [false] });
        },
    },
    {
        id: 'kick-mobile-landscape',
        feature: 'kick',
        viewport: { width: 740, height: 360 },
        storage: KICK_SETTINGS,
        desc: '手機橫向：音量提示與總音量說明都看得到、沒有橫向捲動',
        async run({ page, url, act, expect }) {
            await act('[Scenario: 手機版] 橫向開啟 demo_kick 與 demo_channel', () => page.goto(url('/canvas?streams=ki:demo_kick,tw:demo_channel')));
            await expect('[Scenario: 手機版] 播放器下方有音量提示，總音量旁有說明', kickVolumeHints, { args: [1] });
            await expect('[Scenario: 手機版] 沒有橫向捲動', () => document.documentElement.scrollWidth <= innerWidth);
        },
    },
    {
        id: 'kick-resize',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '拖小、拖大視窗：內部寬度不小於 800px、不重新載入',
        async run(ctx) {
            const { page, url, act, expect } = ctx;
            await act('[Scenario: 靜音的視窗拖小] 開啟只有 demo_kick 的畫布', () => page.goto(url('/canvas?streams=ki:demo_kick')));
            await expect('[Scenario: 靜音的視窗拖小] 播放器出現', () => !!document.querySelector('iframe[src*="player.kick.com"]'));
            await expect('[Scenario: 靜音的視窗拖小] 有聲播放', kickMutedIs, { args: [false] });
            await toggleKickMute(ctx, '[Scenario: 靜音的視窗拖小] 把 demo_kick 靜音');
            await expect('[Scenario: 靜音的視窗拖小] 已靜音', kickMutedIs, { args: [true] });
            await page.eval(() => { document.querySelector('iframe[src*="player.kick.com"]').__tag = true; });
            await dragRightEdge(ctx, '[Scenario: 靜音的視窗拖小] 前置：拖到寬約 1000px', 1000);
            await expect('[Scenario: 靜音的視窗拖小] 前置：寬約 1000px、沒有重新載入', kickFits, { args: [960, 1040, true] });
            await dragRightEdge(ctx, '[Scenario: 靜音的視窗拖小] 拖到寬約 400px', 400);
            await expect('[Scenario: 靜音的視窗拖小] 完整顯示、內部 800px、沒有重新載入、仍是靜音', kickFits, { args: [800, 800, true, true, 480] });
            await dragRightEdge(ctx, '[Scenario: 視窗放大] 拖回寬約 1000px', 1000);
            await expect('[Scenario: 視窗放大] 原尺寸填滿、沒有重新載入', kickFits, { args: [960, 1040, true, true] });
        },
    },
    {
        id: 'kick-uncovered',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '一般畫布：滑鼠移到 Kick 視窗上時，工具列在獨立一列、播放器上沒有本站的東西',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 一般畫布] 開啟 demo_kick 與 demo_channel', () => page.goto(ctx.url('/canvas?streams=ki:demo_kick,tw:demo_channel')));
            await expect('[Scenario: 一般畫布] 播放器出現', () => !!document.querySelector('iframe[src*="player.kick.com"]'));
            await act('[Scenario: 一般畫布] 滑鼠移到 demo_kick 的播放器中央', async () => {
                const c = await page.center('iframe[src*="player.kick.com"]');
                await page.mouseMove(c.x - 5, c.y); await page.mouseMove(c.x, c.y);
            });
            await ctx.sleep(500);
            await expect('[Scenario: 播放器下方的音量提示] 沒開媒體控制也看得到，只有 demo_kick 有', kickVolumeHints, { args: [0] });
            await expect('[Scenario: 一般畫布] 沒有任何本站的按鈕或文字疊在播放器上', kickUncovered);
            await expect('[Scenario: 一般畫布] 播放器左下角點得到，沒有縮放角擋著', () => {
                const r = document.querySelector('iframe[src*="player.kick.com"]').getBoundingClientRect();
                return document.elementFromPoint(r.left + 10, r.bottom - 10)?.tagName === 'IFRAME';
            });
            await expect('[Scenario: 一般畫布] 對照：同一套檢查在 Twitch 上抓得到 hover 工具列', () => {
                const w = document.querySelector('[data-canvas-window-id]:has(iframe[src*="player.twitch.tv"])');
                const bar = w?.querySelector('[data-window-toolbar]')?.getBoundingClientRect();
                const f = w?.querySelector('iframe').getBoundingClientRect();
                return bar && bar.top < f.bottom && f.top < bar.bottom ? { bar: bar.top, player: f.top } : null;
            });
            await act('[Scenario: 一般畫布] 按工具列的重新載入', async () => {
                await page.eval(() => { document.querySelector('iframe[src*="player.kick.com"]').__tag = true; });
                await page.clickEl('[data-canvas-window-id]:has(iframe[src*="player.kick.com"]) [data-tour="reload"]');
            });
            await expect('[Scenario: 一般畫布] 播放器重新載入', () => { const f = document.querySelector('iframe[src*="player.kick.com"]'); return f && !f.__tag; });
            await act('[Scenario: 一般畫布] 按放大', () => page.clickEl('[data-canvas-window-id]:has(iframe[src*="player.kick.com"]) [data-tour="theater"]'));
            await expect('[Scenario: 一般畫布] 視窗放大、播放器上仍沒有東西', () => document.querySelector('[data-canvas-window-id]:has(iframe[src*="player.kick.com"])').getBoundingClientRect().width > 1200);
            await expect('[Scenario: 一般畫布] 放大後沒有東西疊在播放器上', kickUncovered);
            await act('[Scenario: 一般畫布] 再按一次還原', () => page.clickEl('[data-canvas-window-id]:has(iframe[src*="player.kick.com"]) [data-tour="theater"]'));
            await ctx.sleep(600); // 還原有動畫，等按鈕停下來
            await act('[Scenario: 一般畫布] 按移除', () => page.clickEl('[data-canvas-window-id]:has(iframe[src*="player.kick.com"]) [data-tour="remove"]'));
            await expect('[Scenario: 一般畫布] demo_kick 不在畫布上', () => !document.querySelector('iframe[src*="player.kick.com"]') && !!document.querySelector('iframe[src*="player.twitch.tv"]'));
        },
    },
    {
        id: 'kick-collapsed-tab',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '聊天室收合後，右緣的展開標籤不疊在 Kick 播放器上',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 聊天室收合後的展開標籤] 開啟 demo_kick 與聊天室', () => page.goto(ctx.url('/canvas?streams=ki:demo_kick&chat=1')));
            await expect('[Scenario: 聊天室收合後的展開標籤] 播放器出現', () => !!document.querySelector('iframe[src*="player.kick.com"]'));
            await act('[Scenario: 聊天室收合後的展開標籤] 從聊天室選單收合', async () => {
                await page.clickEl('[data-tour="chat-layout"]');
                await ctx.sleep(300);
                await page.clickEl('[role=menuitem]');
            });
            await expect('[Scenario: 聊天室收合後的展開標籤] 展開標籤出現', () => document.querySelector('[data-tour="chat-expand"]')?.getBoundingClientRect().width > 0);
            await ctx.sleep(400);
            await expect('[Scenario: 聊天室收合後的展開標籤] 沒有東西疊在播放器上', kickUncovered);
            await act('[Scenario: 聊天室收合後的展開標籤] 按標籤展開', () => page.clickEl('[data-tour="chat-expand"]'));
            await expect('[Scenario: 聊天室收合後的展開標籤] 聊天室回來了', () => !!document.querySelector('iframe[src*="kick.com/popout/"]'));
        },
    },
    {
        id: 'kick-edge-dock',
        feature: 'kick',
        storage: { userSettings: { ...KICK_SETTINGS.userSettings, islandStyle: 'edgeDock', islandEdgeSide: 'left' } },
        desc: '邊緣停靠型動態島的把手不疊在 Kick 播放器上',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 邊緣停靠型動態島] 開啟 demo_kick', () => page.goto(ctx.url('/canvas?streams=ki:demo_kick')));
            await expect('[Scenario: 邊緣停靠型動態島] 播放器與把手出現', () => !!document.querySelector('iframe[src*="player.kick.com"]') && document.querySelector('[data-tour="island-dock"]')?.getBoundingClientRect().left === 0);
            await ctx.sleep(400);
            await expect('[Scenario: 邊緣停靠型動態島] 沒有東西疊在播放器上', kickUncovered);
        },
    },
    {
        id: 'kick-room',
        feature: 'kick',
        storage: { userSettings: { ...KICK_SETTINGS.userSettings, islandStyle: 'room', roomMode: 'grid' } },
        desc: '房間模式平分版型：名稱、靜音狀態與工具在播放器以外的一列；合併聊天室只收 Twitch',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 房間模式] 開啟 demo_channel、night_radio、demo_kick', () => page.goto(ctx.url('/canvas?streams=tw:demo_channel,tw:night_radio,ki:demo_kick&chat=1')));
            await expect('[Scenario: 房間模式] 播放器出現', () => !!document.querySelector('iframe[src*="player.kick.com"]'));
            await act('[Scenario: 房間模式] 滑鼠移到 demo_kick 上', async () => {
                const c = await page.center('iframe[src*="player.kick.com"]');
                await page.mouseMove(c.x - 5, c.y); await page.mouseMove(c.x, c.y);
            });
            await ctx.sleep(500);
            await expect('[Scenario: 房間模式] 名稱、靜音狀態與按鈕在播放器上方的一列', () => {
                const w = document.querySelector('[data-canvas-window-id]:has(iframe[src*="player.kick.com"])');
                const row = w.querySelector('[data-room-tools=row]');
                const player = w.querySelector('iframe').getBoundingClientRect();
                return row?.innerText.includes('demo_kick') && row.querySelector('[data-room-tool=mute]') && row.getBoundingClientRect().bottom <= player.top + 1 ? row.innerText.replace(/\s+/g, ' ') : null;
            });
            await expect('[Scenario: 播放器下方的音量提示] 房間模式的格子也看得到', () => { const f = document.querySelector('iframe[src*="player.kick.com"]').getBoundingClientRect(), h = document.querySelector('[data-kick-volume-hint=stream]')?.getBoundingClientRect(); return h && h.top >= f.bottom - 1 && h.bottom <= innerHeight; });
            await expect('[Scenario: 房間模式] 沒有任何本站的按鈕或文字疊在播放器上', kickUncovered);
            await act('[Scenario: 房間模式] 按 T 放大 demo_kick', async () => { await page.key('t', { code: 'KeyT', keyCode: 84 }); await ctx.sleep(500); });
            await expect('[Scenario: 房間模式] 已放大', () => document.querySelector('[data-canvas-window-id]:has(iframe[src*="player.kick.com"])').getBoundingClientRect().width === innerWidth);
            await expect('[Scenario: 房間模式] 放大後沒有東西疊在播放器上', kickUncovered);
            await act('[Scenario: 房間模式] 再按 T 還原', async () => { await page.key('t', { code: 'KeyT', keyCode: 84 }); await ctx.sleep(500); });
            await expect('[Scenario: 合併聊天室開著] 分頁是「合併」與 demo_kick，沒有個別的 Twitch', () => {
                const g = [...document.querySelectorAll('[role=group]')].find((x) => [...x.querySelectorAll('button[aria-pressed]')].some((b) => b.innerText.includes('demo_kick')));
                const tabs = g && [...g.querySelectorAll('button')].map((b) => b.innerText.trim());
                return tabs?.length === 2 && tabs[1] === 'demo_kick' ? tabs : null;
            });
        },
    },
    {
        id: 'kick-room-stage',
        feature: 'kick',
        storage: { userSettings: { ...KICK_SETTINGS.userSettings, islandStyle: 'room', roomMode: 'stage' } },
        desc: '房間模式舞台是 Kick：候場排在旁邊，不疊在播放器上',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 房間模式的舞台是 Kick] 開啟 demo_kick 與 demo_channel', () => page.goto(ctx.url('/canvas?streams=ki:demo_kick,tw:demo_channel&chat=1')));
            await expect('[Scenario: 房間模式的舞台是 Kick] 兩個播放器都出現', () => !!document.querySelector('iframe[src*="player.kick.com"]') && !!document.querySelector('iframe[src*="player.twitch.tv"]'));
            await act('[Scenario: 房間模式的舞台是 Kick] 按 1 把 demo_kick 放上舞台', async () => { await page.key('1', { code: 'Digit1', keyCode: 49 }); await ctx.sleep(700); });
            await expect('[Scenario: 房間模式的舞台是 Kick] demo_kick 是舞台、demo_channel 排在旁邊', () => {
                const r = (s) => document.querySelector(`[data-canvas-window-id]:has(iframe[src*="${s}"])`).getBoundingClientRect();
                const k = r('player.kick.com'), t = r('player.twitch.tv');
                return k.width * k.height > t.width * t.height && t.left >= k.right - 1 ? { kick: [k.left, k.right], twitch: [t.left, t.right] } : null;
            });
            await expect('[Scenario: 房間模式的舞台是 Kick] 沒有東西疊在播放器上', kickUncovered);
        },
    },
    {
        id: 'kick-chat',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '另開視窗是同一個聊天室；共用聊天室切到 Kick 不重載播放器',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 另開視窗] 開啟 demo_kick、demo_channel 與聊天室', () => page.goto(ctx.url('/canvas?streams=ki:demo_kick,tw:demo_channel&chat=1')));
            await expect('[Scenario: 另開視窗] demo_kick 的播放器與聊天室出現', kickOnCanvas, { args: [true] });
            await expect('[Scenario: 另開視窗] 按鈕的說明指出 Kick 要在新視窗發言', () => [...document.querySelectorAll('[data-canvas-window-id]:has(iframe[src*="kick.com/popout"]) button[aria-label]')].map((b) => b.getAttribute('aria-label')).find((x) => /Kick/.test(x)) ?? null);
            await act('[Scenario: 另開視窗] 按 demo_kick 聊天室的「另開視窗」（記下要開的網址，不真的連外）', async () => {
                await page.eval(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
                await page.clickEl(() => [...document.querySelectorAll('[data-canvas-window-id]:has(iframe[src*="kick.com/popout"]) button[aria-label]')].find((b) => /Kick/.test(b.getAttribute('aria-label'))));
            });
            await expect('[Scenario: 另開視窗] 開的是 demo_kick 的 Kick 聊天室', () => window.__opened.find((u) => u === 'https://kick.com/popout/demo_kick/chat') ?? null);

            const S = '[Scenario: 聊天室下方的發言提示]';
            await expect(`${S} 提示在 demo_kick 聊天室下方、沒有重疊；demo_channel 的聊天室沒有`, () => {
                const hints = [...document.querySelectorAll('iframe[src*="kick.com/popout"] ~ button')];
                const f = document.querySelector('iframe[src*="kick.com/popout"]').getBoundingClientRect();
                const r = hints[0]?.getBoundingClientRect();
                const total = [...document.querySelectorAll('button')].filter((b) => b.innerText.trim() === hints[0]?.innerText.trim()).length;
                return hints.length === 1 && total === 1 && r.top >= f.bottom - 1 && r.bottom <= innerHeight ? hints[0].innerText.trim() : null;
            });
            await act(`${S} 按提示`, async () => { await page.eval(() => { window.__opened = []; }); await page.clickEl('iframe[src*="kick.com/popout"] ~ button'); });
            await expect(`${S} 開的是 demo_kick 的 Kick 聊天室`, () => window.__opened.find((u) => u === 'https://kick.com/popout/demo_kick/chat') ?? null);

            await act('[Scenario: 共用聊天室切換到 Kick] 前置：從布局清單套用共用聊天室', async () => {
                await showIsland(page, ctx.sleep, 'layout');
                await page.clickEl('[data-island-fn="layout"]');
                await ctx.sleep(500);
                await page.clickEl(() => [...document.querySelectorAll('[data-preset]')].find((b) => b.querySelectorAll('[data-thumb=chat]').length === 1 && b.querySelectorAll('[data-thumb=live]').length === 2));
            });
            await expect('[Scenario: 共用聊天室切換到 Kick] 前置：聊天室換成合併的 Twitch，另有 demo_kick 分頁', () => !document.querySelector('iframe[src*="/chat"]') && [...document.querySelectorAll('[data-canvas-window-id] [role=group] button[aria-pressed]')].some((b) => b.innerText.trim() === 'demo_kick'));
            await act('[Scenario: 共用聊天室切換到 Kick] 選 demo_kick 的分頁', async () => {
                await page.eval(() => document.querySelectorAll('iframe[src*="player."]').forEach((f) => { f.__tag = true; }));
                await page.clickEl(() => [...document.querySelectorAll('[data-canvas-window-id] [role=group] button[aria-pressed]')].find((b) => b.innerText.trim() === 'demo_kick'));
            });
            await expect('[Scenario: 共用聊天室切換到 Kick] 聊天室是 demo_kick', () => !!document.querySelector('iframe[src="https://kick.com/popout/demo_kick/chat"]') && !document.querySelector('iframe[src*="/embed/"]'));
            await expect('[Scenario: 共用聊天室切換到 Kick] 兩個播放器都沒有重新載入', () => { const p = [...document.querySelectorAll('iframe[src*="player."]')]; return p.length === 2 && p.every((f) => f.__tag); });
        },
    },
    {
        id: 'kick-platform-colors',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '三個平台並列：布局縮圖的標示色各不相同',
        async run(ctx) {
            const { page, act, expect } = ctx;
            await act('[Scenario: 三個平台並列] 開啟三個平台各一路', () => page.goto(ctx.url('/canvas?streams=tw:demo_channel,yt:dQw4w9WgXcQ,ki:demo_kick&chat=1')));
            await expect('[Scenario: 三個平台並列] Kick 播放器出現', kickOnCanvas, { args: [true] });
            await act('[Scenario: 三個平台並列] 打開布局清單', async () => {
                await showIsland(page, ctx.sleep, 'layout');
                await page.clickEl('[data-island-fn="layout"]');
            });
            await expect('[Scenario: 三個平台並列] 布局縮圖三格的底色各不相同', () => {
                const card = [...document.querySelectorAll('[data-preset]')].find((b) => b.querySelectorAll('[data-thumb=live]').length === 3);
                const c = card && [...card.querySelectorAll('[data-thumb=live]')].map((x) => `${x.dataset.platform} ${getComputedStyle(x).backgroundColor}`);
                return c && new Set(c.map((x) => x.split(' ').slice(1).join(' '))).size === 3 ? c : null;
            });
        },
    },
    {
        id: 'kick-quick-save',
        feature: 'kick',
        storage: KICK_SETTINGS,
        desc: '快速收藏略過 Kick 並告知',
        async run(ctx) {
            const { page, act, expect, fresh } = ctx;
            const save = async (c, label) => c.act(`${label} 按動態島的快速收藏`, async () => {
                await showIsland(c.page, c.sleep, 'save');
                await c.page.clickEl('[data-island-fn="save"]');
            });
            await act('[Scenario: 混合平台] 開啟 demo_channel 與 demo_kick', () => page.goto(ctx.url('/canvas?streams=tw:demo_channel,ki:demo_kick')));
            await expect('[Scenario: 混合平台] 兩個播放器都出現', () => !!document.querySelector('iframe[src*="player.kick.com"]') && !!document.querySelector('iframe[src*="player.twitch.tv"]'));
            await save(ctx, '[Scenario: 混合平台]');
            await expect('[Scenario: 混合平台] 提示有 1 個 Kick 直播沒有收藏', () => [...document.querySelectorAll('[data-sonner-toast]')].map((x) => x.innerText.trim()).find((x) => /1/.test(x) && /Kick/.test(x)) ?? null);
            await expect('[Scenario: 混合平台] 收藏裡有 demo_channel、沒有 demo_kick', () => {
                const hit = Object.entries(localStorage).filter(([k]) => /favorite/i.test(k)).map(([, v]) => v).join('');
                return hit.includes('demo_channel') && !hit.includes('demo_kick');
            });
            const only = await fresh();
            await only.act('[Scenario: 只有 Kick] 開啟只有 demo_kick 的畫布', () => only.page.goto(ctx.url('/canvas?streams=ki:demo_kick')));
            await only.expect('[Scenario: 只有 Kick] 播放器出現', () => !!document.querySelector('iframe[src*="player.kick.com"]'));
            await save(only, '[Scenario: 只有 Kick]');
            await only.expect('[Scenario: 只有 Kick] 提示目前不能收藏 Kick', () => [...document.querySelectorAll('[data-sonner-toast]')].map((x) => x.innerText.trim()).find((x) => /Kick/.test(x)) ?? null);
            await only.expect('[Scenario: 只有 Kick] 沒有收藏成功的訊息', () => !document.querySelector('[data-sonner-toast][data-type=success]'));
        },
    },
    {
        id: 'share-link-kick',
        feature: 'share-link',
        clipboard: 'allow',
        desc: '分享連結的 ki: 前綴：開啟、聊天室、去重、與 Twitch 同名、複製',
        async run(ctx) {
            const { page, url, base, act, expect, check, fresh } = ctx;
            const kick = (n) => [`畫布上剛好 ${n} 個 Kick 播放器`, (want) => document.querySelectorAll('iframe[src*="player.kick.com/"]').length === want];
            await act('[Scenario: 連結含 Kick 頻道] 開啟 ki:demo_kick,tw:demo_channel', () => page.goto(url('/canvas?streams=ki:demo_kick,tw:demo_channel')));
            await expect('[Scenario: 連結含 Kick 頻道] demo_channel 的播放器', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 連結含 Kick 頻道] demo_kick 的播放器', kickOnCanvas, { args: [false] });
            await act('[Scenario: Kick 頻道帶 chat=1] 開啟 ki:demo_kick&chat=1', () => page.goto(url('/canvas?streams=ki:demo_kick&chat=1')));
            await expect('[Scenario: Kick 頻道帶 chat=1] demo_kick 的播放器與聊天室', kickOnCanvas, { args: [true] });
            await act('[Scenario: 大小寫不同的 Kick 頻道只出現一次] 開啟 ki:demo_kick,ki:DEMO_KICK', () => page.goto(url('/canvas?streams=ki:demo_kick,ki:DEMO_KICK')));
            await expect('[Scenario: 大小寫不同的 Kick 頻道只出現一次] 播放器出現、網址換回乾淨路徑', () => location.search === '' && !!document.querySelector('iframe[src*="player.kick.com/demo_kick?"]'));
            await ctx.sleep(500);
            await expect(`[Scenario: 大小寫不同的 Kick 頻道只出現一次] ${kick(1)[0]}`, kick(1)[1], { args: [1] });
            await act('[Scenario: 同名的 Twitch 與 Kick 頻道是不同的兩台] 開啟 tw:demo_channel,ki:demo_channel', () => page.goto(url('/canvas?streams=tw:demo_channel,ki:demo_channel')));
            await expect('[Scenario: 同名的 Twitch 與 Kick 頻道是不同的兩台] Twitch 一個', playersMatch, { args: [['demo_channel'], true] });
            await expect('[Scenario: 同名的 Twitch 與 Kick 頻道是不同的兩台] Kick 一個，頻道是 demo_channel', () => { const k = [...document.querySelectorAll('iframe[src*="player.kick.com/"]')]; return k.length === 1 && k[0].src.includes('/demo_channel?') ? k[0].src : null; });

            const other = await fresh();
            await other.act('[Scenario: 畫布上有 Kick 直播時複製連結] 開啟空畫布', () => other.page.goto(url('/canvas')));
            await searchFor(other, 'https://kick.com/DEMO_KICK', '[Scenario: 畫布上有 Kick 直播時複製連結]');
            await other.expect('[Scenario: 畫布上有 Kick 直播時複製連結] 播放器與聊天室出現', kickOnCanvas, { args: [true] });
            await clickShare(other, '[Scenario: 畫布上有 Kick 直播時複製連結] 按「分享畫布」');
            const want = `${base}/canvas?streams=ki:demo_kick&chat=1`;
            await other.check(`[Scenario: 畫布上有 Kick 直播時複製連結] 剪貼簿是 ${want}`, clipboardIs(other, want));
            await other.expect('[Scenario: 畫布上有 Kick 直播時複製連結] 已複製的提示', toastObserved, { args: ['success'] });
        },
    },
];
