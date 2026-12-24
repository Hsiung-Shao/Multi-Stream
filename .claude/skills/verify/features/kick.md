# Kick 直播

貼上 Kick 頻道網址後，Kick 官方播放器與聊天室排進畫布，和 Twitch、YouTube 一起看。Kick 的播放器不讓外部控制：靜音靠換一個新的播放器達成，音量只能在播放器裡調。規格在 `openspec/changes/add-kick-watch/specs/kick-streams/spec.md`（歸檔後是 `openspec/specs/kick-streams/spec.md`）。

## Sub-features

- `kick-add` 貼 `kick.com/<頻道>`、`player.kick.com/<頻道>`（可省略 https、不分大小寫）加入；只打名稱仍是 Twitch；重新整理後可恢復。
- `kick-unsupported` 錄影、剪輯、站內功能頁顯示 Kick 專用訊息。
- `kick-mute` 單路靜音（滑鼠停在視窗上按 M）、全部靜音、總音量 0、第一次互動後開聲音；切換不增加上一頁紀錄。
- `kick-volume` 媒體控制不列出 Kick，只有 Kick 時改顯示說明；手機版沒有推桿；播放器下方與總音量旁一直有音量提示。
- `kick-resize` 內部寬度至少 800px，窄的視窗等比例縮小。
- `kick-uncovered` 本站的按鈕與文字不疊在播放器上（一般畫布、房間模式、放大）。
- `kick-chat` 聊天室內嵌、另開視窗、共用聊天室與合併聊天室的分頁。
- `kick-labels` 平台標示色、快速收藏略過 Kick。

## How to get to it (user POV)

- 畫布中央或動態島的搜尋框、手機版的新增串流視窗：貼 Kick 頻道網址。
- 分享連結 `/canvas?streams=ki:<頻道>`（見 [分享畫布連結](./share-link.md)）。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 大部分 journey 用 `storage` 放 `userSettings.autoMuteNewStream=false`：新直播預設會靜音，不關掉就驗不到「有聲」。

- **整組跑。** `node .claude/skills/verify/verify.mjs run kick-add kick-unsupported-url kick-mute kick-mute-history kick-first-interaction kick-volume kick-mobile kick-mobile-landscape kick-resize kick-uncovered kick-collapsed-tab kick-edge-dock kick-room kick-room-stage kick-chat kick-platform-colors kick-quick-save`。最後一行 `VERIFY PASS（17/17）`。
- **看靜音狀態。** 播放器是 `src` 為 `https://player.kick.com/<頻道>?autoplay=true&muted=<true|false>` 的 iframe，靜音看網址的 `muted`。
- **看有沒有重新載入。** 先在 iframe 元素上放記號（`f.__tag = true`），重新載入會換成新元素，記號就不見。
- **看有沒有遮住播放器。** `kickUncovered` 列出和播放器重疊、看得到的本站元素；`kick-uncovered` 有一步在 Twitch 視窗上對照，證明 hover 工具列在這個環境出得來。

### Scenario → journey

每個步驟的說明文字以 `[Scenario: <名稱>]` 開頭。

| Scenario | journey |
|---|---|
| 貼上頻道網址、不帶 https 的網址、同一個頻道加兩次、只輸入名稱、重新整理後恢復 | `kick-add` |
| 錄影網址、剪輯網址、站內功能頁、不支援的網址 | `kick-unsupported-url` |
| 單路靜音、全部靜音再解除、在播放器裡開了聲音後全部靜音 | `kick-mute` |
| 切換靜音後按上一頁 | `kick-mute-history` |
| 從分享連結開啟且還沒有操作過頁面 | `kick-first-interaction` |
| 媒體控制不列出 Kick、兩路直播中間隔著 Kick 時排序、畫布上只有 Kick、總音量旁的說明、調整總音量、總音量調到 0 再調回 | `kick-volume` |
| 手機版、手機版總音量調到 0 | `kick-mobile`（直向）、`kick-mobile-landscape`（橫向） |
| 靜音的視窗拖小、視窗放大 | `kick-resize` |
| 一般畫布、播放器下方的音量提示 | `kick-uncovered`、`kick-room` |
| 聊天室收合後的展開標籤 | `kick-collapsed-tab` |
| 邊緣停靠型動態島 | `kick-edge-dock` |
| 房間模式、合併聊天室開著 | `kick-room` |
| 房間模式的舞台是 Kick | `kick-room-stage` |
| 另開視窗、聊天室下方的發言提示、共用聊天室切換到 Kick | `kick-chat` |
| 三個平台並列 | `kick-platform-colors` |
| 混合平台、只有 Kick | `kick-quick-save` |

## Gotchas

- 播放器是假頁面，只能證明網址與版面正確，不能證明真的有聲音。真的 Kick 要用有畫面的 Chrome 另外測。
- `page.eval` 會帶使用者手勢，讀一次就把頁面變成「已互動」。`kick-first-interaction` 改用 `userGesture: false` 直接呼叫 `Runtime.evaluate`，並檢查 `hasBeenActive` 仍是 false；在這條 journey 裡不要用 `expect`。
- 放大與還原有 0.15 秒動畫，馬上點工具列會點空。
- 靜音 journey 在「只改既有 iframe 的 `src`」的實作下會失敗（2026-12-22 變異確認），那種寫法會讓上一頁紀錄變多。
