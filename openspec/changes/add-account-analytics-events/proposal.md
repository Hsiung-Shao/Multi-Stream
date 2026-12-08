## Why

帳號功能（登入、綁定登入方式、兩步驟驗證、刪除帳號）上線後沒有任何 GA4 事件：`src/features/auth/` 沒有一處送事件。報表看不出有多少人登入、用哪家平台、登入卡在哪裡，也分不出登入與未登入的使用者行為。

## What Changes

- 登入完成送 `login`（`method`：twitch／google／discord）。帳號是這次才建立的，另外先送 `sign_up`。還原 session、切回分頁、綁定登入方式回來、已登入的人重新授權 Twitch 都不算登入；只認從平台帶著 `?code=` 回來的那次載入。開了兩步驟驗證的帳號，輸入驗證碼後才算。
- 登入失敗送 `login_error`（`reason`：錯誤碼）。使用者自己在平台按取消不算。
- 登出送 `logout`（`reason`：user／kicked／account_deleted）。兩步驟驗證還沒輸入就取消，不算登出。
- 綁定成功送 `account_link`（`method`），失敗送 `account_link_error`（`reason`，自己按取消不算），解除綁定送 `account_unlink`（`method`）。
- 啟用兩步驟驗證送 `two_factor_enable`，停用送 `two_factor_disable`（`entry_point`：settings／backup_code）。
- 刪除帳號成功送 `account_delete`。
- 使用者屬性 `login_state`（signed_in／anon）跟著登入狀態更新。GA 還沒載好時設定的使用者屬性，載好後補上。

不送任何帳號識別：沒有 user id、Email、顯示名稱。事件和其他 GA 事件一樣，只在同意 Cookie 後才送。

不做：

- 收藏雲端同步。同步在登入後自動進行，沒有開關，`login` 已經涵蓋。
- 被其他裝置踢掉時由 Supabase SDK 自己清掉登入資料的三種情況（重新整理、權杖過期才回來、分頁一直在前景）。這些不經過 `signOut()`，帳號區目前也不顯示被踢的提示，要另外處理登入流程本身。`kicked` 只在切回分頁查到時送。
- 平台登入完成後回到另一個分頁的情況。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `analytics-events`: 新增帳號事件與 `login_state` 使用者屬性的規則。

## Impact

- `src/features/auth/authStore.ts`、`src/features/auth/mfa.ts`、`src/utils/analytics.ts`。
- `signOut` 多一個選用參數（登出原因）。`sessionStorage` 的 `ms_oauth_fresh`、`ms_oauth_link` 的值從 `1` 改成登入方式；部署當下正在跳轉中的登入，`method` 會是 `unknown`。
- `setUserProperties` 會記住設定過的屬性，GA 啟動時套用。原本在 GA 載好前設定的屬性會被丟掉。
- GA4 後台：註冊事件範圍維度 `reason`、使用者範圍維度 `login_state`（`method` 是 GA4 內建維度，`entry_point` 已註冊）。
- `docs/ga4-event-dictionary.md` 補帳號事件。
