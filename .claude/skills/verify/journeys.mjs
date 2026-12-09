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
//   timeout（整條 journey 的毫秒上限，預設 120000；--timeout 旗標優先）。
// 不會卡死：act／expect／check 進行中若跳出沒被預期的 prompt／alert／confirm（沒走 actTakingPrompt／waitForPrompt），
//   harness 會關掉它並讓該步驟失敗（訊息含對話框類型與內容）；journey 超過 timeout 記為失敗，照樣寫 report.json，再跑下一條。
// predicate 在頁面內執行，拿不到這個檔案的變數：要用的值一律經 args 傳入。

import { fakeSession, FAKE_SESSION_KEY } from '../../../scripts/capture-tutorial-mocks.mjs';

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
];
