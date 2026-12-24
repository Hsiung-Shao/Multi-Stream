const faq = {
    'tipLabel': '提示',
    'title': '常見問題（FAQ）',
    'header_title': '常見問題與疑難排解',
    'header_subtitle': '播放問題、效能調校與資料儲存的常見疑問，都在這裡找到解答。',

    'cat_compat': '播放與相容性',
    'cat_compat_blurb': '瀏覽器、平台與播放相關的疑難排解。',
    'cat_usage': '效能與資料',
    'cat_usage_blurb': '效能調校、資料儲存與布局占位的常見疑問。',

    'items.brave_twitch.title': 'Brave 瀏覽器 Twitch 無法播放',
    'items.brave_twitch.content': '由於 Brave 瀏覽器的隱私保護機制，Twitch 的反機器人系統（Kasada）會偵測到 Brave 的瀏覽器標識並拒絕請求，導致 Twitch 串流無法正常播放（畫面卡住或顯示錯誤）。此問題可透過安裝 ModHeader 擴充功能，覆寫瀏覽器標識來解決。',
    'items.brave_twitch.install_btn': '安裝 ModHeader 擴充功能',
    'items.brave_twitch.download_btn': '下載設定檔（twitch.json）',
    'items.brave_twitch.step0': '在瀏覽器的擴充功能列表中找到已安裝的 ModHeader 套件',
    'items.brave_twitch.step1': '開啟 ModHeader，點擊右上方的選單按鈕（三個點圖示）',
    'items.brave_twitch.step2': '在選單中找到並點擊「Import profile」',
    'items.brave_twitch.step3': '點擊「Load file」按鈕，選擇剛剛下載的 twitch.json 設定檔匯入',
    'items.brave_twitch.tip': '匯入完成後，重新整理 Twitch 頁面即可正常播放。此設定僅影響 Twitch 相關請求的瀏覽器標識，不會影響其他網站的正常使用。',

    'items.youtube_playback.title': '為什麼 YouTube 影片無法播放？',
    'items.youtube_playback.content': '部分 YouTube 影片或直播可能被創作者設定為「不允許嵌入播放」，這類內容無法在第三方平台播放。',

    'items.platform_support.title': '支援哪些平台？',
    'items.platform_support.content': '支援 Twitch、YouTube 與 Kick 直播。Twitch 與 YouTube 功能完整；Kick 可以貼頻道網址觀看和閱讀聊天室，部分功能有限制，請看「Kick 直播有哪些限制？」。',

    'items.kick.title': 'Kick 直播有哪些限制？',
    'items.kick.content': 'Kick 的播放器不讓其他網站控制，所以有幾件事和 Twitch、YouTube 不同：\n• 加入方式：貼上頻道網址，例如 kick.com/頻道名。只輸入名稱會當成 Twitch 頻道；錄影與剪輯不支援。\n• 音量：請在 Kick 播放器裡調整，本站的音量推桿與總音量調不到它。\n• 靜音：媒體控制裡不會列出 Kick，請直接在 Kick 播放器裡按靜音。「全部靜音」、總音量調到 0，以及游標停在視窗上按 M 也能讓它靜音，但播放器會重新載入，約中斷 2 秒。你在 Kick 播放器裡按過靜音或開過聲音，本站不會知道，所以 M 有時要按兩次。\n• 聊天室：可以閱讀；要發言請按「另開聊天視窗」，在新視窗登入 Kick。\n• 收藏與開台偵測目前不支援 Kick。',

    'items.live_detection.title': '開台檢測方式',
    'items.live_detection.content': '系統會在進站、進入畫布以及之後每 25 分鐘，自動檢查你收藏的 Twitch 與 YouTube 頻道是否正在直播；在設定裡打開「背景自動偵測直播狀態」則改成每 5 分鐘一次。偵測到開台時，收藏管理的清單會顯示綠點；動態島的收藏面板則標紅點，有取得到時一併顯示觀看人數。YouTube 頻道有節流，開台後最慢可能 15 分鐘以上才會亮起。',

    'items.performance.title': '如何改善效能問題？',
    'items.performance.content': '同時播放多個高畫質直播會消耗大量 CPU 與網路頻寬。本站沒有統一的畫質設定，請用各播放器自己的齒輪選單降低畫質，或減少同時播放的數量；同時播放 2 路以上 YouTube 時，可以按提醒上的「暫停其他 YouTube 串流」。分頁在背景超過 30 秒時，Twitch 會自動降到最低畫質。按 F3 可以開啟效能面板觀察幀數與記憶體。',

    'items.data_saved.title': '我的設定會被保存嗎？',
    'items.data_saved.content': '收藏、收藏分類、標籤、設定與自訂布局會儲存在你的瀏覽器裡，下次訪問時仍在。正在觀看的畫布則不會永久保存：重新整理後畫布會清空，10 分鐘內回來會詢問是否恢復上次的觀看畫面。要換裝置，可以登入帳號，讓收藏、分類與標籤同步到雲端（設定與自訂布局不會同步）；也可以到「收藏管理 → 設定 → 匯入與備份」匯出備份檔，把全部資料搬過去（備份檔也包含自訂布局）。',
    'items.login_optional.title': '一定要登入嗎？',
    'items.login_optional.content': '不用。不登入也能使用全部觀看功能，收藏與設定只存在這個瀏覽器。登入（Twitch、Google 或 Discord）只多了三件事：收藏、分類與標籤跨裝置同步、在合併聊天室用 Twitch 帳號發言，以及「我的投稿」。詳見教學〈帳號與雲端收藏同步〉。',
    'items.cloud_vs_backup.title': '雲端同步和備份檔有什麼不同？',
    'items.cloud_vs_backup.content': '雲端同步要登入，會自動進行，只含收藏、分類與標籤。備份檔要手動下載與匯入，範圍比較大（也含設定、自訂布局與歌單），匯入時會覆蓋那台裝置上的現有資料（歌單例外，只會併入）。兩者可以並用：登入中匯入備份不會刪除雲端收藏，雲端有、備份裡沒有的收藏，會在下次同步後回到這台裝置。',
    'items.signed_out.title': '為什麼我被登出了？',
    'items.signed_out.content': '同一個帳號同時只能在一個裝置登入。在新裝置登入時，其他裝置會被登出；被登出的那台切回分頁後，帳號區會顯示「你的帳號已在其他裝置登入，這台已登出」。收藏仍留在這台的瀏覽器，重新登入就會繼續同步。',
    'items.two_factor.title': '怎麼保護帳號？手機遺失怎麼辦？',
    'items.two_factor.content': '到「設定 → 帳號」啟用兩步驟驗證：用驗證器 App 掃描 QR code、輸入 6 位數字，再把只顯示一次的 8 組備援碼存好。之後每次登入都要輸入驗證碼才算完成；不登入也能看直播。手機遺失時，在登入頁選「拿不到驗證碼？改用備援碼」，一組就能解除兩步驟驗證，之後再重新啟用。備援碼也遺失的話，無法自動解除，請來信聯絡。',

    'items.empty_window.title': '空白視窗的用法',
    'items.empty_window.content': '在動態島按「+」，選「新增組合」（串流＋聊天室）、「新增串流視窗」或「新增聊天室視窗」，畫布上會多出空白視窗，可以先佔位規劃排版。空白的串流視窗裡有搜尋框，也能從下拉選單挑一個正在直播的收藏頻道；空白的聊天室視窗則從畫布上的直播挑一路顯示聊天室。',

    'items.youtube_search.title': '為什麼有些 YouTube 頻道搜尋不到？',
    'items.youtube_search.content': '動態島搜尋框的 YouTube 頻道搜尋，是從本站已收錄的頻道名單中比對，並不是即時搜尋整個 YouTube。若搜尋不到，通常代表該頻道尚未被本站收錄，可以到開台週表推薦新增。選了搜尋結果後，系統會先檢查該頻道是否正在直播：正在直播就直接加入畫布，沒有直播則加入收藏，等開台後再從收藏清單載入。',
    'items.youtube_search.tip': '若想看的頻道一直搜尋不到，歡迎到 Discord 回報，我們會將它補進收錄名單。',
    'items.cookie_window.title': '為什麼我看到的是 Google 的 Cookie 視窗？',
    'items.cookie_window.content': '在歐洲經濟區、英國與瑞士，詢問 Cookie 同意的是 Google 提供的同意工具，不是本站自己的橫幅；其他地區則是本站的橫幅。所在地區由 Cloudflare 依你的 IP 位址判斷，本站不保存。兩種視窗決定的是同一件事：要不要啟用 Google Analytics 與廣告 Cookie，拒絕也不影響觀看功能。之後想改，到「設定 → 匯入與備份」按「管理 Cookie 選項」，就會重新打開 Google 的同意工具。詳見隱私權政策第 5.5 節。',
    'items.songs.title': '歌回播放清單是什麼？',
    'items.songs.content': '歌回播放清單（/songs）把台灣 VTuber 歌回裡的歌一首一首拆開，可以挑歌連續播放、建立自己的歌單，再用一條連結分享給朋友。影片用 YouTube 官方嵌入播放器播放，不用登入；自己建的歌單存在這個瀏覽器裡，備份檔也會一起帶走。知道某場歌回每首歌的時間，可以到 /songs/submit 投稿。',
    'items.reports.title': '資料報告是什麼？',
    'items.reports.content': '資料報告（/reports）是用本站開台週表自己收集的資料寫成的原創分析，例如台灣 VTuber 幾點開台、每年出道多少人、頻道成長有多快。每篇都寫明資料期間、資料從哪裡來，以及有哪些限制。報告內文目前只有繁體中文與英文。',
  // —— i18n 修補：design 改版新增 key，各語言在地化 ——
  'cat_all': '全部',
  'support_eyebrow': '支援',
  'search_placeholder': '搜尋問題，例如「Brave」、「效能」、「YouTube」…',
  'search_found': '找到 {{count}} 則符合「{{query}}」的問題',
  'search_none': '沒有符合「{{query}}」的問題',
  'empty_title': '找不到相關問題',
  'empty_desc': '換個關鍵字試試，或直接到 Discord 問我們。',
  'cta_title': '還是沒找到答案？',
  'cta_desc': '加入 Discord 社群問我們，我們很樂意幫忙。',
  'cta_discord': '加入 Discord',
  'foot_home': '首頁',
  'foot_about': '關於',
  'foot_privacy': '隱私權政策',
    'search_clear': '清除搜尋',
};

export default faq;
