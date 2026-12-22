// 畫布頁 /canvas 的 edge 內文：/canvas 是 CSR-only（src/entry-server.tsx CSR_ONLY），shell 的 #root 是空的，
// 不跑 JS 的爬蟲（含 AdSense 審核）原本只看到 0 字的空頁。這裡放一份靜態說明：怎麼開始、功能教學、從哪裡挑台。
// 不查資料庫、不讀 snapshot，CPU 成本接近 0。React 掛載時整個換掉（src/boot.tsx：shell 沒有 data-prerender-lang → createRoot）。
// 外觀對齊空畫布（黑底、置中標題），JS 接手前後不會像換了一頁。
// headline／intro 與 src/i18n/locales/{zh-TW,en}/common.ts 的 empty_state.* 同步（tests/functions/canvasEdge.test.ts 鎖）。
import { withLang } from './locale.js';
import { escapeHtml } from './schedule-person.js';

export const CANVAS_ROUTE = '/canvas';

/** 功能教學連結（slug 必須在 src/config/guides.ts GUIDE_SLUGS 裡，測試鎖） */
export const CANVAS_GUIDE_SLUGS = [
    'quick-start',
    'canvas',
    'search',
    'media',
    'room-mode',
    'favorites',
    'share',
    'watch-multiple-twitch-streams',
    'watch-multiple-youtube-streams',
];

export const CANVAS_BODY = {
    'zh-TW': {
        headline: '同時觀看多個直播',
        intro: 'MultiStream Hub 讓你在同一個畫面同時觀看多個 Twitch、YouTube 與 Kick 直播，支援聊天室整合與自由布局，免費、無需註冊。貼上網址或頻道名稱即可開始。',
        stepsTitle: '三步開始',
        steps: [
            '貼上 Twitch、YouTube 或 Kick 的直播網址，或直接搜尋頻道名稱、VTuber 名字。',
            '最多加入 16 路直播，畫布會自動排版；可以拖曳、縮放，或把其中一路設成主畫面。',
            '用媒體控制一次調整每一路的音量與靜音，聊天室可以分頁切換，也能把 Twitch 聊天室合併成一欄。',
        ],
        guidesTitle: '功能教學',
        guides: {
            'quick-start': '快速上手指南',
            canvas: '畫布：排版、拖曳與主畫面',
            search: '搜尋頻道與 VTuber',
            media: '媒體控制：音量與靜音',
            'room-mode': '房間模式與合併聊天室',
            favorites: '收藏與開台偵測',
            share: '分享畫布給朋友',
            'watch-multiple-twitch-streams': 'Twitch 多開教學',
            'watch-multiple-youtube-streams': '同時觀看多個 YouTube 直播',
        },
        discoverTitle: '不知道看誰？',
        discover: [
            { path: '/schedule', label: '開台週表：現在誰在直播、接下來誰要開台' },
            { path: '/vtubers', label: '台灣 VTuber 名錄：依公司與團體瀏覽' },
            { path: '/songs', label: 'VTuber 歌回播放清單：連續播放歌回片段' },
            { path: '/reports/taiwan-vtuber-streaming-hours', label: '台灣 VTuber 幾點開台？時段統計報告' },
        ],
    },
    en: {
        headline: 'Watch Multiple Streams at Once',
        intro: 'MultiStream Hub lets you watch multiple Twitch, YouTube and Kick live streams on one screen, with integrated chat and flexible layouts — free, no account required. Paste a URL or channel name to start.',
        stepsTitle: 'Get started in three steps',
        steps: [
            'Paste a Twitch, YouTube or Kick live URL, or search for a channel or VTuber by name.',
            'Add up to 16 streams; the canvas lays them out automatically. Drag, resize, or make one stream the main view.',
            'Use the media controls to set volume and mute for every stream at once. Switch chats with tabs, or merge Twitch chats into one column.',
        ],
        guidesTitle: 'Guides',
        guides: {
            'quick-start': 'Quick start guide',
            canvas: 'Canvas: layouts, dragging and the main view',
            search: 'Searching channels and VTubers',
            media: 'Media controls: volume and mute',
            'room-mode': 'Room mode and merged chat',
            favorites: 'Favorites and live detection',
            share: 'Share your canvas',
            'watch-multiple-twitch-streams': 'Twitch multiview guide',
            'watch-multiple-youtube-streams': 'Watch multiple YouTube live streams',
        },
        discoverTitle: 'Not sure who to watch?',
        discover: [
            { path: '/schedule', label: 'Stream schedule: who is live now and who goes live next' },
            { path: '/vtubers', label: 'Taiwanese VTuber directory, by agency and group' },
            { path: '/songs', label: 'VTuber karaoke playlist: play karaoke clips back to back' },
            { path: '/reports/taiwan-vtuber-streaming-hours', label: 'When do Taiwanese VTubers stream? Time-slot report' },
        ],
    },
};

const link = (lang, path, label) =>
    `<li><a class="text-sky-300 hover:underline" href="${escapeHtml(withLang(lang, path))}">${escapeHtml(label)}</a></li>`;

const section = (title, inner) =>
    `<section class="mt-10"><h2 class="text-lg font-semibold text-white">${escapeHtml(title)}</h2>${inner}</section>`;

/** 畫布頁內文：h1、說明、三步開始、功能教學、挑台入口 */
export function renderCanvasBodyHtml(lang) {
    const t = CANVAS_BODY[lang] ?? CANVAS_BODY.en;
    const steps = `<ol class="mt-3 list-decimal space-y-2 pl-5 text-white/80">${t.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`;
    const guides = `<ul class="mt-3 grid gap-2 sm:grid-cols-2">${CANVAS_GUIDE_SLUGS.map((slug) => link(lang, `/instructions/${slug}`, t.guides[slug])).join('')}</ul>`;
    const discover = `<ul class="mt-3 space-y-2">${t.discover.map((d) => link(lang, d.path, d.label)).join('')}</ul>`;
    return (
        '<div class="min-h-svh bg-black text-white"><main class="mx-auto max-w-3xl px-6 py-16">'
        + `<h1 class="text-center text-3xl font-bold md:text-4xl">${escapeHtml(t.headline)}</h1>`
        + `<p class="mx-auto mt-3 max-w-2xl text-center text-white/70">${escapeHtml(t.intro)}</p>`
        + section(t.stepsTitle, steps)
        + section(t.guidesTitle, guides)
        + section(t.discoverTitle, discover)
        + '</main></div>'
    );
}
