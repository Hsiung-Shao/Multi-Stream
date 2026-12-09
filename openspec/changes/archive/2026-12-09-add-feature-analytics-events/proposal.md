## Why

投稿 VTuber、投稿週表、資料回報、歌回投稿、歌回播放、公告投票與問卷都沒有 GA4 事件，報表看不出這些功能有沒有人用。`view_search_results` 在搜尋框合併成 `useStreamSearch` 時掉了：`track.viewSearchResults` 還在，但沒有任何地方呼叫，事件字典卻還標成已實作。

## What Changes

- 推薦 VTuber 或投稿週表，伺服器收下後送 `contribute_submit`（`kind`：vtuber／schedule）。
- 資料回報送出成功送 `report_submit`（`kind`：vtuber_info／stream／roster／missing_vtuber）。
- 歌回時間軸投稿成功送 `song_submit`（`kind`：new／revision；`song_count`：這次送出的片段數）。
- 一首歌聽滿計次門檻送 `song_play`。規則和站上的播放次數相同：聽滿 30 秒或片段一半，同一首 30 分鐘內只算一次。
- 公告的投票或問卷送出成功送 `announcement_respond`（`kind`：poll／survey）。伺服器回「已經回應過」、後台預覽都不送。
- 「加入直播」搜尋框出現搜尋結果時送 `view_search_results`（`search_term`、`result_count`、`platform`）。貼網址不算搜尋；查詢字長得像 Email（`@` 前面有字）或含斜線不送；搜尋沒查成不送；同一個搜尋框連續對同一組查詢字與平台只送一次。

送出失敗都不送事件。除了 `search_term`，事件不帶使用者填寫的任何內容（名稱、說明、聯絡方式、問卷回答、網址）。

不做：

- 送出失敗的事件。失敗原因在伺服器日誌裡。
- 意見回饋（`src/features/feedback/`）的事件。
- 歌回頁與週表頁自己的篩選搜尋。它們是本機篩選，不是「加入直播」搜尋。
- `song_play` 不帶歌曲代碼。每首歌的播放次數伺服器已經在算。
- `apply_custom`、`change_layout` 等字典裡標「待補」的舊事件。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `analytics-events`: 新增投稿、回報、歌回、公告回應與搜尋結果事件的規則。

## Impact

- `src/utils/analytics.ts`：新增 `track.contributeSubmit`、`reportSubmit`、`songSubmit`、`songPlay`、`announcementRespond`；`viewSearchResults` 多一個 `platform`。
- `src/features/contribute/api.ts`、`src/features/songs/submitApi.ts`、`src/features/announcements/api.ts`：送出成功後送事件。`submitAnnouncementResponse` 的輸入多一個 `kind`（只用在事件，不送給伺服器）。
- `src/features/songs/playReporter.ts`：`record` 回傳這次有沒有記到；`src/features/songs/hooks/usePlayReporter.ts` 記到時送 `song_play`。
- `src/components/Navigation/useStreamSearch.ts`：結果回來時送 `view_search_results`。
- GA4 後台：註冊事件範圍維度 `kind`，自訂指標 `result_count`（`search_term` 是 GA4 內建維度，`platform`、`song_count` 已註冊）。
- `docs/ga4-event-dictionary.md`、`.claude/skills/verify/`。
