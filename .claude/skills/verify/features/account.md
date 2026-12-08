# 帳號與設定

不登入也能用全部觀看功能（資料存本機）；設定頁的帳號區提供登入入口，登入頁有 Twitch、Google、Discord 三種方式，登入後可同步收藏、開兩步驟驗證、看自己的投稿。

## Sub-features

- `account-signed-out` 設定頁帳號區顯示未登入卡片與登入按鈕。
- `account-login-page` 登入頁列出三種登入方式。
- `account-signed-in` 登入後的帳號區（名稱、收藏同步、登入方式、兩步驟驗證、我的投稿）。登出、解除失敗、從平台登入回來由 [GA4 事件](./analytics.md) 的 `account-analytics-*` journey 走過，其餘尚無 journey。
- `account-2fa` 兩步驟驗證的啟用與登入驗證。尚無 journey，要用第 2 層。

## How to get to it (user POV)

- 開 `/settings`，看帳號區（`#account`）。
- 直接開 `/login`。
- 動態島的設定按鈕（`[data-island-fn="settings"]`）。尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（未登入）。

- **整條跑。** `node .claude/skills/verify/verify.mjs run settings-login-entry`。最後一行 `VERIFY PASS（1/1）`。
- **未登入卡片。** 開 `/settings`。有 `#account [data-slot=account-signed-out] button`。
- **到登入頁。** 點那顆按鈕。網址以 `/login` 結尾，`main` 裡至少三顆按鈕（繁中是「用 Twitch 登入」「用 Google 登入」「用 Discord 登入」）。
- **看登入後的畫面。** `node .claude/skills/verify/verify.mjs probe settings --signedIn`。帳號區顯示假帳號。

## Gotchas

- 真的 OAuth 登入做不到：第三方登入頁被擋，也不該用真帳號。`--signedIn` 是把假 session 放進 `localStorage`，搭配假的 `/auth/v1/user`。
- 假後端對所有寫入回 403 或空陣列：同步收藏、改名、綁定、兩步驟驗證在第 1 層都不會真的生效，看到的只是畫面。要驗結果用第 2 層加本機測試帳號。
- 點登入頁的按鈕會把瀏覽器帶到假 Supabase 的 `/auth/v1/authorize`（空白頁），不會到真的平台。要模擬平台把人送回來，自己再開 `/login?code=…`（成功）或 `/login?error=…&error_code=…`（失敗），做法見 `account-analytics-login`。
