// Edge 注入用的 per-route SEO meta（zh-TW / en 兩組；其他語言統一落到 en）。
// ⚠ 值必須與 src/i18n/locales/{zh-TW,en}/seo.ts（及 faq.ts 的 title/header_subtitle）一致：
//   Functions 無法 import TS locale 檔，故保留這份 JS 複本，由 tests/functions/seoEdge.test.ts 鎖同步。
export const ROBOTS_INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
export const ROBOTS_NOINDEX = 'noindex, follow';
export const OG_LOCALE = { 'zh-TW': 'zh_TW', en: 'en_US' };
/** index.html 的 WebApplication JSON-LD（script#ld-webapp）只在這些路由保留，其餘由 [[path]].js 移除 */
export const WEBAPP_JSONLD_ROUTES = ['/', '/canvas'];

export const ROUTE_META = {
    '/': {
        'zh-TW': {
            title: 'MultiStream Hub｜免費 Twitch、YouTube 多視窗直播同時觀看工具',
            description:
                'MultiStream Hub 是免費的多視窗直播觀看工具：Twitch 多開、YouTube 多開都可以，也能加入 Kick，最多 16 個直播同時看。提供多種布局、聊天室整合、獨立音量與收藏功能，無需註冊即可使用。',
        },
        en: {
            title: 'Free Multistream Viewer – Up to 16 Twitch & YouTube Streams',
            description:
                'Free multistream viewer & Twitch multiview: watch up to 16 Twitch, YouTube and Kick streams at once with multi-chat, per-stream volume and shareable layouts. No sign-up.',
        },
    },
    '/canvas': {
        'zh-TW': {
            title: '開始觀看直播 - MultiStream Hub | Multistream Viewer',
            description: '立即開始使用 MultiStream Hub。自定義您的多視窗直播布局，同時欣賞 Twitch、YouTube 與 Kick 的精彩內容。',
        },
        en: {
            title: 'Start Watching - MultiStream Hub | Multistream Viewer',
            description:
                'Start using MultiStream Hub now. Build a custom multi-window layout and watch Twitch, YouTube and Kick live streams side by side.',
        },
    },
    '/about': {
        'zh-TW': {
            title: '關於我們 - MultiStream Hub',
            description:
                '了解 MultiStream Hub 的功能特色、技術架構和開發者資訊。一個免費的多平台直播串流觀看工具，支援 Twitch、YouTube 和 Kick。',
        },
        en: {
            title: 'About Us - MultiStream Hub',
            description:
                "Learn about MultiStream Hub's features, architecture and the developer behind it. A free multi-platform stream viewer supporting Twitch, YouTube and Kick.",
        },
    },
    '/instructions': {
        'zh-TW': {
            title: '使用教學：多直播排版、聊天室、音量與分享 - MultiStream Hub',
            description: '一步步學會 MultiStream Hub：新增 Twitch、YouTube 與 Kick 直播、多直播排版、聊天室與音量、收藏與分享連結，完整功能指南。',
        },
        en: {
            title: 'MultiStream Hub Guides: Multi-Stream Layouts, Chat, Volume & Sharing',
            description:
                'Step-by-step MultiStream Hub guides: add Twitch, YouTube and Kick streams, arrange multi-stream layouts, manage chat and volume, save favorites and share your line-up.',
        },
    },
    '/faq': {
        'zh-TW': {
            title: '常見問題（FAQ） - MultiStream Hub',
            description: '播放問題、效能調校與資料儲存的常見疑問，都在這裡找到解答。',
        },
        en: {
            title: 'FAQ - MultiStream Hub',
            description: 'Answers to common questions about playback, performance, and data storage.',
        },
    },
    '/privacy': {
        'zh-TW': {
            title: '隱私權政策 - MultiStream Hub',
            description:
                'MultiStream Hub 隱私權政策。了解我們如何保護您的隱私，以及我們收集和使用資料的方式。不登入也能使用全部觀看功能，絕大多數資料僅儲存於您的瀏覽器本地；登入是選用的。',
        },
        en: {
            title: 'Privacy Policy - MultiStream Hub',
            description:
                'MultiStream Hub privacy policy. Learn how we protect your privacy — you can use every viewing feature without signing in and most data stays in your browser; signing in is optional.',
        },
    },
    '/terms': {
        'zh-TW': {
            title: '服務條款 - MultiStream Hub',
            description: '使用 MultiStream Hub 的約定：帳號、投稿內容、YouTube API 服務、使用規範、原始碼授權與責任範圍。',
        },
        en: {
            title: 'Terms of Service - MultiStream Hub',
            description: 'The terms for using MultiStream Hub: accounts, submissions, YouTube API Services, acceptable use, source code license and liability.',
        },
    },
    '/support': {
        'zh-TW': {
            title: '支持我們 - MultiStream Hub',
            description:
                'MultiStream Hub 是免費的多直播觀看工具。透過 Patreon 或 Buy Me a Coffee 贊助支持網站維運，讓服務持續免費。',
        },
        en: {
            title: 'Support Us - MultiStream Hub',
            description:
                'MultiStream Hub is a free multi-stream viewer. Support the site through Patreon or Buy Me a Coffee to keep it free for everyone.',
        },
    },
    // 教學文章頁（type: article → edge 改寫 og:type；slug 清單見 src/config/guides.ts）
    '/instructions/quick-start': {
        type: 'article',
        'zh-TW': { title: '快速上手：新增串流到自動排版 - MultiStream Hub', description: '第一次使用 MultiStream Hub？從貼上 Twitch / YouTube / Kick 網址新增直播開始，學會搜尋頻道、切換布局與整合聊天室。' },
        en: { title: 'Quick Start: From Adding Streams to Auto Layout - MultiStream Hub', description: 'New to MultiStream Hub? Add your first Twitch, YouTube or Kick stream from a URL, then learn channel search, layouts and integrated chat.' },
    },
    '/instructions/canvas': {
        type: 'article',
        'zh-TW': { title: '畫布與布局：自由拖曳多直播視窗 - MultiStream Hub', description: '認識 MultiStream Hub 的畫布工作區：自動排版、拖曳把手與四角縮放、拖到另一個視窗上互換，以及放大時鄰居自動讓位、關閉後空白自動填補。' },
        en: { title: 'Canvas & Layouts: Arrange Multiple Streams Freely - MultiStream Hub', description: 'Get to know the MultiStream Hub canvas: automatic layouts, a drag grip and four corner handles, swapping two windows by dropping one on the other, neighbours stepping aside as you enlarge, and gaps backfilled when you close a window.' },
    },
    '/instructions/search': {
        type: 'article',
        'zh-TW': { title: '智慧搜尋：用網址或頻道名新增 Twitch / YouTube 直播 - MultiStream Hub', description: '搜尋框不只貼網址：直接輸入 Twitch 頻道名或 YouTube 頻道，即時查看開台狀態並一鍵加入畫布。Kick 直播貼上頻道網址就能加入。' },
        en: { title: 'Smart Search: Add Twitch / YouTube Streams by URL or Channel - MultiStream Hub', description: 'More than a URL box: type a Twitch channel or YouTube channel, see live status and add it to the canvas in one click. Kick streams are added by URL.' },
    },
    '/instructions/dynamic-island': {
        type: 'article',
        'zh-TW': { title: '動態島控制中心：布局、媒體、收藏一站操作 - MultiStream Hub', description: '動態島是 MultiStream Hub 的控制中心：切換布局、全域音量、收藏清單、全螢幕與清空畫布都在這裡。' },
        en: { title: 'Dynamic Island Control Center: Layout, Media and Favorites - MultiStream Hub', description: 'The dynamic island is MultiStream Hub\'s control center: layouts, master volume, favorites, fullscreen and clear canvas.' },
    },
    '/instructions/favorites': {
        type: 'article',
        'zh-TW': { title: '收藏管理：追蹤實況主、儲存常用組合與開台偵測 - MultiStream Hub', description: '把喜歡的實況主與常用布局存起來，匯入 Twitch 追蹤清單，開台時立即得知並一鍵開啟。' },
        en: { title: 'Favorites: Track Streamers, Save Layouts and Live Detection - MultiStream Hub', description: 'Save favorite streamers and layouts, import your Twitch follows, and get notified the moment they go live.' },
    },
    '/instructions/media': {
        type: 'article',
        'zh-TW': { title: '媒體控制：獨立音量、總音量與靜音 - MultiStream Hub', description: '同時看多個直播也不吵：每個視窗獨立音量、總音量一鍵調整、新串流自動靜音。' },
        en: { title: 'Media Controls: Per-Stream Volume, Master Volume and Mute - MultiStream Hub', description: 'Watch many streams without the noise: per-window volume, one master slider and auto-mute for new streams.' },
    },
    '/instructions/settings': {
        type: 'article',
        'zh-TW': { title: '設定與播放行為：主題、動態島樣式、資料備份 - MultiStream Hub', description: '調整 MultiStream Hub 的主題與語言、動態島樣式、新串流自動靜音與背景開台偵測，並把收藏與設定備份到檔案。' },
        en: { title: 'Settings & Playback: Themes, Island Style, Data Backup - MultiStream Hub', description: 'Set MultiStream Hub\'s theme and language, dynamic island style, auto-mute for new streams and background live detection, then back up favourites and settings to a file.' },
    },
    '/instructions/share': {
        type: 'article',
        'zh-TW': { title: '分享畫布：把多直播組合變成一條連結 - MultiStream Hub', description: '一鍵把目前正在看的多個直播組成連結貼給朋友。認識 /canvas?streams= 的格式、16 路上限，以及為什麼 YouTube 連結會在直播結束後失效。' },
        en: { title: 'Share Your Canvas: Turn a Multi-Stream Line-Up Into One Link - MultiStream Hub', description: 'Copy the multi-stream line-up you are watching into a single link for a friend. Learn the /canvas?streams= format, the 16-stream limit, and why YouTube links stop working once a broadcast ends.' },
    },
    '/instructions/shortcuts': {
        type: 'article',
        'zh-TW': { title: '快捷鍵與劇場模式：鍵盤操作多直播畫布 - MultiStream Hub', description: 'MultiStream Hub 的完整快捷鍵：Ctrl + / 速查表、Ctrl + K 搜尋、Ctrl + M 全部靜音、Alt + 數字切布局，以及游標停在視窗上的 R / M / Delete / F / T 與劇場模式。' },
        en: { title: 'Keyboard Shortcuts & Theater Mode: Drive the Canvas From the Keyboard - MultiStream Hub', description: 'Every MultiStream Hub shortcut: Ctrl + / for the cheat sheet, Ctrl + K to search, Ctrl + M to mute all, Alt + number to switch layouts, plus R / M / Delete / F / T on whichever window you hover — including theater mode.' },
    },
    '/instructions/schedule': {
        type: 'article',
        'zh-TW': { title: '開台週表使用指南：直播狀態、資料來源與限制 - MultiStream Hub', description: '實況主開台週表怎麼用：一鍵多開的實際流程、卡片狀態與 YouTube／Twitch 合併規則、資料多久更新一次，以及哪些直播不會出現。' },
        en: { title: 'Stream Schedule Guide: Live Status, Data Sources and Limits - MultiStream Hub', description: 'How to use the streamer schedule: open several streams in one click, read card statuses and YouTube/Twitch merging, see how often data updates, and learn which streams will not appear.' },
    },
    '/instructions/watch-multiple-twitch-streams': {
        type: 'article',
        'zh-TW': { title: 'Twitch 多開教學：同時觀看多個直播與多視角（免費 MultiTwitch 替代方案） - MultiStream Hub', description: '免費 Twitch 多開、多視窗：把多個直播或選手視角並排同時觀看，輸入頻道名、選布局、聊天室一起看，再把整組分享成一條連結。' },
        en: { title: 'Twitch Multiview: Watch Multiple Streams & POVs at Once (Free MultiTwitch Alternative) - MultiStream Hub', description: 'Free Twitch multiview: watch several Twitch streams or player POVs side by side, keep chat on screen, and share the whole line-up as one link.' },
    },
    '/instructions/watch-multiple-youtube-streams': {
        type: 'article',
        'zh-TW': { title: 'YouTube 多開教學：同時觀看多個 YouTube 直播（免費） - MultiStream Hub', description: '免費同時觀看多個 YouTube 直播：貼上直播網址、和 Twitch 混看、每路獨立音量，並了解 YouTube 嵌入的限制與連結失效規則。' },
        en: { title: 'How to Watch Multiple YouTube Live Streams at Once (Free) - MultiStream Hub', description: 'Watch several YouTube live streams side by side for free: paste stream links, mix in Twitch, give each its own volume, and know the YouTube embed limits.' },
    },
    '/instructions/embed-schedule': {
        type: 'article',
        'zh-TW': { title: '把開台週表嵌進你的網站：Linktree、Notion、部落格教學 - MultiStream Hub', description: '教你把會自動更新的開台週表嵌進 Notion、部落格或自架網站，以及 Linktree、Threads 這類不能嵌入的地方改貼下載的週表圖。' },
        en: { title: 'Embed a VTuber Stream Schedule on Your Site: Linktree, Notion, Blogs - MultiStream Hub', description: 'Embed an auto-updating VTuber stream schedule in Notion, a blog or your own site, and post a downloadable schedule image where embeds are not allowed, like Linktree and Threads.' },
    },
    '/instructions/room-mode': {
        type: 'article',
        'zh-TW': { title: '房間模式與合併聊天室：全螢幕舞台、聲音跟著焦點 - MultiStream Hub', description: '教你用房間模式把畫面全部留給直播：底部指令列與 Ctrl K、舞台與平分切換、聲音跟著焦點，以及把所有 Twitch 聊天室合併成一欄、用 Twitch 帳號發言與使用貼圖。' },
        en: { title: 'Room Mode and Merged Chat: Full-Screen Stage, Audio That Follows Focus - MultiStream Hub', description: 'How to give the whole screen to your streams with room mode: the bottom command bar and Ctrl K, stage and split view, audio that follows focus, and one merged Twitch chat where you can post and use emotes with your Twitch account.' },
    },
    '/instructions/account': {
        type: 'article',
        'zh-TW': { title: '帳號與雲端收藏同步：登入、換裝置、刪除帳號 - MultiStream Hub', description: '登入是選用的。說明用 Twitch、Google 或 Discord 登入後同步哪些資料、怎麼換裝置與換帳號、為什麼同一帳號只能在一個裝置登入，以及我的投稿與刪除帳號。' },
        en: { title: 'Account and Cloud Favorites Sync: Sign In, Switch Devices, Delete Your Account - MultiStream Hub', description: 'Signing in is optional. What syncs after you sign in with Twitch, Google or Discord, how to switch devices and accounts, why one account can be signed in on only one device, plus My submissions and deleting your account.' },
    },
    '/about/creator': {
        'zh-TW': { title: '開發者 宅熊 (HsiungShao) - MultiStream Hub', description: '認識 MultiStream Hub 的獨立開發者宅熊（HsiungShao）：為什麼做這個免費的多直播觀看工具，以及如何聯絡、合作與支持。' },
        en: { title: '宅熊 (HsiungShao), Creator of MultiStream Hub', description: 'Meet 宅熊 (HsiungShao), the independent developer behind MultiStream Hub: why it was built, and how to get in touch, partner or support it.' },
    },
    '/compare': {
        'zh-TW': { title: 'MultiTwitch 替代方案比較：4 款多直播同時觀看工具', description: 'MultiStream Hub、MultiTwitch、TwitchTheater、Multistre.am 四款多直播工具比較：支援平台、同時路數、布局、多聊天室、分享連結、手機版與價格。' },
        en: { title: 'MultiTwitch Alternatives: 4 Multi-Stream Viewers Compared', description: 'MultiStream Hub vs MultiTwitch vs TwitchTheater vs Multistre.am: platforms, stream limits, layouts, multi-chat, share links, mobile support and price, side by side.' },
    },
    '/reports': {
        'zh-TW': { title: '台灣 VTuber 資料報告：開台時段、出道趨勢、訂閱數成長 - MultiStream Hub', description: 'MultiStream Hub 用自家收集的開台紀錄、VTuber 名冊與頻道每日數據寫成的原創資料報告，每篇附資料來源與限制。' },
        en: { title: 'Taiwanese VTuber Data Reports: Streaming Hours, Debuts, Growth - MultiStream Hub', description: 'Original data reports built from MultiStream Hub’s own stream records, VTuber roster and daily channel stats, each with its method and limitations.' },
    },
    '/reports/taiwan-vtuber-debut-trends': {
        type: 'article',
        'zh-TW': { title: '台灣 VTuber 每年出道多少人？1,900 多位出道年表（2017–2026）', description: '1,900 多位台灣 VTuber 的出道統計：每年出道人數、最常出道的月份與星期、各年出道者還在開台的比例、企業勢比例與平台分布。' },
        en: { title: 'Taiwanese VTuber Debuts by Year: 1,900+ Debuts Analyzed (2017–2026)', description: 'Debut statistics for 1,900+ Taiwanese VTubers: debuts per year, the most popular months and weekdays, how many of each debut year still stream, corporate share and platforms.' },
    },
    '/reports/taiwan-vtuber-subscriber-growth': {
        type: 'article',
        'zh-TW': { title: '台灣 VTuber 訂閱數成長統計：3,200 個頻道 8 週數據（2026 年 10–11 月）', description: '3,200 多個台灣 VTuber 頻道 8 週的訂閱數與追隨者變化：成長中位數、頻道規模差異、開台頻率與成長的關係，以及企業勢與個人勢比較。' },
        en: { title: 'Taiwanese VTuber Subscriber Growth: 8 Weeks of Data from 3,200+ Channels (Oct–Nov 2026)', description: 'How 3,200+ Taiwanese VTuber channels grew over 8 weeks: median subscriber and follower change, growth by channel size, streaming frequency and corporate vs independent.' },
    },
    '/reports/taiwan-vtuber-streaming-hours': {
        type: 'article',
        'zh-TW': { title: '台灣 VTuber 幾點開台？3.3 萬場直播時段統計（2026 年 10–11 月）', description: '3.3 萬場台灣 VTuber 直播的開台時段統計：幾點最多人開台、平日與週末差異、一場播多久、企業勢與個人勢比較，以及 Twitch 熱門分類。' },
        en: { title: 'When Do Taiwanese VTubers Stream? 33,000+ Streams Analyzed (Oct–Nov 2026)', description: 'Start times of 33,000+ Taiwanese VTuber live streams: the busiest hours, weekday vs weekend, stream length, corporate vs independent VTubers and top Twitch categories.' },
    },
    '/schedule': {
        'zh-TW': { title: '實況主開台週表：誰正在直播、接下來 7 天誰會開台 - MultiStream Hub', description: '整理 YouTube 待機室與 Twitch 直播中頻道的實況主開台週表，看誰正在開台、未來 7 天的開台時間，勾選幾位一鍵同時觀看。' },
        en: { title: 'Streamer Schedule: Who Is Live and Who Streams Next - MultiStream Hub', description: 'YouTube waiting rooms and live Twitch channels in one streamer schedule: see who is live now and the next 7 days, then watch several together in one click.' },
    },
    '/schedule/submit': {
        'zh-TW': { title: '新增 VTuber 到開台週表 - MultiStream Hub', description: '推薦還沒在週表上的 VTuber：貼上 YouTube 頻道網址，自動帶入名稱與頭像，審核通過後加進實況主開台週表。' },
        en: { title: 'Add a VTuber to the Stream Schedule - MultiStream Hub', description: 'Suggest a VTuber who is not on the schedule yet: paste a YouTube channel link, the name and avatar fill in automatically, and after review they join the streamer schedule.' },
    },
    '/status': {
        'zh-TW': { title: '服務狀態與已知問題 - MultiStream Hub', description: 'MultiStream Hub、Twitch 與 YouTube 目前是否正常？查看即時服務狀態、站方正在處理的已知問題、公告與最近更新。' },
        en: { title: 'Service Status and Known Issues - MultiStream Hub', description: 'Is MultiStream Hub, Twitch or YouTube having problems? See live service status, known issues we are working on, announcements and recent updates.' },
    },
    '/vtubers': {
        'zh-TW': { title: '台灣 VTuber 名錄：依公司與個人勢瀏覽開台週表 - MultiStream Hub', description: '台灣 VTuber 名錄：依公司、團體與個人勢列出最近三個月有開台的 VTuber，點名字看開台時間、直播週表與最近的直播紀錄。' },
        en: { title: 'Taiwanese VTuber Directory: Browse the Stream Schedule by Agency - MultiStream Hub', description: 'A directory of Taiwanese VTubers who streamed in the last three months, grouped by agency, group and independents; open a name for live times, the stream schedule and recent streams.' },
    },
    '/songs': {
        'zh-TW': { title: 'VTuber 歌回播放清單：連續播放歌回裡的每一首歌 - MultiStream Hub', description: '把台灣 VTuber 歌回拆成一首一首的歌：連續播放、隨機與循環、建立自己的歌單，再用一條連結分享給朋友。' },
        en: { title: 'VTuber Karaoke Song Playlist - MultiStream Hub', description: 'Taiwanese VTuber karaoke streams split into individual songs: play them back to back, shuffle or repeat, build your own playlists and share them in one link.' },
    },
    '/songs/submit': {
        'zh-TW': { title: '投稿歌回時間軸 - MultiStream Hub', description: '把 VTuber 歌回的歌曲時間軸投稿到歌回播放清單：貼上影片網址與留言裡的時間軸，自動拆成一首一首，送出就會更新，馬上能連續播放。' },
        en: { title: 'Submit Karaoke Stream Timestamps - MultiStream Hub', description: 'Add song timestamps for a VTuber karaoke stream to the song playlist: paste the video link and the timestamp comment, it splits into songs automatically and goes live as soon as you submit.' },
    },
    '/settings': {
        noindex: true,
        'zh-TW': { title: '設定 - MultiStream Hub', description: '' },
        en: { title: 'Settings - MultiStream Hub', description: '' },
    },
    '/login': {
        noindex: true,
        'zh-TW': { title: '登入 - MultiStream Hub', description: '' },
        en: { title: 'Sign in - MultiStream Hub', description: '' },
    },
    '/admin': {
        noindex: true,
        'zh-TW': { title: 'Admin - MultiStream Hub', description: '' },
        en: { title: 'Admin - MultiStream Hub', description: '' },
    },
};

export const NOT_FOUND_META = {
    'zh-TW': { title: '找不到頁面 - MultiStream Hub', description: '您要找的頁面不存在。' },
    en: { title: 'Page Not Found - MultiStream Hub', description: 'The page you are looking for does not exist.' },
};
