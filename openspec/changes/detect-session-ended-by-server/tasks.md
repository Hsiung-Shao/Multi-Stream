## 1. 重現

- [ ] 1.1 用真的 Supabase SDK 加假後端寫失敗測試並先 commit：`tests/features/auth/sessionEndedByServer.test.ts`（三種 SDK 自己清掉登入的情況、權杖沒過期的重新整理、另一個分頁登出與刪帳號不誤判、過期、斷線、等驗證碼、多分頁只送一次）

## 2. 實作

- [ ] 2.1 `src/lib/sessionEnd.ts`：session 識別碼、讀 localStorage 裡的 session、`noteKicked`、`claimSessionEnd`、包 `fetch` 記下 `refresh_token_not_found`／`session_not_found`
- [ ] 2.2 `src/lib/supabase.ts`：`createClient` 用包過的 `fetch`
- [ ] 2.3 `src/features/auth/authStore.ts`：`current`、`sessionGone()`、SDK 事件依序處理、`signOut` 先寫紀錄、開頁還原後查一次
- [ ] 2.3a `checkSessionAlive()` 不再自己認定被踢：改成不帶原因的本機登出，原因讀紀錄；`kicked` 旗標在有新 session 時清掉（審查的發現，失敗測試先 commit）
- [ ] 2.3b `sessionGone()` 先看登入資料還在不在（伺服器暫時連不上不算登出）；`signOut` 等佇列處理完、SDK 沒清掉登入資料時自己清；fetch 那層記下不經 `authStore` 的登出（審查的發現，失敗測試先 commit）
- [ ] 2.3c `SIGNED_OUT` 時先等登入資料的刪除同步到這個分頁再讀原因；紀錄上已經結束的登入又冒出來時不套用（第二輪審查的發現，失敗測試先 commit）
- [ ] 2.4 `src/utils/analytics.ts`：`track.logout` 的 `reason` 加 `expired`

## 3. 驗證

- [ ] 3.1 verify harness：journey 可以指定假 Supabase 的 auth 回應（被踢、過期）並在途中切換；同一個 browser context 再開一個分頁
- [ ] 3.2 journey `account-kicked-reload-expired`、`account-kicked-reload`：Scenario「被踢之後才開頁，權杖已經過期」「被踢之後重新整理，權杖還沒過期」（兩份規格）
- [ ] 3.3 journey `account-kicked-return`、`account-kicked-foreground`：Scenario「分頁放到權杖過期才切回來」「分頁一直開著等到續期被拒」（兩份規格）
- [ ] 3.4 journey `account-session-expired`：Scenario「登入過期而不是被踢」（兩份規格）
- [ ] 3.5 journey `account-other-tab-signout`、`account-kicked-two-tabs`：Scenario「另一個分頁按登出」（兩份規格）、「另一個分頁也顯示提示」「兩個分頁同時被踢」
- [ ] 3.5a journey `account-session-rejected-reload`：Scenario「權杖還沒過期，伺服器不認這個登入但沒說它不存在」（兩份規格）
- [ ] 3.5b journey `account-other-tab-signout-switch`：Scenario「另一個分頁按登出」在 A 握著鎖的時間內切到 B 的情況
- [ ] 3.5c journey `account-kicked-two-windows`（harness 的 `sibling({ newWindow: true })`）：Scenario「另一個分頁也顯示提示」「兩個分頁同時被踢」在兩個視窗都看得到的情況；跨分頁的四條在 6 個並行下各跑 3 次
- [ ] 3.6 `/interrogate` 的發現處理完；`/deslop`
- [ ] 3.7 `npm run test -- --run --maxWorkers=4`、`node .claude/skills/verify/verify.mjs run all`（繁中與 `--lang=en`）、`npm run build`

## 4. 文件

- [ ] 4.1 `docs/ga4-event-dictionary.md`：`logout` 的 `reason`、「已知的缺口」
- [ ] 4.2 `.claude/skills/verify/features/analytics.md`、`account.md`、`README.md`、`SKILL.md`（harness 新能力）
