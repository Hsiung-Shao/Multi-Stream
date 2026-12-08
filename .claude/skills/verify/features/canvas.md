# 畫布

畫布（`/canvas`）是觀看頁：使用者貼上直播網址或搜尋頻道，直播與聊天室就排進畫面；內容存在瀏覽器本機，重新整理後會問要不要恢復。

## Sub-features

- `canvas-empty` 空畫布顯示中央搜尋框與功能介紹。
- `canvas-add-url` 在搜尋框貼 Twitch 網址後送出，畫布出現該頻道的播放器與聊天室。
- `canvas-restore` 有直播時重新整理，跳出「恢復上次的觀看畫面？」，按恢復後直播回來。
- `canvas-island` 動態島（下緣）提供新增、布局、媒體控制、收藏、分享、全螢幕、清空、說明、首頁、設定。只有分享按鈕有 journey（見 [分享畫布連結](./share-link.md)），其餘尚無。

## How to get to it (user POV)

- 首頁導覽列的「前往 Canvas」。
- 直接開 `/canvas`（繁中 `/zh-TW/canvas`）。
- 帶 `?streams=` 的分享連結：行為、Scenario 與 journey 見 [分享畫布連結](./share-link.md)。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（空的 `localStorage`）。

- **整條跑。** `node .claude/skills/verify/verify.mjs run canvas-add-stream`。最後一行 `VERIFY PASS（1/1）`。
- **空畫布。** 開 `/canvas`。中央有一個含 `input[type=text]` 與 `button[type=submit]` 的 `form`（不在 `[data-tour="island-search"]` 裡），頁面上沒有 `iframe[src*="player.twitch.tv"]`。
- **貼網址。** 點中央輸入框，輸入 `https://www.twitch.tv/demo_channel`，按送出鈕。出現 `src` 含 `player.twitch.tv` 與 `channel=demo_channel` 的 iframe，以及 `src` 含 `/embed/demo_channel/chat` 的 iframe。
- **重新整理。** 再開一次 `/canvas`。出現 `[role=alertdialog]`（或不是 `aria-labelledby=room-prompt-title` 的 `[role=dialog]`），標題是「恢復上次的觀看畫面？」，此時畫布還沒有播放器。
- **恢復。** 按對話框最後一顆有文字的按鈕。`channel=demo_channel` 的 iframe 回到畫布。
- **找選擇器。** `node .claude/skills/verify/verify.mjs probe canvas --eval="[...document.querySelectorAll('[data-island-fn]')].map(b=>b.dataset.islandFn)"`。

## Gotchas

- 動態島平常收在畫面下緣，它的搜尋框點不到；空畫布用中央的大搜尋框，要用動態島就先把滑鼠移到視窗最下緣中間等它浮出。
- 「試試新版畫布」提示也是 `role=dialog`，會和恢復對話框同時出現；要用 `aria-labelledby=room-prompt-title` 排除它。
- 重新整理後直播不會自動回來，要先回答恢復對話框。這是產品行為（偵測到剛剛還在看的串流才會問）。
- 播放器與聊天室是假頁面（`player.twitch.tv`、`www.twitch.tv/embed/*/chat` 被替換），只能證明「排進畫布」，不能證明真的播得出來。YouTube 的 `iframe_api` 會被擋。
- 送出後排版要一點時間，用 `expect` 等 iframe 出現，不要用固定秒數。
