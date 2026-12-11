# 首頁與導覽

首頁介紹產品並帶使用者進入畫布；英文在無前綴網址，繁中在 `/zh-TW`，`<html lang>` 跟著語言走。

## Sub-features

- `landing-load` 首頁載入，有 h1。
- `landing-lang` `<html lang>` 與網址前綴對應目前語言。
- `landing-to-canvas` 從導覽列進入畫布。

## How to get to it (user POV)

- 開 `/`（英文）或 `/zh-TW`（繁中）。
- 其他頁面導覽列的站名連結。尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。

- **整條跑。** `node .claude/skills/verify/verify.mjs run landing-to-canvas`（英文加 `--lang=en`）。最後一行 `VERIFY PASS（1/1）`。
- **載入與語言。** 開首頁。`h1` 有文字，`document.documentElement.lang` 等於 `--lang` 的值。
- **進入畫布。** 點 `header`／`nav` 裡 `href` 以 `/canvas` 結尾且看得到的連結。網址變成 `/canvas`（繁中 `/zh-TW/canvas`），頁面上有 `[data-island-fn="add"]`。
- **找選擇器。** `node .claude/skills/verify/verify.mjs probe home --lang=en`。

## Gotchas

- 這裡驗的是 vite dev server 的執行期畫面。預渲染的 HTML、`<title>`／meta、hreflang、`functions/[[path]].js` 的語言分流只存在於建置產物，要用 `npm run build` 加第 2 層（或直接檢查 `build/_prerender/`）。
- headless Chromium 的語言跟著作業系統。在繁中的機器上，沒有語言偏好時開 `/` 會被導到 `/zh-TW`；harness 對繁中以外的語言（含英文）都會先在 `localStorage` 放 `i18nextLng`。要驗「第一次來的訪客依瀏覽器語言分流」得另外寫 journey，不能用 `--lang`。
- 同意管理、分析、廣告的請求都被擋，不會出現 Cookie 同意視窗。
