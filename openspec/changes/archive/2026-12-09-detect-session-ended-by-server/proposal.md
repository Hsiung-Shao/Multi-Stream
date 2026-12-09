## Why

帳號是單一裝置登入：後登入的裝置會把先登入的踢掉。被踢的那台只有在「分頁沒關、存取權杖還沒過期、切回分頁」時才會顯示提示並送 `logout {reason: kicked}`。其他情況是 Supabase SDK 自己清掉登入資料、只發 `SIGNED_OUT`，網站把它當成一般的未登入：

- 隔天再開（或權杖過期後重新整理）。
- 分頁放到權杖過期（約一小時）才切回來。
- 分頁一直開在前景，等到自動續期被拒。

這三種都沒有提示，使用者只看到自己莫名其妙被登出；GA4 也沒有 `logout`，`kicked` 的數字明顯偏低。用真的 SDK 加假後端重現後還多找到一種：被踢之後、權杖還沒過期時重新整理，SDK 不會連伺服器，畫面繼續顯示已登入，要等切回分頁或權杖過期才發現。

## What Changes

- 伺服器回報「這個登入已不存在」（`refresh_token_not_found`、`session_not_found`）時記下來。之後不管是 SDK 自己清掉登入、還是網站切回分頁時查到，都顯示被踢提示，並送一次 `logout {reason: kicked}`。
- 開頁還原登入後向伺服器確認一次登入還在（從平台登入回來的那次載入不查）。被踢後重新整理，不用等權杖過期就會看到提示。
- SDK 清掉登入、但伺服器沒說這個登入不存在時（session 過期、續期被其他原因拒絕），送 `logout {reason: expired}`，不顯示被踢提示。
- 同一個瀏覽器的所有分頁共用一份「這個登入怎麼結束」的紀錄：
  - 在另一個分頁按登出或刪除帳號，這個分頁只跟著登出，不顯示被踢提示、不再送 `logout`。
  - 多個分頁同時被踢，每個分頁都顯示提示，`logout` 合起來只送一次。
- 登入還沒完成（等兩步驟驗證碼）就被踢：顯示提示，不送 `logout`（沿用「還沒登入完成不算登出」）。

不做：

- session 過期時的畫面提示。這次只讓事件分得出 `expired`，畫面維持現狀（靜默變成未登入）。
- 殘留的 `ms_oauth_fresh` 旗標、已登入的人重新授權 Twitch 會踢其他裝置：這兩個既有行為先問使用者再決定，這次不動。
- 帳號在另一個瀏覽器被刪除：伺服器的回應和被踢一樣，這個分頁會顯示被踢提示、`reason` 是 `kicked`。分不出來。

## Capabilities

### New Capabilities

- `account-session`: 單一裝置登入下，這台裝置的登入被伺服器結束時，畫面怎麼告訴使用者（被踢提示、跨分頁一致、不誤判自己登出）。

### Modified Capabilities

- `analytics-events`: `logout` 的 `reason` 多一個 `expired`；`kicked` 涵蓋所有發現方式；同一次登出跨分頁只送一次。

## Impact

- `src/features/auth/authStore.ts`、`src/lib/supabase.ts`、新檔 `src/lib/sessionEnd.ts`、`src/utils/analytics.ts`（`track.logout` 的型別）。
- Supabase 用戶端改用包一層的 `fetch`：只看 `/auth/v1/` 回應失敗時的錯誤碼，其餘原樣放行。
- `localStorage` 多一個鍵 `ms_session_end`（session 的識別碼、結束原因、是否已回報；不含權杖與個人資料）。
- 已登入的人每次整頁載入多一個 `GET /auth/v1/user`。
- 不動資料庫、不動 Edge Function、不需要部署步驟。
- GA4 後台：`reason` 維度（尚未註冊）會多一個值 `expired`。
- `docs/ga4-event-dictionary.md`、verify 的 `features/analytics.md`、`features/account.md` 與 journey。
