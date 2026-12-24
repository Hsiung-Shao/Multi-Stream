# 分享畫布連結

使用者把目前畫布上的直播組成一條 `/canvas?streams=tw:<頻道>,yt:<影片ID>,ki:<Kick 頻道>[&chat=1]` 連結分享出去；別人開啟連結時，畫布清掉原有直播、依序加入連結裡的直播，並把網址換回乾淨的畫布路徑。規格在 `openspec/specs/canvas-share-link/spec.md`（歸檔後是 `openspec/specs/canvas-share-link/spec.md`）。

## Sub-features

- `share-open` 開啟連結：Twitch 頻道（帶或不帶 `chat=1`）、多個頻道、YouTube 影片、五台帶 `chat=1` 只顯示直播（沒有含聊天室的版型）。
- `share-clean-url` 處理完網址換回 `/canvas`（繁中 `/zh-TW/canvas`），沒有查詢參數。
- `share-replace` 連結取代畫布上原有的直播，且不問「恢復上次的觀看畫面？」。
- `share-tolerance` 清單容錯：忽略不合法項目、ID 前後空白去掉、重複與大小寫只算一台、最多 16 台、沒有合法項目時當一般畫布網址（空畫布維持空白；原本有直播時照常問是否恢復）。
- `share-button` 動態島「分享畫布」：複製連結、成功提示、頻道名在連結裡是小寫、空畫布提示、剪貼簿被拒時的 prompt 對話框。

## How to get to it (user POV)

- 直接開 `/canvas?streams=…`（繁中 `/zh-TW/canvas?streams=…`）。
- 動態島的分享按鈕 `[data-island-fn="share"]`（桌機畫布）。手機版與房間模式的分享入口不在這份驗證裡，尚無 journey。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（空的 `localStorage`、空畫布）。
- 需要剪貼簿的 journey 在定義裡宣告 `clipboard: 'allow'`（或 `'deny'`），由 harness 設定該分頁的權限，不用手動處理。

- **整組跑。** `node .claude/skills/verify/verify.mjs run share-link-open share-link-clean-url-zh share-link-clean-url-en share-link-replaces-existing share-link-tolerance share-link-over-limit share-link-no-valid-items share-link-button share-link-lowercase share-link-empty-canvas share-link-clipboard-denied share-link-no-lang-prefix share-link-recipient-language share-link-recipient-language-en share-link-kick`。全過時最後一行是 `VERIFY PASS（15/15）`；目前 15 條全過（28 個 Scenario 都有對應的步驟，見下表）。繁中與 `--lang=en` 各跑一次；`share-link-clean-url-zh`／`-en` 自己固定語言，不受 `--lang` 影響。
- **哪裡壞了會看到什麼。** 步驟失敗印 `✗ 預期不成立：[Scenario: …] …`（或 `✗ 動作失敗：…`），最後一行 `VERIFY FAIL（…）`，結束碼 1，`report.json` 照寫。分享按鈕在剪貼簿寫入壞掉時會多跳一個 `window.prompt`：沒走 `actTakingPrompt` 的步驟會看到 `預期外的 JS 對話框（prompt）：「…」，預填「…」`，harness 已幫你關掉它，不會卡住。
- **看連結實際長怎樣。** `node .claude/skills/verify/verify.mjs probe "canvas?streams=yt:dQw4w9WgXcQ,tw:demo_channel&chat=1" --wait=6000`。`probe` 的路由可以帶查詢參數，不要帶開頭斜線。
- **觀察「哪些台被放上畫布」。** Twitch 播放器是 `src` 含 `player.twitch.tv/?channel=<頻道>` 的 iframe，聊天室是 `src` 含 `/embed/<頻道>/chat` 的 iframe；YouTube 播放器沒有 iframe（`iframe_api` 被擋），只能看 `src` 含 `youtube.com/live_chat?v=<影片ID>` 的聊天室 iframe。
- **按分享。** 先把滑鼠移到視窗最下緣中間（約 x=720、y=897），等 `[data-island-fn="share"]` 高度大於 0，再點它。
- **看提示。** 提示是 sonner toast：`[data-sonner-toast][data-type=success|error]`。文字隨語言變，只當觀察結果。
- **看剪貼簿。** journey 內用 `ctx.readClipboard()`／`ctx.writeClipboard(text)`（見 `../SKILL.md`）。
- **看 prompt。** 用 `ctx.actTakingPrompt(label, fn)`（動作會跳 prompt 時用）或 `ctx.waitForPrompt()`，回傳 `{ type, message, defaultPrompt }`。沒有用這兩個接住的 prompt／alert／confirm 都算預期外，會讓當下的步驟失敗。

### Scenario → journey

journey 的每個 `expect`／`check` 步驟說明文字都以 `[Scenario: <名稱>]` 開頭，可以直接搜尋。28 個 Scenario 與 spec 一一對應（20～23 是 refine-canvas-share-link 加的，24～28 是 add-kick-watch 加的）：

| # | Requirement | Scenario | journey id | 判定的步驟 |
|---|---|---|---|---|
| 1 | 開啟分享連結會把連結裡的直播放上畫布 | 一個 Twitch 頻道、不帶聊天室 | `share-link-open` | 只有 `demo_channel` 一個播放器；網址乾淨後 `noTwitchChats`（有播放器、0 個聊天室） |
| 2 | | 帶 chat=1 時聊天室一起出現 | `share-link-open` | 播放器與聊天室 iframe 都在 |
| 3 | | 多個頻道 | `share-link-open` | `demo_channel`、`night_radio` 兩個播放器 |
| 4 | | 五台帶 chat=1 只顯示直播 | `share-link-open` | `ch01…ch05` 五個播放器、0 個聊天室（前後各有 4 台、6 台的對照步驟，證明聊天室在這個環境出得來） |
| 5 | | 連結含 YouTube 影片 | `share-link-open` | `youtube.com/live_chat?v=dQw4w9WgXcQ` 的聊天室 iframe |
| 6 | 分享連結處理完後網址換回乾淨的畫布路徑 | 繁中網址保留語言前綴 | `share-link-clean-url-zh` | 路徑是 `/zh-TW/canvas`、無查詢參數 |
| 7 | | 英文網址 | `share-link-clean-url-en` | 路徑是 `/canvas`、無查詢參數 |
| 8 | 分享連結取代畫布上原有的直播 | 原本正在看別台 | `share-link-replaces-existing` | 只剩 `demo_channel`、沒有 `night_radio`、沒有恢復對話框 |
| 9 | 分享連結的清單容錯 | 不合法的項目被忽略 | `share-link-tolerance` | 只有 `demo_channel` 一個播放器 |
| 10 | | ID 前後的空白被去掉 | `share-link-tolerance` | `streams=tw:%20demo_channel` 出現 `demo_channel` 的播放器 |
| 11 | | 重複與大小寫不同的同一台只出現一次 | `share-link-tolerance` | 只有一個 `demo_channel` 播放器 |
| 12 | | 超過 16 台 | `share-link-over-limit` | 16 個頻道 `ch01…ch16` 的播放器、沒有 `ch17` |
| 13 | | 沒有任何合法項目 | `share-link-no-valid-items` | 空畫布搜尋框在、0 個播放器 |
| 14 | | 沒有任何合法項目時不影響原本的畫布 | `share-link-no-valid-items` | 先用搜尋框加入 `night_radio`，再開 `streams=bad,xx:foo`，出現「恢復上次的觀看畫面？」對話框（排除 `room-prompt-title` 那個提示） |
| 15 | 分享按鈕把目前畫布組成連結並複製 | 有直播與聊天室時複製連結 | `share-link-button` | 剪貼簿 = `<base>/canvas?streams=tw:demo_channel&chat=1`、success toast |
| 16 | | 頻道名有大寫時連結裡是小寫 | `share-link-lowercase` | 輸入 `https://www.twitch.tv/DEMO_CHANNEL`（畫布上的 iframe 實際是大寫 `DEMO_CHANNEL`），剪貼簿 = `…streams=tw:demo_channel&chat=1` |
| 17 | | 複製出來的連結可以還原同一個畫布 | `share-link-button` | 全新分頁（`ctx.fresh()`）開剪貼簿裡的連結，出現 `demo_channel` 的播放器與聊天室 |
| 18 | 空畫布不能分享 | 空畫布按分享 | `share-link-empty-canvas` | error toast、剪貼簿仍是 `sentinel` |
| 19 | 無法寫入剪貼簿時讓使用者手動複製 | 剪貼簿權限被拒 | `share-link-clipboard-denied` | `actTakingPrompt` 取得 prompt，預填 = `<base>/canvas?streams=tw:demo_channel&chat=1` |
| 20 | 分享連結的清單容錯 | 沒有任何合法項目時網址換回乾淨路徑 | `share-link-no-valid-items` | 開 `streams=bad,xx:foo` 後路徑是 `/zh-TW/canvas`（`--lang=en` 時是 `/canvas`）、無查詢參數；空畫布與原本有直播各驗一次 |
| 21 | 分享按鈕把目前畫布組成連結並複製 | 繁中介面複製的連結不帶語言前綴 | `share-link-no-lang-prefix`（固定繁中） | 在 `/zh-TW/canvas` 按分享，剪貼簿 = `<base>/canvas?streams=tw:demo_channel&chat=1` |
| 22 | 分享連結跟著收件人的語言 | 偏好繁中的收件人開啟連結 | `share-link-recipient-language` | `localStorage.i18nextLng=zh-TW`、瀏覽器語言 `en-US` 開無前綴連結：播放器出現、路徑變 `/zh-TW/canvas`、`<html lang>` 是 `zh-TW` |
| 23 | | 偏好英文的收件人開啟連結 | `share-link-recipient-language-en` | 偏好 `en`、瀏覽器語言 `zh-TW`：路徑維持 `/canvas`、`<html lang>` 是 `en` |
| 24 | 開啟分享連結會把連結裡的直播放上畫布 | 連結含 Kick 頻道 | `share-link-kick` | `demo_kick` 的 Kick 播放器與 `demo_channel` 的 Twitch 播放器 |
| 25 | | Kick 頻道帶 chat=1 | `share-link-kick` | 播放器與 `kick.com/popout/demo_kick/chat` |
| 26 | 分享連結的清單容錯 | 大小寫不同的 Kick 頻道只出現一次 | `share-link-kick` | 只有一個 Kick 播放器 |
| 27 | | 同名的 Twitch 與 Kick 頻道是不同的兩台 | `share-link-kick` | 兩個平台各一個 `demo_channel` 播放器 |
| 28 | 分享按鈕把目前畫布組成連結並複製 | 畫布上有 Kick 直播時複製連結 | `share-link-kick` | 剪貼簿 = `<base>/canvas?streams=ki:demo_kick&chat=1`、success toast |

第 17 個 Scenario 用的是第 15 個（有直播與聊天室時複製連結）複製到的連結。

## Gotchas

- 「沒有出現」的斷言一定要先等到正面條件（目標播放器已出現、網址已換回乾淨路徑）再檢查，否則頁面剛載入時什麼都沒有，會假通過。`urlIsClean` 就是「連結處理完」的訊號；但清單沒有合法項目時網址不會被清掉，那個 Scenario 改等中央搜尋框。
- 連結一律走 `page.goto`（完整重新載入）：`?streams=` 是在模組載入時快照的，站內導覽不會觸發。
- 分享按鈕產生的連結固定是 `<origin>/canvas?streams=…`，繁中使用者也一樣不帶 `/zh-TW`（`design.md` 記為「觀察到但不處理」）；日後改成帶語言前綴時這兩個 Scenario 的預期值要跟著改。
- 剪貼簿：`clipboard: 'allow'` 用 `Browser.grantPermissions`（`clipboardReadWrite`、`clipboardSanitizedWrite`），`'deny'` 用 `Browser.setPermission` 設成 denied，都以「該分頁自己的 browser context」為範圍。這是瀏覽器真的允許或拒絕，頁面程式沒有被換掉。
- `window.prompt` 開著時頁面 JS 與輸入事件都被卡住（連 `Runtime.evaluate` 都不回）。預期會跳 prompt 的動作（剪貼簿被拒）要用 `ctx.actTakingPrompt`，它不等動作結束就先取走並關掉對話框。**沒預期卻跳出來**（例如產品的剪貼簿寫入壞了，`share-link-button` 的按分享就會跳 prompt）時，harness 立刻關掉對話框、讓當下的 `act`／`expect`／`check` 失敗並寫出對話框的類型與內容，不會再卡死；journey 另有整體逾時（預設 120 秒，`share-link-*` 最慢的 `share-link-open` 約 7 秒，`share-link-over-limit` 約 1 秒）。
- 連結列很多台時，畫布上的播放器數量取決於串流 ID 是否唯一：`useStreamStore.addStream` 曾用 `Date.now()` 當 ID，同一毫秒連續加入會撞號、畫布上出現重複的頻道（17 台連結只剩約 14 個不重複的頻道）。已在 c5834541 改成「`Date.now()` 與目前最大 ID 加一取較大者」，`share-link-over-limit` 現在通過；`tests/store` 有對應的單元測試。若這條 journey 又失敗，先看 `[觀察]` 那一步印出的 `count`／`unique`／`channels`，區分是「重複頻道」還是「數量不對」。
- 畫布上的頻道名保留使用者輸入的大小寫（輸入 `DEMO_CHANNEL` 時播放器與聊天室 iframe 的頻道參數都是 `DEMO_CHANNEL`），只有分享連結序列化時轉小寫；所以 `share-link-lowercase` 的前置等待不分大小寫，判定看剪貼簿。
- 五台帶 `chat=1` 只顯示直播的實測：5 個播放器、0 個聊天室；4 台與 6 台則每台都有聊天室（只有 1、2、3、4、6 台有含聊天室的版型）。`share-link-open` 把 4 台、6 台當 `[觀察]` 對照步驟，避免「沒有聊天室」其實是聊天室在這個環境根本出不來。
- 「沒有任何合法項目時不影響原本的畫布」要靠使用者路徑做前置（用搜尋框加入 `night_radio`、再整頁重新載入），不要直接寫 localStorage 造狀態；恢復對話框要排除 `aria-labelledby=room-prompt-title` 的「試試新版畫布」提示。
- 複製出來的連結要在全新分頁驗證：用 `ctx.fresh()`，它開一個新的 browser context，起始狀態和基準狀態相同。
- 這個功能的單元測試在 `tests/utils/shareLink.test.ts`（解析細節），journey 只證明這些規則在真的頁面上成立。
- 連結不帶語言前綴是刻意的：語言偵測順序是網址前綴 → `localStorage.i18nextLng` → 瀏覽器語言，無前綴的連結才會跟著收件人。`share-link-recipient-language` 用 journey 的 `storage` 欄位放語言偏好，這是「收件人的瀏覽器狀態」，不是替畫布造前置資料。
- 5 台或 7 台以上帶 `chat=1` 沒有聊天室不是分享連結的問題：畫布沒有這些台數的含聊天室版型，用搜尋框加到第 5 台也一樣。要改的話是畫布排版的另一個 change。
- headless Chromium 的瀏覽器語言跟著作業系統（這台是 zh-TW）。要證明「讀的是儲存的偏好」，journey 要用 `acceptLanguage` 把瀏覽器語言設成和偏好不同，否則偏好沒被讀到也會通過。
- `share-link-no-valid-items` 有一步 `[不變的行為]` 從 console 讀 mock 模式的 GA `page_view`，確認它帶的是原始網址。壞連結的換網址必須排在 `page_view` 之後。
