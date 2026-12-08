# GA4 事件

網站送給 GA4 的事件。使用者看不到事件本身，看得到的是 GA4 報表：流量來源、網頁路徑、到達網頁。本機與預覽站是 mock 模式，事件不會送出，改印在 console（`[GA4 Mock] event <名稱> {參數}`），journey 從這裡讀。

## Sub-features

- `analytics-reserved-params` 事件參數不撞 GA4 保留字（`source` 改放 `entry_point`）。
- `analytics-page-path` `page_view` 的 `page_path` 不含查詢字串。
- `analytics-session-revival` 閒置超過 30 分鐘後補 `page_view`；離開類事件不送。
- `analytics-add-favorite` 加入收藏送 `add_favorite`。
- `analytics-filter-value` 週表篩選的值放 `filter_value`。尚無 journey（見 Gotchas）。
- `analytics-inp-guard` INP 超過 60 秒不回報。尚無 journey（見 Gotchas）。
- `analytics-multi-tab` 閒置時間跨分頁計算（別的分頁有事件就不算閒置）。尚無 journey（見 Gotchas）。

## How to get to it (user POV)

- 畫布（`/canvas`）右上角的「試試新版畫布」提示，按切換。
- 直接開帶查詢字串的網址。
- 在畫布加入直播後按動態島的「分享畫布」（`[data-island-fn="share"]`）或一鍵收藏（`[data-island-fn="save"]`）。
- 整頁離開（換到別的網址、關分頁）。
- 設定頁的外觀切換畫布外殼（`entry_point: settings`）。尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（`cookie_consent=rejected` 不影響：本機是 mock 模式，照樣印事件）。

- **整組跑。** `node .claude/skills/verify/verify.mjs run analytics-reserved-params analytics-page-path analytics-session-revival analytics-add-favorite`。最後一行 `VERIFY PASS（4/4）`。
- **保留字。** 開 `/canvas`，按 `[role=dialog][aria-labelledby=room-prompt-title] button:last-of-type`。console 有 `canvas_shell_switch {"from":"original","to":"room","entry_point":"prompt"}`，所有事件都沒有 `"source":`。
- **page_path。** 開 `/canvas?streams=bad&utm_source=verify`。第一個 `page_view` 的 `page_path` 是 `/zh-TW/canvas`（英文是 `/canvas`），`page_location` 帶 `utm_source=verify`。
- **閒置後回來。** 加入 `demo_channel`，用 `advanceClock(page, 31)` 把 `Date.now` 往後撥 31 分鐘，按分享。`copy_link` 之前多一個 `page_view`。
- **離開。** `recordLeaveLog(page)` 之後整頁換到 `/`，`leaveLog(page)` 含 `session_end`。再撥 62 分鐘、換到 `/faq`，`leaveLog` 是空的。
- **加入收藏。** 加入 `demo_channel`，按 `[data-island-fn="save"]`。console 有 `add_favorite {"platform":"twitch"}`。

## Gotchas

- 30 分鐘是用改寫 `Date.now` 模擬的，不是真的等。換頁後改寫失效，要重撥。上一個事件的時間記在 localStorage（`ga_last_event_at`），是撥快時記的，所以換頁後要撥得比上一次多 31 分鐘（31 → 62）。
- `ctx.fresh()` 開的分頁是獨立的 browser context，不共用 localStorage，做不出「同一個瀏覽器的兩個分頁」；跨分頁只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- 離開頁面那一刻印的 console 進不了 `page.consoleLines`（CDP 來不及送），要用 `recordLeaveLog`／`leaveLog` 經 sessionStorage 讀。
- 離開畫布時除了 `session_end` 還會有 `session_pause` 與兩個 `web_vitals`（CLS、INP 在分頁轉到背景時回報）。
- 週表總覽（`/schedule`）在第 1 層的假資料下是 404，走不到篩選器，`filter_value` 只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- INP 的假數值來自電腦休眠，瀏覽器裡做不出來，只有單元測試（`tests/utils/webVitals.test.ts`、`tests/utils/webVitalsBeacon.test.ts`）。
- GA4 實際怎麼歸類工作階段只能在正式站的報表看，這裡驗的是網站送出什麼。
