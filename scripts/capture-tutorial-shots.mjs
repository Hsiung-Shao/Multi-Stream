// 教學截圖的畫面定義（scripts/capture-tutorial.mjs 使用）。
// 每個 shot：name＝輸出檔名（不含 .webp）、run(ctx)＝把畫面準備好，回傳 { crop }（截圖後裁切的區域，CSS px）。
// ctx：{ page, lang, url(path)→本機網址（含語言前綴）, drawMarks, sleep, slug }
// 標示一律畫在頁面上（紅框＝要按的地方），與既有繁中截圖的標示方式一致。

const RED = '#ef4444';

/** 頁面內元素的矩形（找不到丟錯） */
async function rect(page, finder) {
    const r = await page.eval(`(() => {
        const el = ${typeof finder === 'function' ? `(${finder.toString()})()` : `document.querySelector(${JSON.stringify(finder)})`};
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: b.left, y: b.top, w: b.width, h: b.height };
    })()`);
    if (!r) throw new Error(`找不到元素：${typeof finder === 'string' ? finder : finder.toString().slice(0, 100)}`);
    return r;
}

/** 多個矩形的聯集再往外留白，並夾在視窗內 */
function union(rects, pad = 0, vw = 1440, vh = 900) {
    const x1 = Math.max(0, Math.min(...rects.map((r) => r.x)) - pad);
    const y1 = Math.max(0, Math.min(...rects.map((r) => r.y)) - pad);
    const x2 = Math.min(vw, Math.max(...rects.map((r) => r.x + r.w)) + pad);
    const y2 = Math.min(vh, Math.max(...rects.map((r) => r.y + r.h)) + pad);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** 等 React 畫好：某元素出現，再多等一點讓動畫與字型就位 */
async function ready(page, fn, label, settle = 600) {
    await page.waitFor(fn, { label });
    await page.eval(() => document.fonts?.ready.then(() => true));
    await new Promise((r) => setTimeout(r, settle));
}

/** 設定頁：左欄標題＋帳號區（下緣以帳號區為準；左欄 nav 會撐滿整頁高） */
async function settingsCrop(page) {
    const title = await rect(page, () => document.querySelector('nav[aria-label]').parentElement.querySelector('h1') ?? document.querySelector('nav[aria-label]'));
    const nav = await rect(page, 'nav[aria-label]');
    const sec = await rect(page, '#account');
    const items = await rect(page, () => { const l = document.querySelectorAll('nav[aria-label] a, nav[aria-label] button'); return l[l.length - 1]; });
    const top = Math.max(0, Math.min(title.y, sec.y) - 28);
    const bottom = Math.max(sec.y + sec.h, items.y + items.h) + 28;
    return { x: nav.x - 28, y: top, w: sec.x + sec.w + 28 - (nav.x - 28), h: bottom - top };
}

/** 個人週表頁的「嵌入到我的網站」按鈕（按鈕裡有 code 圖示；橫幅的圖示不在按鈕裡） */
function embedButton() {
    return [...document.querySelectorAll('button')].find((b) => b.querySelector('svg[class*="code"]'));
}

const FAKE_FAVORITES = [
    { id: 'fav-demo-1', url: 'https://www.twitch.tv/demo_channel', name: 'demo_channel', platform: 'twitch', channelId: 'demo_channel', addedAt: '2026-11-20T12:00:00.000Z' },
    { id: 'fav-demo-2', url: 'https://www.youtube.com/@MiraDemo', name: 'Mira Demo', platform: 'youtube', channelId: 'UCdemoTutorialChannel00', addedAt: '2026-11-21T12:00:00.000Z' },
];

export const SHOTS = [
    // =========================================================================
    // 帳號教學（/instructions/account）
    // =========================================================================
    {
        name: 'account-signed-out',
        desc: '設定頁的帳號區（未登入），紅框標示「登入」',
        async run({ page, url, drawMarks }) {
            await page.goto(url('/settings'));
            await ready(page, () => document.querySelector('#account [data-slot=account-signed-out] button'), 'signed-out card');
            const btn = await rect(page, '#account [data-slot=account-signed-out] button');
            await drawMarks(page, [{ rect: btn, color: RED, pad: 6 }]);
            // 只拍帳號區（標題＋卡片）：未登入時卡片很矮，連左欄一起拍會把下一區也拍進來
            return { crop: union([await rect(page, '#account')], 24) };
        },
    },
    {
        name: 'account-login-page',
        desc: '登入頁：Twitch／Google／Discord 三個按鈕',
        viewport: { width: 1100, height: 520 },
        async run({ page, url }) {
            await page.goto(url('/login'));
            await ready(page, () => document.querySelectorAll('main button').length >= 3, 'login buttons');
            const main = await rect(page, 'main');
            // main 上下各有 48px 內距：各留一半
            return { crop: { x: main.x, y: main.y + 24, w: main.w, h: main.h - 48 } };
        },
    },
    {
        name: 'account-signed-in',
        desc: '登入後的帳號區：名稱、收藏已同步、登入方式、兩步驟驗證、我的投稿（假帳號）',
        signedIn: true,
        async run({ page, url }) {
            await page.goto(url('/settings'));
            // 收藏同步完成（✓）且我的投稿載入完才拍
            await ready(page, () => document.querySelector('#account [role=status] svg') && document.querySelectorAll('#account li').length >= 6, 'signed-in account', 900);
            return { crop: await settingsCrop(page) };
        },
    },
    {
        name: 'account-switch-prompt',
        desc: '換帳號登入時詢問：併進這個帳號／改用這個帳號的雲端收藏（假帳號）',
        signedIn: true,
        storage: { ms_cloud_sync_owner: '00000000-0000-4000-8000-0000000000bb', favoriteStreams: FAKE_FAVORITES },
        async run({ page, url }) {
            await page.goto(url('/settings'));
            await ready(page, () => document.querySelector('#account [role=alert] button'), 'switch prompt', 900);
            const card = await rect(page, '#account > div');
            const alert = await rect(page, '#account [role=alert]');
            // 只拍個人資料列（含詢問框）
            return { crop: { x: card.x - 16, y: card.y - 8, w: card.w + 32, h: alert.y + alert.h + 24 - (card.y - 8) } };
        },
    },
    // =========================================================================
    // 嵌入週表教學（/instructions/embed-schedule）：虛構實況主 Mira Demo 的個人週表
    // 嵌入小工具與週表圖只有英文與繁中兩種（functions/lib/schedule-embed.js 的 EMBED_TEXT）：
    // 其他語言的介面產生的是英文版，在地化截圖也照實拍英文版
    // =========================================================================
    {
        name: 'embed-person-entry',
        desc: '個人週表頁：紅框標示「嵌入到我的網站」',
        async run({ page, url, slug, drawMarks }) {
            await page.goto(url(`/schedule/${slug}`));
            await ready(page, embedButton, 'embed button', 900);
            const btn = await rect(page, embedButton);
            await drawMarks(page, [{ rect: btn, color: RED, pad: 5 }]);
            const crumbs = await rect(page, 'nav[aria-label] ol') .catch(() => null);
            const card = await rect(page, () => [...document.querySelectorAll('button')].find((b) => b.querySelector('svg[class*="code"]'))?.closest('[class*="rounded-2xl"], [class*="rounded-xl"]'));
            const note = await rect(page, '[role=note]').catch(() => null);
            const parts = [card, ...(note ? [note] : []), ...(crumbs ? [crumbs] : [])];
            const u = union(parts, 20);
            return { crop: u };
        },
    },
    {
        name: 'embed-dialog',
        desc: '「嵌入到我的網站」對話框：預覽、天數、顏色、三顆按鈕',
        viewport: { width: 1440, height: 1100 },
        async run({ page, url, slug }) {
            await page.goto(url(`/schedule/${slug}`));
            await ready(page, embedButton, 'embed button', 600);
            await page.clickEl(embedButton);
            await ready(page, () => {
                const f = document.querySelector('[role=dialog] iframe');
                return f && f.contentDocument && f.contentDocument.body && f.contentDocument.body.innerText.length > 20
                    && !document.querySelector('[role=dialog] .animate-pulse');
            }, 'embed preview', 900);
            const dlg = await rect(page, '[role=dialog]');
            return { crop: union([dlg], 0, 1440, 1100) };
        },
    },
    {
        name: 'embed-widget',
        desc: '嵌入小工具本身（淺色、7 天）',
        viewport: { width: 480, height: 420 },
        async run({ page, base, lang, slug }) {
            await page.goto(`${base}/embed/schedule/${slug}${lang === 'zh-TW' ? '?lang=zh-TW' : ''}`);
            await ready(page, () => document.body && document.body.innerText.length > 20, 'widget', 400);
            return {};
        },
    },
    {
        name: 'embed-card',
        desc: '下載的週表圖（1200×675）',
        viewport: { width: 1200, height: 675 },
        async run({ page, base, lang, slug }) {
            await page.goto(`${base}/embed/schedule/${slug}/card${lang === 'zh-TW' ? '?lang=zh-TW' : ''}`);
            await new Promise((r) => setTimeout(r, 800));
            return {};
        },
    },
];


// =============================================================================
// 畫布、動態島、收藏（假頻道：Twitch 播放器與聊天室由 capture-tutorial-mocks.mjs 換成示意畫面）
// =============================================================================

/** 各語言的示範分類／標籤／布局名稱 */
const DEMO_WORDS = {
    'zh-TW': { weekend: '週末連動', music: '音樂電台', karaoke: '歌回', layouts: ['主畫面＋聊天室', '四格連動', '一大兩小'] },
    en: { weekend: 'Weekend collabs', music: 'Music radio', karaoke: 'Karaoke', layouts: ['Main + chat', 'Four-way collab', 'One big, two small'] },
    'zh-CN': { weekend: '周末联动', music: '音乐电台', karaoke: '歌回', layouts: ['主画面＋聊天室', '四格联动', '一大两小'] },
    ja: { weekend: '週末コラボ', music: '音楽ラジオ', karaoke: '歌枠', layouts: ['メイン＋チャット', '4 分割コラボ', '大 1・小 2'] },
    ko: { weekend: '주말 합방', music: '음악 라디오', karaoke: '노래 방송', layouts: ['메인 + 채팅', '4분할 합방', '큰 화면 1 + 작은 화면 2'] },
};
const words = (lang) => DEMO_WORDS[lang] ?? DEMO_WORDS.en;

/** 收藏、分類、標籤（虛構頻道） */
function favoritesStorage(lang) {
    const w = words(lang);
    const now = Date.now();
    const at = (d) => new Date(now - d * 86_400_000).toISOString();
    const tw = (id, name, cat, tags, live, d) => ({
        id: `fav-${id}`, url: `https://www.twitch.tv/${id}`, name, platform: 'twitch', channelId: id, categoryId: cat, tagIds: tags, addedAt: at(d),
        isLive: live, lastChecked: new Date(now).toISOString(), viewerCount: live ? 128 : null,
    });
    return {
        favoriteCategories: [
            { id: 'cat-weekend', name: w.weekend, createdAt: at(30) },
            { id: 'cat-music', name: w.music, createdAt: at(29) },
        ],
        preference_tags: [
            { id: 'tag_twitch_default', name: 'Twitch', color: '#9146FF', order: 0 },
            { id: 'tag_youtube_default', name: 'YouTube', color: '#FF0000', order: 1 },
            { id: 'tag-karaoke', name: w.karaoke, color: '#f472b6', order: 2 },
        ],
        favoriteStreams: [
            tw('demo_channel', 'demo_channel', 'cat-weekend', ['tag_twitch_default'], true, 1),
            tw('night_radio', 'night_radio', 'cat-music', ['tag_twitch_default'], true, 2),
            { id: 'fav-mira', url: 'https://www.youtube.com/@MiraDemo', name: 'Mira Demo', platform: 'youtube', channelId: 'UCdemoTutorialChannel00', categoryId: 'cat-weekend', tagIds: ['tag_youtube_default', 'tag-karaoke'], addedAt: at(3), isLive: false },
            tw('pixel_cafe', 'pixel_cafe', 'cat-music', ['tag_twitch_default'], false, 4),
            tw('sample_stream', 'sample_stream', null, ['tag_twitch_default'], false, 5),
            tw('retro_arcade', 'retro_arcade', null, [], false, 6),
        ],
    };
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/** 開畫布：等動態島出現，關掉「試試新版畫布」提示，加入指定的 Twitch 頻道（假播放器） */
async function openCanvas(page, url, { streams = [], chat = true, empty = false } = {}) {
    await page.goto(url('/canvas'));
    await ready(page, () => document.querySelector('[data-island-fn="add"]'), 'island', 300);
    await page.eval(async (list, withChat, emptyGroup) => {
        const { useUIStore } = await import('/src/store/useUIStore.ts');
        useUIStore.getState().setRoomPromptSeen(true);
        const { useStreamStore } = await import('/src/store/useStreamStore.ts');
        for (const u of list) await useStreamStore.getState().addStream(u, { withChat });
        if (emptyGroup) useStreamStore.getState().addEmptyGroup();
        return true;
    }, streams, chat, empty);
    await sleepMs(1800);
    // 偶爾剛載入時的狀態還原會蓋掉剛加入的串流：確認數量，不足就補加一次
    if (streams.length) {
        const ok = await page.eval(async (n) => {
            const { useStreamStore } = await import('/src/store/useStreamStore.ts');
            return useStreamStore.getState().streams.length >= n;
        }, streams.length);
        if (!ok) {
            await page.eval(async (list, withChat) => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                for (const u of list) await useStreamStore.getState().addStream(u, { withChat });
                return true;
            }, streams, chat);
            await sleepMs(1800);
        }
        await page.waitFor(() => document.querySelectorAll('iframe').length > 0, { label: 'stream iframe' });
        await sleepMs(600);
    }
}

/** 滑鼠移到畫面最下緣中間：動態島浮出 */
async function showIsland(page, vw = 1440, vh = 900) {
    // 偶爾第一次移動沒觸發浮出（頁面還在載入）：確認按鈕都在再往下走
    for (let i = 0; i < 6; i++) {
        await page.mouseMove(vw / 2 + i * 7, vh - 3 - (i % 2));
        await sleepMs(900);
        const ok = await page.eval(() => {
            const b = document.querySelector('[data-island-fn="screen"]');
            return !!b && b.getBoundingClientRect().height > 0;
        });
        if (ok) return;
    }
}

const islandBtn = (fn) => `[data-island-fn="${fn}"]`;

async function uiStore(page, fnSource) {
    await page.eval(`(async () => { const { useUIStore } = await import('/src/store/useUIStore.ts'); (${fnSource})(useUIStore.getState()); return true; })()`);
}

const DEMO_STREAM = 'https://www.twitch.tv/demo_channel';
const DEMO_STREAM_2 = 'https://www.twitch.tv/night_radio';

/** 布局清單的「自定義清單」分頁（分頁群組＝底線樣式的那個 role=group，第三顆） */
function customTab() {
    const g = [...document.querySelectorAll('[role=group]')].find((x) => x.className.includes('border-b') && x.querySelectorAll('button').length === 3);
    return g ? g.querySelectorAll('button')[2] : null;
}

/** 動態島按鈕紅框（空白畫布的功能介紹畫面，對應舊版 island-*.webp） */
const islandMarkShot = (name, fn, desc) => ({
    name,
    desc,
    async run({ page, url, drawMarks }) {
        await openCanvas(page, url);
        await showIsland(page);
        const target = await rect(page, fn === 'search' ? '[data-tour="island-search"]' : islandBtn(fn));
        await drawMarks(page, [{ rect: target, color: RED, pad: 5 }]);
        return {};
    },
});

SHOTS.push(
    islandMarkShot('island-search-bar', 'search', '空白畫布＋動態島，紅框：搜尋框'),
    islandMarkShot('island-add-window', 'add', '紅框：新增（+）'),
    islandMarkShot('island-layout-picker', 'layout', '紅框：布局設定'),
    islandMarkShot('island-media-control', 'media', '紅框：媒體控制'),
    islandMarkShot('island-favorites-list', 'fav', '紅框：收藏清單'),
    islandMarkShot('island-save-canvas', 'save', '紅框：一鍵收藏當前畫布'),
    islandMarkShot('island-fullscreen', 'screen', '紅框：全螢幕'),
    islandMarkShot('island-clear-canvas', 'clear', '紅框：清空畫面'),
    islandMarkShot('island-home', 'home', '紅框：返回首頁'),
    islandMarkShot('island-settings', 'settings', '紅框：設定'),
    {
        name: 'island-overview',
        desc: '一路直播＋聊天室，動態島浮出',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await showIsland(page);
            return {};
        },
    },
    {
        name: 'island-add-menu',
        desc: '「+」展開的三個選項',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await showIsland(page);
            await page.clickEl(islandBtn('add'));
            await ready(page, () => document.querySelector('[role=menu]'), 'add menu', 500);
            return {};
        },
    },
    {
        name: 'add-window-combo',
        desc: '新增組合後的串流＋聊天室空視窗，並展開「+」選單',
        async run({ page, url, drawMarks }) {
            await openCanvas(page, url, { empty: true });
            await showIsland(page);
            await page.clickEl(islandBtn('add'));
            await ready(page, () => document.querySelector('[role=menu]'), 'add menu', 500);
            await drawMarks(page, [{ rect: await rect(page, '[role=menu] [role=menuitem]'), color: RED, pad: 2 }]);
            return {};
        },
    },
    {
        name: 'layout-picker-panel',
        desc: '布局清單面板',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM, DEMO_STREAM_2] });
            await showIsland(page);
            await page.clickEl(islandBtn('layout'));
            await ready(page, () => document.querySelector('[data-preset], [data-thumb]'), 'layout picker', 700);
            return {};
        },
    },
    {
        name: 'custom-layout-save',
        desc: '布局清單「自定義清單」分頁與「儲存目前布局」',
        async run({ page, url, drawMarks }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await showIsland(page);
            await page.clickEl(islandBtn('layout'));
            await ready(page, () => document.querySelector('[data-preset], [data-thumb]'), 'layout picker', 300);
            await page.clickEl(customTab);
            await sleepMs(700);
            const save = await rect(page, () => [...document.querySelectorAll('button')].find((b) => b.className.includes('bg-purple-600') && b.querySelector('svg[class*="lucide-plus"]')));
            await drawMarks(page, [{ rect: save, color: RED, pad: 4 }]);
            return {};
        },
    },
    {
        name: 'custom-layout-saved',
        desc: '儲存後的自訂布局清單',
        async run({ page, url, lang }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await page.eval(async (names) => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                for (const n of names) await useStreamStore.getState().saveCustomLayout(n);
                return true;
            }, words(lang).layouts.slice(0, 1));
            await showIsland(page);
            await page.clickEl(islandBtn('layout'));
            await ready(page, () => document.querySelector('[data-preset], [data-thumb]'), 'layout picker', 300);
            await page.clickEl(customTab);
            await sleepMs(700);
            return {};
        },
    },
);

// ---- 收藏：動態島收藏面板、收藏管理、布局管理、新增收藏、設定、快捷鍵 ----

/** 開動態島收藏面板（Popover） */
async function openFavPanel(page) {
    await showIsland(page);
    await page.clickEl(islandBtn('fav'));
    await ready(page, () => document.querySelector('[data-radix-popper-content-wrapper] [role=dialog], [data-radix-popper-content-wrapper]'), 'fav panel', 600);
}
const favPanel = () => document.querySelector('[data-radix-popper-content-wrapper] > *');

/** 開收藏管理（openModal），可指定分頁 */
async function openManager(page, tab) {
    await uiStore(page, `(s) => s.openModal('favorites'${tab ? `, ${JSON.stringify(tab)}` : ''})`);
    await ready(page, () => document.querySelector('[role=dialog]'), 'favorites manager', 900);
}
const dialogCrop = async (page) => ({ crop: await rect(page, '[role=dialog]') });

/** 對話框開啟時的初始焦點外框（關閉鈕等）不是教學重點：拿掉 */
const blurFocus = (page) => page.eval(() => { document.activeElement?.blur?.(); return true; });

SHOTS.push(
    {
        name: 'favorites-panel',
        desc: '動態島收藏面板：切到「全部」，勾選兩個',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openFavPanel(page);
            // 切到「全部」
            await page.clickEl(() => document.querySelector('[data-radix-popper-content-wrapper] [role=group] button[aria-pressed]'));
            await sleepMs(400);
            await page.clickEl(() => document.querySelectorAll('[data-radix-popper-content-wrapper] button[role=checkbox]')[0] ?? null);
            await page.clickEl(() => document.querySelectorAll('[data-radix-popper-content-wrapper] button[role=checkbox]')[1] ?? null);
            await sleepMs(500);
            return {};
        },
    },
    {
        name: 'favorites-filter-category',
        desc: '收藏面板的分類選擇（面板內子畫面）',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openFavPanel(page);
            await page.clickEl(() => document.querySelector('[data-radix-popper-content-wrapper] [role=group] button[aria-pressed]'));
            await sleepMs(300);
            // 分類按鈕＝篩選區第一顆 outline 按鈕
            await page.clickEl(() => [...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].find((b) => b.querySelector('svg[class*="chevron-down"]')) ?? null);
            await sleepMs(600);
            return { crop: union([await rect(page, favPanel)], 12) };
        },
    },
    {
        name: 'favorites-filter-tags',
        desc: '收藏面板的標籤多選（選一個）',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openFavPanel(page);
            await page.clickEl(() => document.querySelector('[data-radix-popper-content-wrapper] [role=group] button[aria-pressed]'));
            await sleepMs(300);
            await page.clickEl(() => [...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].filter((b) => b.querySelector('svg[class*="chevron-down"]'))[1] ?? null);
            await sleepMs(500);
            await page.clickEl(() => document.querySelector('[data-radix-popper-content-wrapper] .flex-wrap button[aria-pressed]'));
            await sleepMs(500);
            return { crop: union([await rect(page, favPanel)], 12) };
        },
    },
    {
        name: 'favorites-manager',
        desc: '收藏管理主畫面',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openManager(page);
            await ready(page, () => document.querySelectorAll('[role=dialog] button[role=checkbox]').length >= 6, 'manager list', 600);
            await blurFocus(page);
            return dialogCrop(page);
        },
    },
    {
        name: 'favorites-add-dialog',
        desc: '新增收藏對話框',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openManager(page);
            // 主區右上的「新增收藏」（側欄的「加入標籤」也有 + 圖示，用位置分開）
            await page.clickEl(() => [...document.querySelectorAll('[role=dialog] button')].find((b) => b.querySelector('svg[class*="lucide-plus"]') && b.getBoundingClientRect().left > 600) ?? null);
            await ready(page, () => document.querySelectorAll('[role=dialog]').length >= 2, 'add dialog', 800);
            await blurFocus(page);
            return { crop: await rect(page, () => { const l = document.querySelectorAll('[role=dialog]'); return l[l.length - 1]; }) };
        },
    },
    {
        name: 'layout-manager',
        desc: '收藏管理的布局管理：三個自訂布局',
        storage: favoritesStorage,
        async run({ page, url, lang }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            const names = words(lang).layouts;
            await page.eval(async (names, streams) => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                const st = () => useStreamStore.getState();
                const reset = async (list, withChat) => {
                    st().setStreams([]);
                    st().clearCanvasItems();
                    for (const u of list) await st().addStream(u, { withChat });
                };
                await st().saveCustomLayout(names[0]);
                await reset(streams.slice(0, 4), false);
                await st().saveCustomLayout(names[1]);
                await reset(streams.slice(0, 3), false);
                await st().saveCustomLayout(names[2]);
                return true;
            }, names, ['demo_channel', 'night_radio', 'pixel_cafe', 'sample_stream'].map((c) => `https://www.twitch.tv/${c}`));
            await sleepMs(800);
            await openManager(page, 'layouts');
            await sleepMs(600);
            await blurFocus(page);
            return dialogCrop(page);
        },
    },
    {
        name: 'settings-global',
        desc: '收藏管理的設定：外觀',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openManager(page, 'global_settings');
            await page.clickEl(() => document.querySelectorAll('[role=dialog] nav[aria-label] button')[1] ?? null);
            await sleepMs(700);
            await blurFocus(page);
            return {};
        },
    },
    {
        name: 'hotkey-help',
        desc: '鍵盤快捷鍵對話框',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await uiStore(page, '(s) => s.setHotkeyHelpOpen(true)');
            await ready(page, () => document.querySelector('[role=dialog]'), 'hotkey help', 700);
            await blurFocus(page);
            return {};
        },
    },
    {
        name: 'schedule-report',
        desc: '個人週表頁的回報資料錯誤表單（不送出）',
        async run({ page, url, slug }) {
            await page.goto(url(`/schedule/${slug}`));
            await ready(page, embedButton, 'person page', 600);
            await page.clickEl(() => [...document.querySelectorAll('[aria-labelledby=person-help] button')].find((b) => b.querySelector('svg[class*="flag"]')) ?? null);
            await ready(page, () => document.querySelector('[role=dialog] textarea'), 'report dialog', 900);
            return {};
        },
    },
);

// ---- 視窗、空視窗、劇場模式、邊緣停靠、直播中收藏（取代含真實聊天室使用者名稱的舊圖） ----
SHOTS.push(
    {
        name: 'window-toolbar',
        desc: '游標停在直播視窗上：上方浮出膠囊工具列',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await page.mouseMove(600, 300);
            await sleepMs(300);
            await page.mouseMove(610, 320);
            await sleepMs(900);
            return {};
        },
    },
    {
        name: 'favorites-live-list',
        desc: '收藏面板「直播中」清單',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await openFavPanel(page);
            await sleepMs(300);
            return { crop: union([await rect(page, favPanel)], 0) };
        },
    },
    {
        name: 'empty-window-picker',
        desc: '空視窗＋展開「正在直播的收藏」下拉',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM], chat: false });
            await page.eval(async () => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                useStreamStore.getState().addCanvasItem('stream', null);
                return true;
            });
            await sleepMs(1200);
            await page.clickEl(() => { const l = document.querySelectorAll('[role=combobox]'); return l[l.length - 1] ?? null; });
            await ready(page, () => document.querySelector('[role=listbox], [role=option]'), 'live favorites dropdown', 600);
            return {};
        },
    },
    {
        name: 'add-window-stream',
        desc: '新增串流視窗後的空視窗（串流分頁）',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await page.eval(async () => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                useStreamStore.getState().addCanvasItem('stream', null);
                return true;
            });
            await sleepMs(1500);
            await page.mouseMove(1439, 450);
            return {};
        },
    },
    {
        name: 'add-window-chat',
        desc: '新增聊天室視窗後的空視窗（聊天室分頁）',
        storage: favoritesStorage,
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await page.eval(async () => {
                const { useStreamStore } = await import('/src/store/useStreamStore.ts');
                useStreamStore.getState().addCanvasItem('chat', null);
                return true;
            });
            await sleepMs(1500);
            await page.mouseMove(1439, 450);
            return {};
        },
    },
    {
        name: 'theater-mode',
        desc: '兩路直播，游標停在第一路按 T',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM, DEMO_STREAM_2], chat: false });
            await page.mouseMove(300, 300);
            await sleepMs(300);
            await page.mouseMove(320, 320);
            await sleepMs(500);
            await page.key('t', { code: 'KeyT', keyCode: 84, text: 't' });
            await sleepMs(1200);
            return {};
        },
    },
    {
        name: 'island-edge-dock',
        desc: '邊緣停靠：左緣細邊',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await uiStore(page, "(s) => s.setIslandStyle('edgeDock')");
            await ready(page, () => document.querySelector('[data-tour="island-dock"]'), 'edge dock', 600);
            await page.mouseMove(700, 450);
            await sleepMs(300);
            return {};
        },
    },
    {
        name: 'island-edge-dock-open',
        desc: '邊緣停靠展開的直式選單',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await uiStore(page, "(s) => s.setIslandStyle('edgeDock')");
            await ready(page, () => document.querySelector('[data-tour="island-dock"]'), 'edge dock', 600);
            await page.clickEl('[data-tour="island-dock"]');
            await sleepMs(900);
            return {};
        },
    },
);

// ---- 媒體控制、分享畫布 ----
SHOTS.push(
    {
        name: 'media-control-panel',
        desc: '媒體控制面板：總音量＋一路直播的推桿',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await showIsland(page);
            await page.clickEl(islandBtn('media'));
            await ready(page, () => document.querySelector('[role=group]'), 'media panel', 800);
            return {};
        },
    },
    {
        name: 'share-copied',
        desc: '按分享畫布後右下角的「連結已複製」提示（剪貼簿換成假的，不寫入系統剪貼簿）',
        async run({ page, url }) {
            await openCanvas(page, url, { streams: [DEMO_STREAM] });
            await page.eval(() => {
                Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {}, write: async () => {} } });
                return true;
            });
            await showIsland(page);
            await page.clickEl(islandBtn('share'));
            await ready(page, () => document.querySelector('[data-sonner-toast]'), 'share toast', 700);
            return {};
        },
    },
);
