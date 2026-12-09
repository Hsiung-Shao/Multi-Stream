# GA4 事件

網站送給 GA4 的事件。使用者看不到事件本身，看得到的是 GA4 報表：流量來源、網頁路徑、到達網頁。本機與預覽站是 mock 模式，事件不會送出，改印在 console（`[GA4 Mock] event <名稱> {參數}`），journey 從這裡讀。

## Sub-features

- `analytics-reserved-params` 事件參數不撞 GA4 保留字（`source` 改放 `entry_point`）。
- `analytics-page-path` `page_view` 的 `page_path` 不含查詢字串。
- `analytics-session-revival` 閒置超過 30 分鐘後補 `page_view`；離開類事件不送。
- `analytics-add-favorite` 加入收藏送 `add_favorite`。
- `account-analytics-login-state` 使用者屬性 `login_state` 跟著登入狀態；按登出送 `logout`。
- `account-analytics-login` 從平台登入回來送 `login`，失敗送 `login_error`，重新整理不再送。
- `account-analytics-abandoned-login` 按了登入又在平台按上一頁，之後還原別處完成的登入不送 `login`。
- `account-analytics-unlink-failed` 解除登入方式失敗時不送 `account_unlink`。
- `account-analytics-other` 綁定成功與失敗、解除成功、兩步驟驗證、刪除帳號、`sign_up`。尚無 journey（見 Gotchas）。
- `account-analytics-logout-ended` 登入被伺服器結束時的 `logout`：`reason` 是 `kicked`（被踢，開頁、切回分頁、前景續期被拒三種發現方式）或 `expired`（session 過期），另一個分頁登出或同時被踢時兩個分頁合計只送一次。journey `account-kicked-reload-expired`、`account-kicked-reload`、`account-kicked-return`、`account-kicked-foreground`、`account-session-expired`、`account-session-rejected-reload`、`account-other-tab-signout`、`account-other-tab-signout-switch`、`account-kicked-two-tabs`（畫面與步驟見 [帳號與設定](./account.md)）。
- `analytics-filter-value` 週表篩選的值放 `filter_value`。尚無 journey（見 Gotchas）。
- `analytics-inp-guard` INP 超過 60 秒不回報。尚無 journey（見 Gotchas）。
- `analytics-multi-tab` 閒置時間跨分頁計算（別的分頁有事件就不算閒置）。尚無 journey（見 Gotchas）。

## How to get to it (user POV)

- 畫布（`/canvas`）右上角的「試試新版畫布」提示，按切換。
- 直接開帶查詢字串的網址。
- 在畫布加入直播後按動態島的「分享畫布」（`[data-island-fn="share"]`）或一鍵收藏（`[data-island-fn="save"]`）。
- 整頁離開（換到別的網址、關分頁）。
- 設定頁的外觀切換畫布外殼（`entry_point: settings`）。尚無 journey。
- 登入頁（`/login`）按「用 Twitch 登入」，從平台回來。
- 設定頁帳號區（`#account`）的登出、登入方式清單。
- 登入被其他裝置踢掉或過期：開 `/settings` 時、切回分頁時、分頁一直開著時；另一個分頁登出（入口與 journey 見 [帳號與設定](./account.md)）。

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
- **帳號事件整組跑。** `node .claude/skills/verify/verify.mjs run account-analytics-login-state account-analytics-login account-analytics-abandoned-login account-analytics-unlink-failed`。最後一行 `VERIFY PASS（4/4）`。
- **login_state。** 用 `signedIn: true` 開 `/settings`。console 有 `[GA4 Mock] set user_properties {"login_state":"signed_in"}`。按帳號區最下面那列的第一顆（登出），有 `logout {"reason":"user"}`，接著 `login_state` 變 `anon`。
- **登入。** 未登入開 `/login`，按「用 Twitch 登入」。瀏覽器被帶到假 Supabase 的 `/auth/v1/authorize?provider=twitch`。再開 `/login?code=verify-demo-code`，SDK 用剛才存的驗證碼換到假 session。console 有 `login {"method":"twitch"}`，只有一次；之後重新整理 `/settings` 不再多。
- **登入失敗。** 按「用 Twitch 登入」後改開 `/login?error=server_error&error_code=unexpected_failure&error_description=…`。登入頁有 `main [role=alert]`，console 有 `login_error {"reason":"unexpected_failure"}`。
- **放棄登入。** 按「用 Twitch 登入」後直接再開 `/login`（等於在平台按上一頁），把 `fakeSession(lang)` 寫進 `localStorage` 的 `FAKE_SESSION_KEY`（等於在另一個分頁登入完成），再開 `/settings`。帳號區是已登入，console 沒有 `login`。
- **被踢與過期的 logout。** 整組跑 `node .claude/skills/verify/verify.mjs run account-kicked-reload-expired account-kicked-reload account-kicked-return account-kicked-foreground account-session-expired account-session-rejected-reload account-other-tab-signout account-other-tab-signout-switch account-kicked-two-tabs account-kicked-two-windows`，最後一行 `VERIFY PASS（10/10）`。console 的 `logout` 前五條各恰好一次、`"reason":"kicked"`（`account-session-expired` 是 `"reason":"expired"`）；`account-other-tab-signout` 兩個分頁合計一次、在 A、`"reason":"user"`；`account-kicked-two-tabs`、`account-kicked-two-windows` 兩個分頁合計一次、`"reason":"kicked"`。斷言在畫面穩定後再等 1.5 秒，多送時錯誤訊息印出每個分頁實際的行。
- **解除失敗。** 用 `signedIn: true` 開 `/settings`，按登入方式清單 Google 那一列的按鈕。假後端回 403，清單下方有 `#account [role=alert]`，console 沒有 `account_unlink`。

## Gotchas

- 30 分鐘是用改寫 `Date.now` 模擬的，不是真的等。換頁後改寫失效，要重撥。上一個事件的時間記在 localStorage（`ga_last_event_at`），是撥快時記的，所以換頁後要撥得比上一次多 31 分鐘（31 → 62）。
- `ctx.fresh()` 開的分頁是獨立的 browser context，不共用 localStorage；要「同一個瀏覽器的兩個分頁」用 `ctx.sibling()`（同一個 context，共用 localStorage、BroadcastChannel、Web Locks）。閒置時間跨分頁計算（`analytics-multi-tab`）還沒用它寫 journey，目前只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- 離開頁面那一刻印的 console 進不了 `page.consoleLines`（CDP 來不及送），要用 `recordLeaveLog`／`leaveLog` 經 sessionStorage 讀。
- 離開畫布時除了 `session_end` 還會有 `session_pause` 與兩個 `web_vitals`（CLS、INP 在分頁轉到背景時回報）。
- 週表總覽（`/schedule`）在第 1 層的假資料下是 404，走不到篩選器，`filter_value` 只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- INP 的假數值來自電腦休眠，瀏覽器裡做不出來，只有單元測試（`tests/utils/webVitals.test.ts`、`tests/utils/webVitalsBeacon.test.ts`）。
- GA4 實際怎麼歸類工作階段只能在正式站的報表看，這裡驗的是網站送出什麼。
- 登入 journey 沒有經過真的 Twitch：按下登入後 SDK 真的產生驗證碼、真的跳轉，回來時真的拿 `?code=` 去換 session，只有平台與 Supabase 是假的。假帳號建立於 2026-11-01，所以不會送 `sign_up`。
- 假後端對寫入一律回 403，所以綁定成功、解除成功、啟用與停用兩步驟驗證、刪除帳號都做不出來；新帳號的 `sign_up`、已登入的人重新授權 Twitch（按鈕在匯入追蹤清單的面板裡，要先有伺服器保管的權杖）也做不出來。這些只有單元測試（`tests/features/auth/accountAnalytics.test.ts`、`tests/features/auth/mfaAnalytics.test.ts`）。
- 被其他裝置踢掉的 `logout` 靠假後端的 `authSession`（`kicked`／`expired`）做得出來，做法與限制（合成 `visibilitychange`、改 `Date.now` 的時鐘、「兩個分頁同一瞬間發現」只有 `tests/features/auth/sessionEndedByServer.test.ts`）見 [帳號與設定](./account.md) 的 Gotchas。
- 帳號區的登出與解除按鈕沒有不分語言的選擇器，journey 用位置找（`signOutButton`、`googleLinkButton`）；帳號區版面改了要跟著改。
