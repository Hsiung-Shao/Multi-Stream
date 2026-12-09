## 1. 測試

- [x] 1.1 寫失敗測試並先 commit：`tests/features/featureAnalytics.test.ts`（投稿、回報、歌回投稿、公告回應在成功與失敗時送不送事件）、`tests/features/songs/playReporter.test.ts`（`record` 回傳值）、`tests/features/songs/usePlayReporter.test.tsx`（`song_play`）、`tests/components/useStreamSearchAnalytics.test.tsx`（`view_search_results`）、`tests/utils/analyticsHygiene.test.ts`（新 helper 的參數）

## 2. 實作

- [x] 2.1 `src/utils/analytics.ts`：`track.contributeSubmit`、`reportSubmit`、`songSubmit`、`songPlay`、`announcementRespond`；`viewSearchResults` 加 `platform`
- [x] 2.2 `src/features/contribute/api.ts`、`src/features/songs/submitApi.ts`、`src/features/announcements/api.ts`（含兩個呼叫端傳 `kind`）：成功後送事件
- [x] 2.3 `src/features/songs/playReporter.ts`、`src/features/songs/hooks/usePlayReporter.ts`：記到播放時送 `song_play`
- [x] 2.4 `src/components/Navigation/useStreamSearch.ts`：結果回來時送 `view_search_results`

## 3. 驗證

- [x] 3.1 verify journey `feature-analytics-search`：Scenario「搜尋有結果」「搜尋沒有結果」「貼網址」「查詢字像 Email」「Email 打到一半」「搜尋沒查成」「結果回來時搜尋框已經不在」「同一個查詢字再按 Enter」
- [x] 3.2 verify journey `feature-analytics-report`：Scenario「回報送出成功」「回報被伺服器拒絕」
- [x] 3.3 verify journey `feature-analytics-contribute`：Scenario「投稿週表成功」「推薦 VTuber 成功」
- [x] 3.4 verify journey `feature-analytics-announcement`：Scenario「投票成功」「已經投過」「問卷送出成功」
- [x] 3.5 歌回的 Scenario（「修正既有歌回」「歌回投稿中途取消」「聽滿門檻」「30 分鐘內重聽同一首」）：第 1 層做得出來就加 journey，做不出來在 `features/analytics.md` 的 Gotchas 寫明原因與對應的單元測試
- [x] 3.6 `/interrogate`、`/deslop`
- [x] 3.7 `run all` 兩種語言、`npm run build`、`npm run test -- --run`

## 4. 文件

- [x] 4.1 `docs/ga4-event-dictionary.md`：新事件、修正 `view_search_results` 的程式碼位置
- [x] 4.2 `.claude/skills/verify/features/analytics.md`
