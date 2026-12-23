## Why

每日排程讀週表圖後，每週約有 45～68 筆要人工審核。審核幾乎沒有改善結果：核准的 432 筆只有 12 筆被動過，而且都是刪列，沒有一筆改日期或時間；等審核卻讓 226 場過期沒上架。

真正的錯誤在別處。圖上看不出平台的場次占 76%，程式一律寫成 YouTube，其中有兩個平台的人有 47% 其實在 Twitch 開。實況主改時間後，舊時間會和待機室並列成兩場。來源停擺時也沒有人知道（X 停了 11 天）。

數據與查法見共享筆記 `週表抓取免審核-現況與方案.md`。

## What Changes

- 排程讀到的週表不再進後台待審。看得準的直接上架，看不準的降為「時間未定」或略過，不丟給使用者。
- 信心低的週表，以及隨機一成的週表，由另一個模型在看不到第一次答案的情況下重讀，兩次一致才採用。
- 新增「平台未定」：圖上看不出平台的場次照樣收錄，不再當成 YouTube。
- 同一天只有一場預告和一場真實場次、相差 3 小時內時，併成一場並以真實場次為準。
- 每一輪有批次編號，可以整批復原。每篇貼文的寫入改成單一交易。
- 新週表標成休息的日子，會撤掉舊週表在那天的場次。
- 排程沒跑、來源停擺或品質異常時，後台顯示紅燈並推播一次。

不做：

- 網友投稿的週表維持人工審核。
- 投稿表單的「平台可不填」併到「週表與歌回融合」那一案。
- 用過去的開台習慣猜平台。實測只有約 79% 正確。
- 回填已上架的舊場次。週表一週就輪替完。

## Capabilities

### New Capabilities

- `schedule-post-publishing`：週表貼文從讀圖結果到上架的規則、復原與異常通知。
- `schedule-platform-undecided`：平台未定場次的顯示、篩選、觀看與開台後的合併。

### Modified Capabilities

（無）

## Impact

- 資料庫：一支 migration。`streams` 加 `platform_tbd`；`schedule_community_posts` 加批次與被取代場次的紀錄；新增批次表與寫入、復原、健康檢查三支函式；改合併、快照與團體嵌入函式。
- 排程腳本：`scripts/schedule-posts/`，以及排程任務 `schedule-posts-vision` 的說明文字。
- Edge Functions：`_shared/snapshot.ts`、`types.ts`、`sweep.ts` 改動後，schedule-light、schedule-heavy、schedule-live 三支都要重新部署。
- 前端與 Pages Functions：週表卡片、篩選、個人週表頁、嵌入小工具、後台總覽。五種語言補文案。
- 備份與回復：套 migration 前先備份 `streams` 與 `schedule_community_posts`。新欄位有預設值，舊版前端與舊版腳本不受影響。回復步驟寫在 migration 檔頭。
