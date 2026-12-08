# 分享畫布連結

使用者把目前畫布上的直播組成一條 `/canvas?streams=tw:<頻道>,yt:<影片ID>[&chat=1]` 連結分享出去；別人開啟連結時，畫布清掉原有直播、依序加入連結裡的直播，並把網址換回乾淨的畫布路徑。規格在 `openspec/changes/add-canvas-share-link-spec/specs/canvas-share-link/spec.md`（歸檔後是 `openspec/specs/canvas-share-link/spec.md`）。

## Sub-features

- `share-open` 開啟連結：Twitch 頻道（帶或不帶 `chat=1`）、多個頻道、YouTube 影片。
- `share-clean-url` 處理完網址換回 `/canvas`（繁中 `/zh-TW/canvas`），沒有查詢參數。
- `share-replace` 連結取代畫布上原有的直播，且不問「恢復上次的觀看畫面？」。
- `share-tolerance` 清單容錯：忽略不合法項目、重複與大小寫只算一台、最多 16 台、沒有合法項目時當一般畫布網址。
- `share-button` 動態島「分享畫布」：複製連結、成功提示、空畫布提示、剪貼簿被拒時的 prompt 對話框。

## How to get to it (user POV)

- 直接開 `/canvas?streams=…`（繁中 `/zh-TW/canvas?streams=…`）。
- 動態島的分享按鈕 `[data-island-fn="share"]`（桌機畫布）。手機版與房間模式的分享入口不在這份驗證裡，尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（空的 `localStorage`、空畫布）。
- 需要剪貼簿的 journey 在定義裡宣告 `clipboard: 'allow'`（或 `'deny'`），由 harness 設定該分頁的權限，不用手動處理。

- **整組跑。** `node .claude/skills/verify/verify.mjs run share-link-open share-link-clean-url-zh share-link-clean-url-en share-link-replaces-existing share-link-tolerance share-link-over-limit share-link-no-valid-items share-link-button share-link-empty-canvas share-link-clipboard-denied`。全過時最後一行是 `VERIFY PASS（10/10）`；**目前 `share-link-over-limit` 會失敗**（產品現況與 spec 不符，見 Gotchas），其餘 9 條通過。繁中與 `--lang=en` 各跑一次；`share-link-clean-url-zh`／`-en` 自己固定語言，不受 `--lang` 影響。
- **看連結實際長怎樣。** `node .claude/skills/verify/verify.mjs probe "canvas?streams=yt:dQw4w9WgXcQ,tw:demo_channel&chat=1" --wait=6000`。`probe` 的路由可以帶查詢參數，不要帶開頭斜線。
- **觀察「哪些台被放上畫布」。** Twitch 播放器是 `src` 含 `player.twitch.tv/?channel=<頻道>` 的 iframe，聊天室是 `src` 含 `/embed/<頻道>/chat` 的 iframe；YouTube 播放器沒有 iframe（`iframe_api` 被擋），只能看 `src` 含 `youtube.com/live_chat?v=<影片ID>` 的聊天室 iframe。
- **按分享。** 先把滑鼠移到視窗最下緣中間（約 x=720、y=897），等 `[data-island-fn="share"]` 高度大於 0，再點它。
- **看提示。** 提示是 sonner toast：`[data-sonner-toast][data-type=success|error]`。文字隨語言變，只當觀察結果。
- **看剪貼簿。** journey 內用 `ctx.readClipboard()`／`ctx.writeClipboard(text)`（見 `../SKILL.md`）。
- **看 prompt。** 用 `ctx.actTakingPrompt(label, fn)`（動作會跳 prompt 時用）或 `ctx.waitForPrompt()`，回傳 `{ type, message, defaultPrompt }`。

### Scenario → journey

journey 的每個 `expect`／`check` 步驟說明文字都以 `[Scenario: <名稱>]` 開頭，可以直接搜尋。

| Requirement | Scenario | journey id |
|---|---|---|
| 開啟分享連結會把連結裡的直播放上畫布 | 一個 Twitch 頻道、不帶聊天室 | `share-link-open` |
| | 帶 chat=1 時聊天室一起出現 | `share-link-open` |
| | 多個頻道 | `share-link-open` |
| | 連結含 YouTube 影片 | `share-link-open` |
| 分享連結處理完後網址換回乾淨的畫布路徑 | 繁中網址保留語言前綴 | `share-link-clean-url-zh` |
| | 英文網址 | `share-link-clean-url-en` |
| 分享連結取代畫布上原有的直播 | 原本正在看別台 | `share-link-replaces-existing` |
| 分享連結的清單容錯 | 不合法的項目被忽略 | `share-link-tolerance` |
| | 重複與大小寫不同的同一台只出現一次 | `share-link-tolerance` |
| | 超過 16 台 | `share-link-over-limit` |
| | 沒有任何合法項目 | `share-link-no-valid-items` |
| 分享按鈕把目前畫布組成連結並複製 | 有直播與聊天室時複製連結 | `share-link-button` |
| | 複製出來的連結可以還原同一個畫布 | `share-link-button` |
| 空畫布不能分享 | 空畫布按分享 | `share-link-empty-canvas` |
| 無法寫入剪貼簿時讓使用者手動複製 | 剪貼簿權限被拒 | `share-link-clipboard-denied` |

## Gotchas

- 「沒有出現」的斷言一定要先等到正面條件（目標播放器已出現、網址已換回乾淨路徑）再檢查，否則頁面剛載入時什麼都沒有，會假通過。`urlIsClean` 就是「連結處理完」的訊號；但清單沒有合法項目時網址不會被清掉，那個 Scenario 改等中央搜尋框。
- 連結一律走 `page.goto`（完整重新載入）：`?streams=` 是在模組載入時快照的，站內導覽不會觸發。
- 分享按鈕產生的連結固定是 `<origin>/canvas?streams=…`，繁中使用者也一樣不帶 `/zh-TW`（`design.md` 記為「觀察到但不處理」）；日後改成帶語言前綴時這兩個 Scenario 的預期值要跟著改。
- 剪貼簿：`clipboard: 'allow'` 用 `Browser.grantPermissions`（`clipboardReadWrite`、`clipboardSanitizedWrite`），`'deny'` 用 `Browser.setPermission` 設成 denied，都以「該分頁自己的 browser context」為範圍。這是瀏覽器真的允許或拒絕，頁面程式沒有被換掉。
- `window.prompt` 開著時頁面會卡住：實測直接 `await page.clickEl(…)` 觸發 prompt 的點擊會一直等下去，整個 run 卡死。跳 prompt 的動作要用 `ctx.actTakingPrompt`，它不等動作結束就先取走並關掉對話框。
- 同一毫秒內連續加入多台 Twitch 時，`useStreamStore.addStream` 用 `Date.now()` 當串流 ID，會撞號；連結列 17 台時，畫布上 16 個播放器只有約 14 個不重複的頻道（同 ID 的兩台顯示成同一個頻道），所以 `share-link-over-limit` 的「前 16 個頻道都出現」不成立；Twitch 的 `addStream` 沒有任何 I/O，這不只是假資料造成的。2 台的「多個頻道」Scenario 理論上也可能撞到，目前跑過幾次都通過。
- 複製出來的連結要在全新分頁驗證：用 `ctx.fresh()`，它開一個新的 browser context，起始狀態和基準狀態相同。
- 這個功能的單元測試在 `tests/utils/shareLink.test.ts`（解析細節），journey 只證明這些規則在真的頁面上成立。
