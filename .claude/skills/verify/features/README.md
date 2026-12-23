# MultiStream Hub 驗證地圖

這個資料夾是驗證使用者看得到的行為時的依據。驅動之前先讀這份索引，再照對應的功能檔做。

## 基準狀態

- 先跑 `node .claude/skills/verify/verify.mjs doctor`，要看到 `DOCTOR OK`。
- 每條 journey 開一個全新的瀏覽器 context：`localStorage` 清空後只放 `app_version`、`cookie_consent=rejected`、`canvas_tour_done`、`canvas_tour_intro_done`（沒有收藏、沒有登入）。
- 後端是假資料：虛構實況主 `mira-demo`（Mira Demo）、Twitch 頻道 `demo_channel`。其他第三方請求全部被擋。寫入類的 API 預設回 403；journey 要驗「寫入成功」的畫面與事件時，用 journey 欄位 `routeState.apiResponses` 指定回應（見 `../SKILL.md`）。
- 視窗 1440×900、深色主題、`prefers-reduced-motion`。
- 預設語言繁中（網址帶 `/zh-TW`）；`--lang=en` 走無前綴網址。journey 可用 `lang` 欄位固定語言（例：驗英文網址的 `share-link-clean-url-en`），那一條不受 `--lang` 影響。
- 假 Supabase 的 auth 預設一直有效（`alive`）；journey 欄位 `authSession: 'kicked' | 'expired'` 宣告起始值，途中用 `ctx.server.authSession = …` 切換。同一個瀏覽器的第二個分頁用 `ctx.sibling()`（共用 localStorage，不再重種起始狀態；`ctx.sibling({ newWindow: true })` 開成另一個視窗，兩邊都是 `visible`）。
- 剪貼簿預設維持瀏覽器預設；journey 宣告 `clipboard: 'allow'`／`'deny'` 時，harness 對該分頁的 browser context 設定權限。
- 不會卡死：動作進行中跳出沒被預期的 `window.prompt`／`alert`／`confirm`，harness 關掉它並讓該步驟失敗（訊息含對話框類型與內容）；每條 journey 有整體逾時（預設 120 秒，journey 欄位 `timeout` 或 `--timeout=<ms>` 可覆寫），逾時記為失敗、照樣寫 `report.json`、繼續下一條。預期會跳對話框的動作用 `ctx.actTakingPrompt`。

## 驅動慣例

- 指令照抄，不要改引號與旗標。
- 選擇器優先用 `data-*`、ARIA role、路由路徑；畫面文字隨語言變，只拿來當觀察結果。
- 一條 journey 從基準狀態開始，不依賴別條留下的狀態。
- 第 1 層寫不進資料庫；需要驗證寫入的 Scenario 改用第 2 層（見 `../SKILL.md`）。

## 證據與略過的回報方式

- 每一步都有截圖，`report.json` 記下觀察到的值、commit 與語言。
- 回報時寫出功能代號、走的入口、證據資料夾。
- 走不到的入口要寫出試過的指令與缺的前提；不能拿另一個入口的結果當作它通過。

## 功能檔的格式

每個檔案以 H1 標題與一段使用者看得到的行為描述開頭，接著固定四個 H2：

1. `Sub-features`：短代號與一行說明。
2. `How to get to it (user POV)`：所有使用者入口。
3. `Driving it with verify.mjs`：以 `Preconditions:` 開頭，每個項目寫出使用者動作、確切指令或 journey 步驟、可觀察結果。
4. `Gotchas`：會浪費時間或讓結果失效的陷阱。

## 功能

- [首頁與導覽](./landing.md)：首頁載入、語言、進入畫布。journey `landing-to-canvas`。
- [畫布](./canvas.md)：貼網址加入直播與聊天室、重新整理後恢復。journey `canvas-add-stream`。
- [分享畫布連結](./share-link.md)：`/canvas?streams=…` 開啟與還原、網址換回乾淨路徑、清單容錯、動態島分享按鈕（剪貼簿與 prompt 退回）。journey `share-link-*`（十五條，28 個 Scenario 的對照表在檔內）。
- [Kick 直播](./kick.md)：貼網址加入、靜音與音量限制、縮放、不遮住播放器、聊天室。journey `kick-*`（十六條，Scenario 對照表在檔內）。
- [開台週表](./schedule.md)：個人頁、嵌入對話框、平台未定場次、後台排程健康卡。journey `schedule-person`、`schedule-platform-tbd-*`、`admin-schedule-health`。
- [GA4 事件](./analytics.md)：參數保留字、`page_path`、閒置後補 `page_view`、加入收藏事件、帳號事件與 `login_state`，以及第二批功能事件（搜尋結果、回報、投稿週表與推薦 VTuber、公告回應、歌回投稿）。journey `analytics-reserved-params`、`analytics-page-path`、`analytics-session-revival`、`analytics-add-favorite`、`account-analytics-login-state`、`account-analytics-login`、`account-analytics-abandoned-login`、`account-analytics-unlink-failed`、`feature-analytics-search`、`feature-analytics-report`、`feature-analytics-contribute`、`feature-analytics-announcement`、`feature-analytics-song-submit`，以及登入被踢／過期的 `logout`：`account-kicked-*`、`account-session-expired`、`account-session-rejected-reload`、`account-other-tab-signout`。
- [帳號與設定](./account.md)：未登入的登入入口、登入頁、登入被其他裝置踢掉或過期的提示、另一個分頁登出。journey `settings-login-entry`、`account-kicked-reload-expired`、`account-kicked-reload`、`account-kicked-return`、`account-kicked-foreground`、`account-session-expired`、`account-session-rejected-reload`、`account-other-tab-signout`、`account-other-tab-signout-switch`、`account-kicked-two-tabs`、`account-kicked-two-windows`。
- [推薦 VTuber 與投稿審核](./contribute.md)：新團體的說明與連結、相近團體、後台核准新團體。journey `contribute-new-group`、`contribute-similar-group`、`contribute-groups-unavailable`、`contribute-new-group-mobile`。
- [週表與歌回互相連結](./schedule-songs.md)：補時間軸的入口、個人頁的「幫忙補資料」、歌回頁的下一場與個人週表、找不到人時的推薦連結。journey `link-*`（十二條）。

還沒有功能檔、也沒有 journey 的主要功能：收藏管理、布局與自訂布局、媒體控制（音量）、合併聊天室、歌回播放清單（`/songs`）的播放與歌單、資料報告（`/reports`）、回報、後台（`/admin`）投稿以外的分頁、手機版版面。碰到這些功能的 change 要先補功能檔與 journey。
