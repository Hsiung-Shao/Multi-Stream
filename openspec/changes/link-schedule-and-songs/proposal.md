## Why

週表與歌回是同一批 VTuber 的資料，但兩邊幾乎不相通。2026-12-22 查正式庫：近 30 天結束、標題像歌回的 YouTube 場次有 968 場，只有 23 場有時間軸；缺時間軸的場次旁邊沒有投稿入口，使用者要自己找到 `/songs/submit`、再貼一次網址。`/songs` 的 VTuber 頁也沒有連回個人週表。

四種投稿用了「新增、推薦、提供、投稿」四種說法，有的要審核、有的立即生效，畫面上沒有說明。

## What Changes

投稿：

- 結束的 YouTube 歌回沒有時間軸時，週表「剛結束」與個人頁顯示「補時間軸」，點了進投稿頁並帶入影片。
- 個人頁左欄把提供週表、補歌回時間軸、回報資料錯誤放在同一個「幫忙補資料」區塊，並寫明審核後上架或立即生效。
- 歌回投稿頁搜尋不到 VTuber、`/songs` 搜尋沒有結果時，提供推薦 VTuber 的入口並帶入名字。
- 統一說法：推薦 VTuber、提供週表、補歌回時間軸、回報資料錯誤。三個投稿共用同一種成功畫面，選填欄位名稱一致。

呈現：

- `/songs` 的 VTuber 頁顯示直播中或下一場歌回（沒有歌回就顯示下一場開台），連到個人週表，並列出還沒有時間軸的歌回。
- 個人頁的歌回區列出還沒有時間軸的歌回。
- `/songs` 的單場頁可以進到這位 VTuber 的歌回頁與個人週表。

不做：

- 單一投稿入口 `/submit`、週表「只看歌回」篩選、個人頁分頁（方案 B），以及把 `/songs` 併進週表（方案 C）。
- Twitch 歌回的時間軸。資料表只收 YouTube 影片 id。
- 投稿週表時平台可以不填，以及週表抓取免審核。由另一項工作處理。
- 改網址、SEO 標題與描述、資料庫、投稿 API 與欄位上限。

## Capabilities

### New Capabilities

- `schedule-songs-links`：週表與歌回互相連結、缺時間軸時的補資料入口、投稿的一致說明。

### Modified Capabilities

（無）

## Impact

- 前端：`src/features/schedule/`（場次列、看板、個人資料查詢）、`src/features/songs/`（VTuber 頁、單場頁、目錄、VTuber 選擇器）、`src/features/contribute/`、`SchedulePersonPage`、`SongsSubmitPage`、`ScheduleSubmitPage`。
- 文案：`schedule`、`songs`、`tutorial` 五種語言。
- 查詢：`/songs` 的 VTuber 頁多一個公開唯讀查詢（一次取回個人頁網址與場次，快取 5 分鐘）；單場頁沿用既有的 VTuber 名稱查詢，多取一欄。
- 資料庫、後端、部署：沒有 migration，也沒有手動步驟。回復方式是 revert commit。
