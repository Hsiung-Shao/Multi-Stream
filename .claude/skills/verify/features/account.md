# 帳號與設定

不登入也能用全部觀看功能（資料存本機）；設定頁的帳號區提供登入入口，登入頁有 Twitch、Google、Discord 三種方式，登入後可同步收藏、開兩步驟驗證、看自己的投稿。

## Sub-features

- `account-signed-out` 設定頁帳號區顯示未登入卡片與登入按鈕。
- `account-login-page` 登入頁列出三種登入方式。
- `account-signed-in` 登入後的帳號區（名稱、收藏同步、登入方式、兩步驟驗證、我的投稿）。登出、解除失敗、從平台登入回來由 [GA4 事件](./analytics.md) 的 `account-analytics-*` journey 走過，其餘尚無 journey。
- `account-kicked` 登入被其他裝置的新登入踢掉：帳號區變成未登入卡片並顯示「已在其他裝置登入」提示（`[role=status]`），事件 `logout {reason: kicked}`；各種發現方式（開頁時權杖已過期、開頁時沒過期、切回分頁、一直開著等續期被拒、兩個分頁）都有 journey。
- `account-session-rejected` 權杖還沒過期、伺服器不認這個登入但沒說它不存在（假後端的 `expired`：取使用者回 401 `bad_jwt`）：未登入卡片、沒有提示，事件 `logout {reason: expired}`。journey `account-session-rejected-reload`。「別的分頁已登出、這個分頁還沒處理到廣播就被切回來」與「登入資料被清掉」只有單元測試（`tests/features/auth/sessionEndedByServer.test.ts`）。
- `account-session-expired` 登入過期（不是被踢）：未登入卡片、沒有提示，事件 `logout {reason: expired}`。
- `account-other-tab-signout` 同一個瀏覽器的另一個分頁按登出：這個分頁跟著登出，沒有提示，`logout` 合計一次。
- `account-2fa` 兩步驟驗證的啟用與登入驗證。尚無 journey，要用第 2 層。

## How to get to it (user POV)

- 開 `/settings`，看帳號區（`#account`）。
- 直接開 `/login`。
- 動態島的設定按鈕（`[data-island-fn="settings"]`）。尚無 journey。
- 被踢：開 `/settings`（或停在 `/settings`）時，這個登入已被其他裝置踢掉。使用者看到的入口有四個：被踢之後才開頁（存取權杖過期或沒過期）、分頁放著再切回來、分頁一直開在前景。
- 另一個分頁：同一個瀏覽器開兩個 `/settings`，在其中一個登出，或其中一個發現被踢。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（未登入）。

- **整條跑。** `node .claude/skills/verify/verify.mjs run settings-login-entry`。最後一行 `VERIFY PASS（1/1）`。
- **未登入卡片。** 開 `/settings`。有 `#account [data-slot=account-signed-out] button`。
- **到登入頁。** 點那顆按鈕。網址以 `/login` 結尾，`main` 裡至少三顆按鈕（繁中是「用 Twitch 登入」「用 Google 登入」「用 Discord 登入」）。
- **看登入後的畫面。** `node .claude/skills/verify/verify.mjs probe settings --signedIn`。帳號區顯示假帳號。
- **被踢與另一個分頁登出整組跑。** `node .claude/skills/verify/verify.mjs run account-kicked-reload-expired account-kicked-reload account-kicked-return account-kicked-foreground account-session-expired account-session-rejected-reload account-other-tab-signout account-other-tab-signout-switch account-kicked-two-tabs account-kicked-two-windows`（加 `--lang=en` 再跑一次）。最後一行 `VERIFY PASS（10/10）`。這十條同時驗 `account-session` 與 `analytics-events` 兩份規格裡同名的 Scenario：畫面看帳號區，事件看 console 的 `[GA4 Mock] event logout {…}`。
- **讓假後端回「登入被踢」。** journey 欄位 `authSession: 'kicked'` 宣告起始值，途中用 `ctx.server.authSession = 'kicked'` 切換（改的是假 Supabase 讀的同一個物件，下一個請求就照新的回）。`kicked`：續期（`grant_type=refresh_token`）回 400 `refresh_token_not_found`，`GET /auth/v1/user` 回 403 `session_not_found`。`expired`：續期回 400 `session_expired`，`/auth/v1/user` 回 401 `bad_jwt`（回 `session_not_found` 會被當成被踢）。登入換 code（`grant_type=pkce`）不受影響。
- **開頁時權杖已過期。** journey 的 `storage` 欄位種 `{ [FAKE_SESSION_KEY]: { ...fakeSession(lang), expires_at: <過去>, expires_in: 3600 } }`（見 `expiredSessionStorage`）搭配 `authSession`，開 `/settings`。SDK 初始化時續期被拒，在第一個事件之前就清掉登入；journey `account-kicked-reload-expired`（`kicked`）、`account-session-expired`（`expired`）。
- **開頁時權杖沒過期。** `signedIn: true`、`authSession: 'kicked'`，開 `/settings`。SDK 不連伺服器就還原登入，站上多問一次 `/auth/v1/user` 才發現；journey `account-kicked-reload`。
- **分頁放到過期再切回來。** `signedIn: true` 開 `/settings`，確認已登入 → `ctx.server.authSession = 'kicked'` → `advanceClock(page, 31 天)` → 對 document 送合成的 `visibilitychange` → 帳號區是未登入卡片、有 `[role=status]`；journey `account-kicked-return`。
- **一直開在前景等續期被拒。** 同上但不送 `visibilitychange`，只等：SDK 每 30 秒一次的自動續期檢查（`_autoRefreshTokenTick`）發現權杖過期、續期被拒，約 30 秒內（journey 的 `timeout` 加大到 180 秒）；journey `account-kicked-foreground`。journey 會確認續期請求的呼叫堆疊含 `_autoRefreshTokenTick`、沒有任何 `visibilitychange`。
- **另一個分頁。** `const b = await ctx.sibling()`（同一個 browser context 的第二個分頁，綁在它身上的 ctx 用 `b.act`／`b.expect`／`b.check`）。`account-other-tab-signout`：A、B 都開 `/settings`，在 A 按登出，B 變未登入卡片、沒有提示，`logout` 合計一次（A、`user`）。`account-kicked-two-tabs`：A、B 都已登入，後端切成 kicked，只在 A 撥時鐘、送 `visibilitychange`，A 與 B 都顯示提示，`logout` 合計一次（`kicked`）。
- **`logout` 恰好一次。** 畫面穩定後再等 1.5 秒才斷言（`expectLogoutOnce`），兩個分頁的行合起來算；多送時丟錯並印出每個分頁實際的行。

## Gotchas

- 真的 OAuth 登入做不到：第三方登入頁被擋，也不該用真帳號。`--signedIn` 是把假 session 放進 `localStorage`，搭配假的 `/auth/v1/user`。
- `visibilitychange` 是合成的：headless 的 `document.visibilityState` 在單一分頁時一直是 `visible`，無法真的切分頁，journey 對 `document` 送 `new Event('visibilitychange', { bubbles: true })`（SDK 與站上的處理函式都掛在 document 上，收得到）。
- 兩個分頁時，最後開的分頁是前景（`visible`），另一個是 `hidden`（計時器被節流、截圖會卡住）。harness 在 `sibling()` 之後替兩個分頁拍截圖前先 `Page.bringToFront`；要讓某個分頁當前景用 journey 的 `switchToTab`（真的切分頁）。站上的處理函式會略過 `visibilityState` 不是 `visible` 的事件，所以送合成事件前要先切到那個分頁。
- `account-other-tab-signout-switch`（在 A 按登出、120 毫秒後切到 B）驗的是 B 不會憑空顯示被踢提示：A 握著鎖的 200 毫秒內 B 還沒處理完廣播，切過去時它會自己發現登入資料不見了。這條以前在機器很忙時會失敗（6 個並行 6 次失敗 4 次）：A、B 都變回已登入。原因是分頁之間同步 localStorage 比廣播慢，B 切回前景時 SDK 讀到還沒同步刪除的 session、發出 `SIGNED_IN` 並廣播給每個分頁。現在紀錄上已經結束的登入不再套用。
- `account-kicked-two-windows` 用 `ctx.sibling({ newWindow: true })` 把 B 開成另一個視窗：兩邊都是 `visible`，B 的計時器不被延後，A 的 `SIGNED_OUT` 廣播一到就處理，常常比 A 寫的紀錄與刪除還早到。`authStore` 這時先等登入資料的刪除同步過來（最多 2 秒）再讀原因；不等的話 B 會把原因記成 `expired`、沒有提示。
- 改跨分頁的邏輯後要在負載下跑：開 6 個並行、各跑 3 次 `account-kicked-two-windows account-other-tab-signout-switch account-kicked-two-tabs account-other-tab-signout`（每個行程給不同的 `--out=`）。單跑通過不代表沒問題，這兩個問題單跑都是過的。
- 「時鐘撥過期」是改頁面的 `Date.now`（`advanceClock`），不是真的等；換頁後失效。假 session 效期 30 天，撥 31 天。SDK 與站上的過期判斷都讀 `Date.now`。
- 「一直開著等續期被拒」要先等頁面啟動的請求跑完再撥時鐘（journey 先 `sleep(4000)`）：公告在載入後 1.5 秒抓，它經 `getSession` 也會觸發續期，那就不是 SDK 的計時器了。
- 「兩個分頁在同一瞬間同時發現被踢」只有單元測試（`tests/features/auth/sessionEndedByServer.test.ts`）：瀏覽器裡做不出同一毫秒。`account-kicked-two-tabs` 是只在 A 觸發、B 靠 SDK 的跨分頁廣播得知，驗的是「兩個分頁都有提示、`logout` 合計一次」。這條曾經約二十次失敗一次（兩個分頁各送一次）：localStorage 的寫入傳到另一個分頁要時間，光靠 Web Locks 擋不住，所以第一個回報的分頁寫完後多握住鎖 200 毫秒（`src/lib/sessionEnd.ts` 的 `CLAIM_HOLD_MS`，單元測試 `tests/lib/sessionEnd.test.ts`）。動到這段要連跑幾十次才看得出來。
- 假後端對所有寫入回 403 或空陣列：同步收藏、改名、綁定、兩步驟驗證在第 1 層都不會真的生效，看到的只是畫面。要驗結果用第 2 層加本機測試帳號。
- 點登入頁的按鈕會把瀏覽器帶到假 Supabase 的 `/auth/v1/authorize`（空白頁），不會到真的平台。要模擬平台把人送回來，自己再開 `/login?code=…`（成功）或 `/login?error=…&error_code=…`（失敗），做法見 `account-analytics-login`。
