## 1. 測試

- [x] 1.1 寫失敗測試並先 commit：`tests/features/auth/accountAnalytics.test.ts`（登入、註冊、登入失敗、登出、綁定、解除、刪除、`login_state`）、`tests/features/auth/mfaAnalytics.test.ts`（兩步驟驗證）、`tests/utils/analyticsHygiene.test.ts`（新 helper 的參數、GA 啟動前設定的使用者屬性）

## 2. 實作

- [x] 2.1 `src/utils/analytics.ts`：`track.login`、`signUp`、`loginError`、`logout`、`accountLink`、`accountLinkError`、`accountUnlink`、`twoFactorEnable`、`twoFactorDisable`、`accountDelete`；`setUserProperties` 記住屬性、GA 啟動時套用
- [x] 2.2 `src/features/auth/authStore.ts`：在登入完成、登入失敗、登出、綁定、解除、刪除的地方送事件；`login_state` 跟著狀態
- [x] 2.3 `src/features/auth/mfa.ts`：啟用、停用送事件

## 3. 驗證

- [x] 3.1 verify journey `account-analytics-login-state`：Scenario「未登入的訪客」「已登入的使用者」「登出後」「按登出」
- [x] 3.2 verify journey `account-analytics-login`：Scenario「從平台登入回來」「已登入的人重新整理」「平台回報錯誤」；journey `account-analytics-abandoned-login`：Scenario「按了登入又放棄」
- [x] 3.3 verify journey `account-analytics-unlink-failed`：Scenario「解除綁定失敗」
- [x] 3.5 `/interrogate`（四位審查者）的發現：重新授權、殘留旗標、登出連點、綁定取消寫成測試後修正；`/deslop`
- [x] 3.4 `run all` 兩種語言、`npm run build`、`npm run test -- --run`

## 4. 文件

- [x] 4.1 `docs/ga4-event-dictionary.md` 補帳號事件
- [x] 4.2 `.claude/skills/verify/features/analytics.md`、`account.md`
