# 開台週表（個人頁）

個人週表頁（`/schedule/<slug>`）顯示一位實況主接下來的場次與過去紀錄，並提供把週表嵌入自己網站的對話框。

## Sub-features

- `schedule-person-load` 顯示實況主名稱與接下來 7 天的場次。
- `schedule-embed-dialog` 「嵌入到我的網站」開啟對話框，內有即時預覽。
- `schedule-index` 週表總覽（`/schedule`）。尚無 journey。
- `schedule-report` 回報資料錯誤、提供週表（投稿）。尚無 journey，寫入要用第 2 層。

## How to get to it (user POV)

- 直接開 `/schedule/<slug>`。
- 導覽列「開台週表」→ 點某位實況主。尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 假資料裡的實況主 slug 是 `mira-demo`、名稱 `Mira Demo`。

- **整條跑。** `node .claude/skills/verify/verify.mjs run schedule-person`。最後一行 `VERIFY PASS（1/1）`。
- **載入。** 開 `/schedule/mira-demo`。`h1` 文字是 `Mira Demo`。
- **嵌入入口。** 頁面上有一顆內含 `svg[class*="code"]` 的 `button`。
- **開對話框。** 點那顆按鈕。`[role=dialog] iframe` 的內文超過 20 個字，開頭是 `Mira Demo`。
- **找選擇器。** `node .claude/skills/verify/verify.mjs probe schedule/mira-demo`。

## Gotchas

- 場次是假資料，每次以「今天」為基準產生；不要比對固定日期。
- 嵌入預覽由 `functions/embed/schedule/[slug].js` 在 Node 端用假資料算出來，所以這條也會執行到那支 Function 的程式；但 `/embed/schedule/<slug>/card`（圖片）另有路徑，這條沒走。
- `/api/songs/catalog` 在假後端回 404，頁面上與歌單有關的區塊不會出現。
- 排程產生的真實週表資料（`streams`、快照）本機沒有；要看真實資料量下的版面只能在預覽站人工看，不能自動化寫入。
