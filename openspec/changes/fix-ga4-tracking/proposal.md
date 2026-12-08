## Why

2026-12-08 檢查 GA4（資源 515448179，近 28 天）量到四個讓報表失真的問題，都出在網站送出的事件，不在 GA4 後台：

- 事件參數叫 `source`，GA4 把它當成流量來源。29 個工作階段的來源變成 `settings / (not set)`、`prompt / (not set)`，自訂維度 `source` 也混進 google、bing 這些真正的來源。
- `page_view` 的 `page_path` 帶查詢字串，GA4 又從 `page_location` 接一次，報表的網頁路徑變成 `/?hl=en-US?hl=en-US`。
- 約 1930 個工作階段裡有 649 個到達網頁是 `(not set)`、瀏覽數 0。這些工作階段裡有 435 個含 `session_resume`、233 個含 `stream_heartbeat`、127 個含 `session_end`：分頁放在背景或電腦休眠超過 30 分鐘後，GA4 把下一個事件算成新的工作階段，而那個工作階段沒有 `page_view`。
- `web_vitals` 的 INP 出現 237,521,872 與 117,860,816 毫秒（同一個搜尋輸入框），評為 poor 的 INP 平均被拉到 2,141,936 毫秒。其餘 poor 的 INP 最大約 15 秒。

另外，加入收藏沒有任何事件：`track.addFavorite` 有定義，沒有地方呼叫。

## What Changes

- 事件參數改名：`source` 改成 `entry_point`（`canvas_shell_switch`、`schedule_watch`、`song_playlist_create`、`batch_import`、`tracking_disabled`），`schedule_filter_change` 的 `value` 改成 `filter_value`。**BREAKING（報表）**：GA4 後台要另外註冊新的自訂維度，舊維度 `source` 的歷史資料不會搬過去。
- `page_view` 的 `page_path` 只送路徑。
- 距離上一個事件超過 30 分鐘時，先補一個 `page_view` 再送事件；只在離開分頁時才送的事件（`session_pause`、`session_end`、分頁隱藏時回報的 `web_vitals`）這時不送。「上一個事件」跨分頁計算（時間記在 localStorage 的 `ga_last_event_at`，只有送得出事件時才寫）。
- INP 超過 60 秒視為假數值，GA4 與匿名回報（`/api/vitals`）都不送。
- 加入收藏成功時送 `add_favorite`，只帶 `platform`。批次匯入與 Twitch 匯入每加入一筆也會送一次。

不做：搜尋事件（`view_search_results`）。搜尋框是邊打邊查，要先決定什麼算一次搜尋、要不要送使用者打的字，這次不處理。

## Capabilities

### New Capabilities

- `analytics-events`: 網站送給 GA4 的事件要遵守的規則：參數名稱、`page_view` 的內容、閒置後的工作階段、加入收藏事件。

### Modified Capabilities

（無）

## Impact

- `src/utils/analytics.ts`、`src/utils/webVitals.ts`、`src/features/favorites/FavoritesService.ts`。`track.*` 的函式簽名只有 `addFavorite` 少一個參數（原本沒有呼叫端）。
- GA4 後台：註冊 `entry_point`、`filter_value` 等自訂維度（另外處理，不在程式內）。
- 新增 localStorage key `ga_last_event_at`（上一個 GA 事件的時間）。使用者關閉追蹤時連同 GA 的 cookie 一起刪掉。沒列進 `versionCheck` 的保留清單：發版時被清掉只會讓下一個事件不補 `page_view`。
- 補 `page_view` 的判斷只看網站自己送的事件。GA4 加強型評估自己送的事件（例如背景分頁裡 YouTube 播放器的 `video_progress`）也會延長工作階段，這時使用者回來會多一個 `page_view`。
- `docs/ga4-event-dictionary.md` 跟著改參數名稱。
