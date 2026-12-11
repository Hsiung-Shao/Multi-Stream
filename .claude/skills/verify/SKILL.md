---
name: verify
description: 驅動真正的 MultiStream Hub 網頁（React SPA＋Cloudflare Pages Functions）來證明行為：啟動本機 instance、照使用者的路徑操作、留下截圖與報告。勾選 OpenSpec task、宣稱「改好了」之前用；npm run build 與 vitest 通過不算驗證。
---

# verify — MultiStream Hub 的驗證 skill

使用者碰到的是瀏覽器裡的網頁（桌機為主；寬度 < 768 會切成手機版）。這個 skill 有兩層，先用第一層，Scenario 需要真的後端才用第二層。

| 層 | 用途 | 後端 | 會不會碰正式站 |
|---|---|---|---|
| 1. hermetic（預設） | 前端行為：畫布、搜尋、收藏、設定、週表頁的畫面與互動 | `/api/*` 與 Supabase 回假資料 | 不會。非本機請求一律被攔下 |
| 2. fullstack | 需要真的 `/api`、資料庫讀寫、登入後流程 | wrangler ＋ **本機** Supabase | 不會。指向正式站就拒絕啟動 |

**絕對不要**：對 `multistreaming.org` 做有副作用的操作；在專案根目錄跑 `wrangler pages dev`（根目錄的 `.dev.vars` 指向正式 Supabase，main、next、dev 共用同一個正式資料庫）；用 `scripts/import-vtubers.mjs`、`scripts/enrich-youtube-channels.mjs` 這類會寫正式庫的腳本準備資料。

## Launch

前置（一次）：`npm ci`。worktree 沒裝 `node_modules` 時 harness 會直接報錯。

**第 1 層**不用另外啟動。每次 `run`／`probe` 自己挑空 port 開 vite dev server 與 headless Chromium，結束時關掉；看到 `啟動 vite（127.0.0.1:<port>）…` 之後接著出現 journey 輸出就是 ready。可以同時跑多個（port 與瀏覽器 profile 各自獨立）。

```bash
node .claude/skills/verify/verify.mjs run all            # 全部 journey，繁中
node .claude/skills/verify/verify.mjs run canvas-add-stream --lang=en
```

**第 2 層**：

```bash
npm run build                                             # 產生 build/（含預渲染）
npx supabase start                                        # Docker Desktop 要開著；已在跑就略過
node .claude/skills/verify/fullstack.mjs up --dir=<repo 以外的隔離目錄> [--port=8788]
```

ready 的判定是輸出 `READY http://localhost:8788（Supabase http://127.0.0.1:<port>…）`：腳本會等到 `/api/supabase-config` 有回應，並確認它回的是本機 Supabase 才算。用 `http://localhost:<port>` 開（CORS 只認 localhost，不要用 127.0.0.1）。同一個 port 只能跑一個；要並行就給不同的 `--dir` 與 `--port`。本機 Supabase 是整台機器共用的一個 stack，別的 session 可能也在用，不要 `supabase db reset`、不要 `supabase stop`。

## Doctor

```bash
node .claude/skills/verify/verify.mjs doctor              # 第 1 層：node 版本、node_modules、Chromium、空 port
node .claude/skills/verify/fullstack.mjs doctor --dir=<同一個隔離目錄>   # 第 2 層：instance 是這個目錄啟動的、後端指向本機 Supabase、build 版本
```

兩個都是唯讀。輸出 `DOCTOR OK` 才往下做；第 2 層回 `FAIL 後端指向的不是本機 Supabase` 時不要驅動那個 instance。

## Drive

**第 1 層：寫成 journey 再跑。** journey 在 [journeys.mjs](journeys.mjs)，每條對應 [features/](features/README.md) 的一個功能檔。

```bash
node .claude/skills/verify/verify.mjs list
node .claude/skills/verify/verify.mjs run <id...|all> [--lang=zh-TW|en|zh-CN|ja|ko] [--out=<dir>] [--timeout=<每條 journey 的毫秒上限>]
node .claude/skills/verify/verify.mjs probe <route> [--lang=] [--signedIn] [--wait=4000] [--eval="<在頁面內執行的 JS>"] [--timeout=<毫秒>]
```

- `run` 的結束碼：全部通過 0、有失敗 1、journey 名稱打錯 2。最後一行是 `VERIFY PASS（n/n）` 或 `VERIFY FAIL（…）`。`run`／`probe` 收尾後行程一定會結束（不會掛著等 handle）。
- **不會卡死**（harness 保證，journey 不用自己處理）：
  - act／expect／check 進行中，頁面跳出沒被預期的 `window.prompt`／`alert`／`confirm`（沒走 `actTakingPrompt`／`waitForPrompt`）：harness 立刻關掉它，該步驟失敗，訊息是 `預期外的 JS 對話框（prompt）：「…」，預填「…」`，`report.json` 的 `unexpectedDialogs` 留全部紀錄。步驟之間跳出的，下一個步驟開始或 journey 結束時才失敗。`probe` 只是印出來。
  - 每條 journey 有整體逾時（預設 120 秒；journey 欄位 `timeout` 或 `--timeout=<ms>` 覆寫）：逾時記為失敗（`report.json` 的 `timedOut: true`、截圖 `NN-TIMEOUT.png`、訊息帶最後進行中的步驟），然後繼續下一條；下一條開始前若 Chromium 沒回應會重開。
  - 單步的等待、導覽（`page.goto` 60 秒）、截圖、關分頁都有上限；關不掉的 Chromium 會用它自己的 pid 強制結束。
- `probe` 是寫新 journey 前找選擇器用的：開一頁，印出網址、標題、`--eval` 的結果、被擋的請求，並存截圖與整頁文字。`route` **不要帶開頭斜線**（`canvas`、`schedule/mira-demo`，首頁寫 `home`）：Git Bash 會把 `/canvas` 改寫成 Windows 路徑。`route` 可以帶查詢參數，例如 `probe "canvas?streams=yt:dQw4w9WgXcQ,tw:demo_channel&chat=1" --wait=6000`（要加引號，否則 `&` 會被 shell 吃掉）。
- journey 裡用 `act(說明, fn)` 記使用者動作、`expect(說明, 在頁面內執行的 predicate, { args })` 等可觀察結果。predicate 與 finder 會被整段搬進頁面執行，拿不到檔案裡的其他變數，要用的值走 `args`。
- journey 的 ctx 還有（定義在 `verify.mjs`，說明在 `journeys.mjs` 檔頭）：
  - `check(說明, nodeFn, { timeout })`：在 Node 端反覆呼叫 `nodeFn` 到回傳真值，記成 expect 步驟。用在 predicate 做不到的事（讀剪貼簿、取走 prompt）。
  - `readClipboard()`／`writeClipboard(text)`：讀、寫該分頁的剪貼簿，journey 要先宣告 `clipboard: 'allow'`。
  - `waitForPrompt({ timeout })`：等 `window.prompt`（或 alert／confirm）跳出，關掉它，回傳 `{ type, message, defaultPrompt }`，逾時回 `null`。只接得到它等待期間（或 `actTakingPrompt` 執行期間）跳出的對話框，更早跳出的已被當成預期外的關掉。
  - `actTakingPrompt(說明, fn)`：執行「會跳 prompt 的使用者動作」，等 prompt 出現並關掉，回傳同上。prompt 開著時頁面與滑鼠事件都會卡住，所以預期會跳 prompt 的動作用它，不要用 `act`（用 `act` 會被當成預期外的對話框而失敗）。
  - `fresh()`：再開一個全新的分頁（新的 browser context、同樣的起始狀態），回傳綁在它身上的 ctx，用來驗「在全新瀏覽器狀態開啟這條連結」。
  - `sibling()`：在**同一個** browser context 再開一個分頁，回傳綁在它身上的 ctx：共用 localStorage、BroadcastChannel、Web Locks 與同一個假後端，等於同一個瀏覽器的第二個分頁；不會再清空、重種 localStorage。兩個分頁時只有最後開的是前景（`visible`），另一個是 `hidden`；harness 拍截圖前會先把該分頁切到前面，要讓某個分頁當前景用 `page.send('Page.bringToFront')`。`sibling({ newWindow: true })` 開成另一個視窗，兩邊同時是 `visible`（背景分頁的計時器會被延後，跨分頁的時序問題要兩邊都在前景才容易出現）。
  - `server`：假後端的狀態（這條 journey 的所有分頁共用同一個物件）。`server.authSession`：`'alive'`（預設）、`'kicked'`（登入被其他裝置踢掉：續期 400 `refresh_token_not_found`、取使用者 403 `session_not_found`）、`'expired'`（session 過期：續期 400 `session_expired`、取使用者 401 `bad_jwt`）；途中改了，下一個請求就照新的回。只有 `grant_type=refresh_token` 受影響，登入換 code 不變。
  - journey 欄位 `clipboard: 'allow' | 'deny'`：harness 對該分頁的 browser context 設定剪貼簿權限（允許用 `Browser.grantPermissions`，拒絕用 `Browser.setPermission`）；沒宣告就是瀏覽器預設。`lang`：固定這條 journey 的語言，不受 `--lang` 影響。`acceptLanguage`：指定瀏覽器語言（`navigator.language`），不指定就跟著作業系統。`page.consoleLines`：該分頁 console 印出的每一行（mock 模式的 GA 事件在這裡）。`timeout`：這條 journey 的整體毫秒上限（預設 120000）。`authSession`：假後端 auth 的起始狀態（`'alive'｜'kicked'｜'expired'`）。`storage`：可以是物件或 `(lang) => 物件`，放進起始 localStorage（例：種一份 `expires_at` 在過去的 session）。
- 新 Scenario 的驗證＝在 `journeys.mjs` 加一條（或在既有的加步驟），並更新對應的 feature 檔。走使用者的路（點擊、輸入、導覽），不要 `import('/src/store/…')` 去呼叫 setter。
- 穩定的把手：`[data-island-fn="add|layout|media|fav|save|share|screen|clear|help|home|settings"]`（動態島按鈕）、`[data-tour="island-search"]`（動態島搜尋框；動態島平常收在畫面下緣，要先把滑鼠移到視窗最下緣中間 x≈720、y≈897，等按鈕高度大於 0）、`[data-sonner-toast][data-type=success|error]`（提示訊息，文字隨語言變）、`#account [data-slot=account-signed-out]`（設定頁帳號區）、`[role=dialog]`／`[role=alertdialog]`、路由路徑。文字會隨語言變，不要拿來當選擇器。
- **指定假後端的回應**：journey 欄位 `routeState`（物件，或 `(lang) => 物件`）。`routeState.apiResponses` 以「方法 路徑」為鍵（例 `'POST /api/report'`），值是 `{ status?, body }`，或 `(url) => ({ status?, body })`（函式可回傳 Promise 來模擬伺服器慢；回傳 `undefined` 就照假後端的預設回應）。沒指定的寫入仍回 403。要「第一次失敗、第二次成功」就在函式裡用閉包計數；`ctx.fresh()` 開的分頁共用同一份 `routeState`，想在步驟之間改變回應，用 journey 檔裡的模組層變數（例 `announcementReply`、`songReply`）。`routeState.onApiRequest(method, url)` 會在每個 `/api` 請求進來時先被呼叫（只通知，不影響回應），用來證明「頁面真的打了某個 API」。範例：`feature-analytics-*` 五條 journey。
- 假資料來自 `scripts/capture-tutorial-mocks.mjs`：虛構實況主 `mira-demo`（Mira Demo）、Twitch 頻道 `demo_channel` 的假播放器與假聊天室、`--signedIn` 的假登入帳號。要新的假回應就加在那個檔案的 `apiMock`／`supabaseMock`。

**第 2 層：用瀏覽器工具手動驅動** `http://localhost:8788`（Claude 的內建瀏覽器、chrome-devtools MCP 或 Playwright MCP 都可以），API 用 `curl http://localhost:8788/api/...`。需要登入時在本機 Supabase 建測試帳號（`supabase status -o env` 的 `API_URL` 加 `/auth/v1/admin/users`，用 service role），用 `/auth/v1/token?grant_type=password` 取 session，寫進 `localStorage['sb-127-auth-token']` 後重新整理；密碼只放在隔離目錄，不貼進對話或 repo。建立這個 skill 時，第 2 層實跑過的只有啟動、doctor、唯讀的 `GET /`、`GET /api/status` 與關閉；測試帳號登入那段照 vault 筆記寫的，還沒在這裡重跑。

## Evidence

- 第 1 層每次 `run` 寫到 `.claude/verify-evidence/<時間>/`（`--out` 可改）：每條 journey 一個資料夾，內含每一步的截圖（`NN-<說明>.png`，動作與結果各一張）、`report.json`（commit、版本、語言、每步觀察到的值、頁面例外、被擋的請求），外層 `summary.json`。這個資料夾被 `.gitignore` 擋掉，不會進 repo。
- 第 2 層的證據自己存：截圖、`curl` 的回應、需要時本機資料庫的查詢結果（`docker exec -i supabase_db_multi-stream psql -U postgres -c "…"`），一樣放 `.claude/verify-evidence/`。
- 證明的標準：走真正的使用者路徑；同時留「做了什麼」與「結果變成什麼」；有副作用的要另外查一次（重新整理後還在、資料庫有那一列）；只有正式環境本來就隔開的外部系統才用替身（Twitch／YouTube 播放器、OAuth）。
- 第 1 層的假後端一律對寫入回 403 或空陣列，所以「送出後存進資料庫」這類 Scenario 在第 1 層過了不算數，要用第 2 層。
- 回報時附上證據資料夾路徑與 `VERIFY PASS/FAIL` 那一行；沒驗到的入口要明講，不要用別條路徑的結果代替。

## Cleanup

- 第 1 層不用清：`run`／`probe` 結束（含失敗、逾時）會關掉自己開的 vite 與 Chromium，行程也會結束。被強制中斷時，只關你自己那次啟動的行程，不要用行程名稱一次砍掉所有 node 或 chrome（別的 session 也在用）。
- 第 2 層：`node .claude/skills/verify/fullstack.mjs down --dir=<同一個隔離目錄>`。它只關 `up` 記下的那個 pid，並刪掉隔離目錄的 `.dev.vars`。在本機 Supabase 建的測試帳號與測試資料用完要刪。
- 清理不刪 `.claude/verify-evidence/`。

## Helpers

| 檔案 | 用法 |
|---|---|
| [verify.mjs](verify.mjs) | `node .claude/skills/verify/verify.mjs <doctor｜list｜run｜probe>`（上面各節） |
| [journeys.mjs](journeys.mjs) | journey 定義，`verify.mjs run` 讀它 |
| [fullstack.mjs](fullstack.mjs) | `node .claude/skills/verify/fullstack.mjs <up｜doctor｜down> --dir=<隔離目錄> [--port=8788]` |

底層是 repo 既有的 `scripts/capture-tutorial-lib.mjs`（vite、Chromium、CDP 攔截）與 `scripts/capture-tutorial-mocks.mjs`（假後端）。改那兩個檔會同時影響教學截圖腳本。

## 維護

功能增減或選擇器改掉時，用 `/maintain-verification-skill` 更新 `features/` 與 `journeys.mjs`。
