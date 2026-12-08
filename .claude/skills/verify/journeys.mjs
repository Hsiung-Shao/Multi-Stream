// 驗證 journey：每一條對應 features/ 裡的一個功能檔。
// 規則：走使用者真的會走的路（點擊、輸入、導覽），不呼叫 store 的 setter；結果用畫面上看得到的東西判定。
// ctx：{ page, lang, base, url(path), act(label, fn), expect(label, predicateInPage, { args, timeout }), sleep, DEMO_SLUG, DEMO_NAME }
// predicate 在頁面內執行，拿不到這個檔案的變數：要用的值一律經 args 傳入。

const DEMO_CHANNEL = 'demo_channel';

/** 空畫布中央的大搜尋框（動態島上那個小的平常收在畫面下緣，不用它） */
// 這幾個 finder 會被整段搬進頁面執行，彼此不能互相引用
const centerSearchForm = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]') && f.querySelector('input[type=text]'));
const centerSearchInput = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('button[type=submit]'))?.querySelector('input[type=text]');
const centerSearchSubmit = () => [...document.querySelectorAll('form')].find((f) => !f.closest('[data-tour="island-search"]') && f.querySelector('input[type=text]'))?.querySelector('button[type=submit]');

// 「試試新版畫布」提示也是 role=dialog（aria-labelledby=room-prompt-title），要排除
const restoreButton = () => [...(document.querySelector('[role=alertdialog], [role=dialog]:not([aria-labelledby=room-prompt-title])')?.querySelectorAll('button') ?? [])].filter((b) => b.innerText.trim()).pop();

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
];
