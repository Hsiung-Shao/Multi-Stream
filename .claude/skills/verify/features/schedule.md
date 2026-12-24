# 開台週表

週表頁（`/schedule`）列出大家的場次；個人週表頁（`/schedule/<slug>`）顯示一位實況主接下來的場次與過去紀錄，並提供把週表嵌入自己網站的對話框。週表圖看不出直播平台的場次顯示「平台未定」（規格 `schedule-platform-undecided`）。

## Sub-features

- `schedule-person-load` 顯示實況主名稱與接下來 7 天的場次。
- `schedule-embed-dialog` 「嵌入到我的網站」開啟對話框，內有即時預覽。
- `schedule-index` 週表總覽（`/schedule`）。只有平台未定相關的部分有 journey。
- `schedule-platform-tbd` 平台未定：灰色標籤、頭像沒有色點；兩個平台都有要先選、只有一個直接開；平台篩選；個人頁、嵌入小工具、畫布首頁同樣寫未定；開台後併成一場。
- `schedule-health` 後台總覽的「每日週表排程」健康卡（正常／異常／未知）。
- `schedule-report` 回報資料錯誤、提供週表（投稿）。尚無 journey，寫入要用第 2 層。

## How to get to it (user POV)

- 直接開 `/schedule/<slug>`。
- 導覽列「開台週表」→ 點某位實況主。尚無 journey。
- 平台未定：`/schedule`（預設「簡潔」時段檢視，點頭像勾選；切「詳細」才有整列觀看與開原站）、`/schedule/<slug>`、`/embed/schedule/<slug>`、空的 `/canvas`「即將開台」。
- 健康卡：`/admin`（管理者登入且通過兩步驟驗證）→ 總覽。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 假資料裡的實況主 slug 是 `mira-demo`、名稱 `Mira Demo`。

- **整條跑。** `node .claude/skills/verify/verify.mjs run schedule-person`。最後一行 `VERIFY PASS（1/1）`。
- **載入。** 開 `/schedule/mira-demo`。`h1` 文字是 `Mira Demo`。
- **嵌入入口。** 頁面上有一顆內含 `svg[class*="code"]` 的 `button`。
- **開對話框。** 點那顆按鈕。`[role=dialog] iframe` 的內文超過 20 個字，開頭是 `Mira Demo`。
- **找選擇器。** `node .claude/skills/verify/verify.mjs probe schedule/mira-demo`。

- **平台未定（週表頁）。** `run schedule-platform-tbd-board`。快照由 `demoTbdSnapshot()` 經 `apiResponses` 回給 `/api/schedule/snapshot`：明天三場（兩個平台的未定、只有 YouTube 的未定、一般待機室）。步驟標籤的 `[Scenario: …]` 對應規格的 Scenario。
- **手機寬度。** `run schedule-platform-tbd-mobile`（375×812）。檢查沒有橫向捲動、標籤沒有被截掉、選單在畫面內；英文標籤較長，改版型要跑 `--lang=en`。
- **個人頁、嵌入、開台後。** `run schedule-platform-tbd-person`。`routeState.platformTbd = { twitch, merged }` 決定假資料：`merged: true` 會放一場 Twitch 直播和併進它的週表貼文。
- **畫布首頁。** `run schedule-platform-tbd-canvas-home`。
- **健康卡。** `run admin-schedule-health`。用 `fakeSession(lang, { aal: 'aal2' })` 種登入，改 `server.apiResponses` 換三種狀態。後台只有繁中，journey 固定 `lang: 'zh-TW'`。

## Gotchas

- 只有社群週表／投稿的 YouTube 場次沒有影片網址：畫布不收頻道網址，點下去是開新分頁到頻道。journey 用替身接住 `window.open`，沒有驗到真的開出分頁（彈出視窗阻擋要在真瀏覽器看）。
- 小時群組的外層 `li` 也包含整列，斷言要取沒有子 `li` 的那一層，否則同一列會算兩次。
- 嵌入端點沒有語言前綴：用 `ctx.base`，不要用 `ctx.url()`（繁中會多出 `/zh-TW` 變成 404）。
- 「開台後併成一場」在週表頁由快照端（`supabase/functions/_shared/snapshot.ts`）處理，journey 只驗得到個人頁那一側。

- 場次是假資料，每次以「今天」為基準產生；不要比對固定日期。
- 嵌入預覽由 `functions/embed/schedule/[slug].js` 在 Node 端用假資料算出來，所以這條也會執行到那支 Function 的程式；但 `/embed/schedule/<slug>/card`（圖片）另有路徑，這條沒走。
- `/api/songs/catalog` 在假後端回 404，頁面上與歌單有關的區塊不會出現。
- 排程產生的真實週表資料（`streams`、快照）本機沒有；要看真實資料量下的版面只能在預覽站人工看，不能自動化寫入。
