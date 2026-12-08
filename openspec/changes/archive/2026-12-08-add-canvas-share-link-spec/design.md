## Context

分享連結的邏輯在 `src/utils/shareLink.ts`（序列化與解析，純函式，有單元測試）、`src/utils/applyShareLink.ts`（逐一加入）、`src/App.tsx`（啟動時快照 `?streams=`、清畫布、套用、把網址換回乾淨路徑）、`src/hooks/useIslandQuickActions.ts`（分享按鈕：剪貼簿 → `navigator.share` → `window.prompt` 三層退回）。這次只把行為寫成規格並補驗證，不動這些檔案。

verification skill 的 hermetic 層用假的 Twitch 播放器與聊天室，可以觀察「哪些台被放上畫布」。它目前讀不到剪貼簿，也看不到 `window.prompt`。

## Goals / Non-Goals

**Goals:**
- 規格描述的是現在的行為，每個 Scenario 都用 `.claude/skills/verify` 實際跑過。
- 之後動畫布、路由或分享按鈕時，有 journey 可以回歸。

**Non-Goals:**
- 除了串流 ID 撞號的修正，不改產品行為，包括下面「觀察到但不處理」的兩點。
- 不涵蓋手機版與房間模式的分享入口（共用同一個 handler，但入口不同，之後有需要再補）。
- 不驗證 YouTube 播放器本身：hermetic 層擋掉 `iframe_api`，只能從聊天室 iframe 觀察到影片被加入。

## Decisions

- **規格只寫看得到的結果**：用「畫布出現某頻道的播放器／聊天室」「網址列的路徑」「剪貼簿內容」描述，不提 store 或函式名稱。
- **剪貼簿用 CDP 授權後從頁面讀回**：對該分頁的 browser context 呼叫 `Browser.grantPermissions`（`clipboardReadWrite`、`clipboardSanitizedWrite`），再用 `navigator.clipboard.readText()` 讀。替代方案是在頁面裡把 `navigator.clipboard` 換成假的，但那是測試替身，證明不了真的寫進去。
- **「剪貼簿被拒」用 `Browser.setPermission` 設成 denied 重現**，並監聽 `Page.javascriptDialogOpening` 取得 `window.prompt` 的預填內容，再用 `Page.handleJavaScriptDialog` 關掉。這是瀏覽器真的拒絕，不是改頁面程式。
- **harness 的新能力加在 `verify.mjs`**，不改 `scripts/capture-tutorial-lib.mjs`（教學截圖腳本共用，改它的風險不值得）。需要 browser context id 時，用開分頁前後 `Target.getBrowserContexts` 的差集取得。
- **journey 可以指定起始網址帶查詢參數**：`ctx.url()` 已經接受任意路徑字串，直接帶 `?streams=…`。
- **「原本正在看別台」的前置狀態用使用者路徑做出來**（空畫布搜尋框貼網址），不直接寫 `localStorage`。
- **單元測試不重寫**：`tests/utils/shareLink.test.ts` 已涵蓋解析細節，journey 只證明這些規則在真的頁面上成立。

- **串流 ID 撞號在這個 change 修掉，不另開**：`addStream` 用 `Date.now()` 當 ID，Twitch 的加入路徑沒有任何等待，`applyShareLink` 連續加入時同一毫秒會拿到相同 ID；`StreamIframe` 用 ID 當播放器掛載點（`player-target-<id>`），所以後一台顯示成前一台。「超過 16 台」這個 Scenario 幾乎每次都會撞到（「多個頻道」只有兩台，撞到的機率低，但同樣不保證），不修就沒辦法歸檔一份成立的規格。
- **修法是「取 `Date.now()` 與目前最大 ID 加一的較大者」**：ID 仍是遞增的數字，型別、持久化格式與既有資料都不變。替代方案是計數器或 UUID，但會改 `StreamData.id` 的型別與所有用到它的地方，超出這次需要。`addStream` 開頭就讀目前的串流清單，`applyShareLink` 又是逐一 await，所以這樣就不會重複；同時並行呼叫 `addStream` 的情況不在這次範圍。

## Risks / Trade-offs

- [17 台的 Scenario 一次開 16 個假播放器，比其他 journey 慢] → 可接受；只等 iframe 出現，不等載入完成。
- [Chromium 版本對剪貼簿權限名稱的支援不同] → 授權失敗時 journey 直接失敗並印出錯誤，不退回假剪貼簿。
- [規格把現況固定下來，包含可能不理想的行為] → 下面列出，日後要改就開新的 change 修改這份規格。

觀察到但不處理：
- 分享按鈕產生的連結固定是 `/canvas`，不帶語言前綴；繁中使用者分享出去的是英文路徑的連結。
- 清單沒有任何合法項目時，網址列的 `?streams=…` 不會被清掉。
- 帶 `chat=1` 的連結只有 1、2、3、4、6 台時會有聊天室（`src/utils/layoutPresets.ts` 只有這幾種含聊天室的版型）；5 台或 7 台以上時一個聊天室都沒有，連前幾台的也沒有。分享者畫布上有聊天室、對方打開卻沒有，看起來像缺陷，但要怎麼排版是產品決定，這次只照實寫進規格。
