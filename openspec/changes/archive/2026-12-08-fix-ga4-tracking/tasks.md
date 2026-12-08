## 1. 重現

- [x] 1.1 用 GA4 資料確認四個問題的原因（數字在 proposal.md）
- [x] 1.2 寫失敗測試並先 commit：`tests/utils/analyticsHygiene.test.ts`、`tests/utils/webVitals.test.ts`、`tests/features/favorites/FavoritesService.addFavoriteEvent.test.ts`

## 2. 修正

- [x] 2.1 `source` 改 `entry_point`、`schedule_filter_change` 的 `value` 改 `filter_value`（`src/utils/analytics.ts`）
- [x] 2.2 `page_view` 的 `page_path` 只送路徑
- [x] 2.3 閒置超過 30 分鐘：補 `page_view`；離開類事件不送
- [x] 2.6 依 interrogate 的發現修正：閒置時間跨分頁計算、分頁看得到時的 `web_vitals`（LCP）照送、`tracking_disabled` 不補 `page_view`
- [x] 2.4 INP 超過 60 秒不回報（`src/utils/webVitals.ts`；沒有 Scenario，由單元測試涵蓋：瀏覽器裡做不出休眠造成的假數值）
- [x] 2.5 加入收藏成功送 `add_favorite`（`src/features/favorites/FavoritesService.ts`）

## 3. 驗證

- [x] 3.1 verify journey `analytics-reserved-params`：Scenario「從提示切換到新版畫布」
- [x] 3.2 verify journey `analytics-page-path`：Scenario「帶查詢字串的網址」
- [x] 3.3 verify journey `analytics-session-revival`：Scenario「閒置後回來操作」「30 分鐘內離開」「閒置後直接離開」
- [x] 3.4 verify journey `analytics-add-favorite`：Scenario「把畫布上的直播加入收藏」
- [x] 3.5 `run all` 兩種語言、`npm run build`、`npm run test -- --run`
- [x] 3.6 `filter_value` 只有單元測試：週表總覽在第 1 層的假資料下是 404，走不到篩選器
- [x] 3.7 跨分頁、LCP、`tracking_disabled` 只有單元測試（`tests/utils/analyticsHygiene.test.ts`）：harness 的每個分頁是獨立的 browser context，不共用 localStorage

## 4. 文件

- [x] 4.1 `docs/ga4-event-dictionary.md` 改參數名稱
- [x] 4.2 `.claude/skills/verify/features/analytics.md` 與索引
