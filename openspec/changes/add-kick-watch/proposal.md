## Why

本站只能看 Twitch 與 YouTube，貼上 Kick 網址會顯示不支援。2026-12-22 的研究確認 Kick 官方播放器可以直接嵌入、9 路同時播放正常，不需要金鑰，也不用改資料庫，所以先做「看得到、讀得到聊天室」，用實際使用量決定要不要往下做。

Kick 播放器沒有任何外部控制介面，和另外兩個平台差很多：本站調不了它的音量，靜音要重新載入（約 2 秒）。這份提案把這些限制做成畫面上看得懂的行為。

## What Changes

- 貼上 `kick.com/<頻道名>` 或 `player.kick.com/<頻道名>` 可以把 Kick 直播加入畫布，並配上 Kick 聊天室。錄影、剪輯與站內功能頁的網址明確顯示不支援。
- 單路靜音、全部靜音、快捷鍵與房間模式的焦點靜音對 Kick 有效，做法是重新載入那一路。
- 媒體控制裡 Kick 沒有音量推桿，改顯示「音量請在播放器調整」；總音量不影響 Kick，調到 0 時才會跟著靜音。
- 視窗再小，Kick 播放器內部都維持至少 800px 寬再縮小顯示。Kick 播放器縮到 768px 以下會自己開聲音，這樣可以避開。
- Kick 視窗的工具列改成播放器上方獨立一列（代價是約 36px 高度），不疊在播放器上。Kick 條款不准遮住播放器，而它的標誌與播放鍵剛好在本站懸浮工具的位置。
- Kick 聊天室可以閱讀；發言要用「另開視窗」。合併聊天室仍只合併 Twitch。
- 分享連結多一種前綴 `ki:`。
- 動態島的快速收藏會說明 Kick 沒有被收藏（現在的程式會直接略過、仍顯示成功）。
- 介面文案、常見問題、隱私權與服務條款補上 Kick，五種語言都改。

不做：

- 收藏 Kick、開台通知、觀看人數（階段 2，要 Kick 金鑰與 migration）。
- 用名稱搜尋 Kick。只輸入名稱仍當成 Twitch。
- 週表、名冊、投稿與嵌入小工具（階段 3，先擱置）。
- Kick 的錄影與剪輯、合併聊天室收 Kick。
- 首頁與畫布頁的搜尋結果標題和描述（SEO title／description）。上線後確認穩定再另外改。
- 站上主動推薦 Kick 頻道。

## Capabilities

### New Capabilities

- `kick-streams`: 在畫布與手機版觀看 Kick 直播：加入方式、靜音、音量限制、縮放、工具列位置、聊天室、平台標示，以及快速收藏時的說明。

### Modified Capabilities

- `canvas-share-link`: 分享連結的清單可以包含 Kick 頻道（`ki:<頻道名>`），開啟、容錯與複製都適用。

## Impact

- 程式：`src/utils/streamUtils.ts`、`src/utils/shareLink.ts`、`src/utils/chatUtils.ts`、`src/store/useStreamStore.ts`、新的 Kick 播放器元件、`CanvasStreamContent.tsx`、媒體控制、聊天室、布局縮圖、手機版兩頁、`useIslandQuickActions.ts`。
- 安全標頭：`_headers` 兩段與 `functions/lib/security-headers.js` 的 `frame-src` 加入 `https://player.kick.com`、`https://kick.com`。
- 第三方：使用者加入 Kick 直播後，瀏覽器會直接連到 Kick，隱私權頁要說明。
- 事件：`stream_start` 的 `platform` 與 `stream_heartbeat` 的 `platforms` 會多一個值 `kick`，更新 `docs/ga4-event-dictionary.md`。不新增事件。
- 不動資料庫、不動 Edge Function、不需要金鑰，不增加 Workers 的 API 呼叫。
- 既有的 Twitch、YouTube 行為不變；舊的分享連結照常可用。
