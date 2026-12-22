## 1. 先確認外部行為

- [x] 1.1 在一般 Chrome（有畫面）用真的 Kick 頻道確認三件事，結果寫回 design：重建 iframe 後在未互動與已互動時的靜音結果、內嵌聊天室需要的 `sandbox` 權杖、寬度經過 800px 上下時不會自己開聲音
- [ ] 1.2 在 Firefox 重複 1.1

## 2. 平台、網址與分享連結

- [x] 2.1 新增 `StreamPlatform` 型別（twitch、youtube、kick）與單一的平台標示表，換掉兩份 `PLATFORM_DOT` 與手機版的二選一
- [x] 2.2 `validateUrl`、`parseStreamUrl`、`isStreamUrl` 支援 Kick，`addStream` 用正規化後的網址；單元測試涵蓋 design 第 7 點的每一列、大小寫、`player.` 與 `kick.com.example.com` 這類假網域
- [x] 2.3 `shareLink` 支援 `ki:`，單元測試涵蓋產生、解析、去重與同名的 Twitch／Kick
- [x] 2.4 更新把 kick 當成不支援例子的測試（`tests/components/useStreamSearchAnalytics.test.tsx`）；`scheduleSubmit.test.ts` 維持不支援

## 3. 播放器

- [x] 3.1 `KickPlayer`：重建 iframe 切換靜音、未互動時先靜音、`ResizeObserver` 縮放；`StreamIframe` 依平台分流
- [x] 3.2 首次互動的判斷抽成共用 hook，Twitch、YouTube 的既有測試照樣通過
- [x] 3.3 單元測試：靜音變了才重建、音量變了不重建、寬度 0／320／800／1200 的縮放結果
- [x] 3.4 一般畫布與房間模式的 Kick 視窗改成工具列獨立一列，不顯示 hover 提示與左下角標籤

## 4. 媒體控制、手機版與收藏

- [x] 4.1 `supportsVolume`；媒體控制的 Kick 那一路隱藏推桿與數字框、顯示說明，靜音、排序、重新整理、移除照常
- [x] 4.2 手機版觀看頁與聊天頁的 Kick 標示與音量說明
- [x] 4.3 快速收藏略過 Kick 並顯示略過數量；只有 Kick 時不顯示成功

## 5. 聊天室

- [x] 5.1 `chatUtils`、`StreamChat`、`ChatPopoutButton` 支援 Kick，平台判斷改成窮舉
- [x] 5.2 共用聊天室、房間模式分頁與聊天室選單列出 Kick；布局縮圖的平台色支援三種

## 6. 安全標頭、文案與文件

- [x] 6.1 `_headers` 兩段與 `functions/lib/security-headers.js` 的 `frame-src` 加入 Kick，`tests/functions/seoEdge.test.ts` 通過
- [x] 6.2 五語介面文案：錯誤訊息、輸入框提示、空白狀態、音量說明、聊天室按鈕、快速收藏；跑 `node scripts/local/i18n-audit.mjs`
- [x] 6.3 五語內容頁：常見問題的平台支援改寫並新增 Kick 的限制（音量、靜音要重新載入、發言要另開視窗、不能收藏）；隱私權第 3 節與服務條款補 Kick；`functions/lib/canvas-edge.js` 的介紹補 Kick，不改 SEO 標題與描述
- [x] 6.4 `docs/ga4-event-dictionary.md`：`stream_start`、`stream_heartbeat` 的平台值加 `kick`

## 7. 自動驗證

- [x] 7.1 verify 第 1 層加入 Kick 假播放器與假聊天室，能讀出每一路的靜音參數、載入次數與內部寬度
- [x] 7.2 新增功能檔 `.claude/skills/verify/features/kick.md` 與 `kick-*` journey，涵蓋 `kick-streams` 的每個 Scenario；靜音相關的 journey 要先確認「拿掉實作會失敗」
- [x] 7.3 `share-link-*` journey 補上 `canvas-share-link` 新增的 5 個 Scenario
- [x] 7.4 `npm run typecheck`（0 錯誤）、`npm run test -- --run`、`npm run build`、`verify.mjs run all`（繁中與 `--lang=en`）都通過

## 8. 真實 Kick 驗證

- [ ] 8.1 桌機 Chrome，2 個 Kick＋1 個 Twitch＋1 個 YouTube 同時播放 10 分鐘：都持續前進，靜音、全部靜音、拖小放大、劇院模式與房間模式的結果符合規格（2026-12-22：2 個 Kick 與 Twitch 播滿 10 分鐘、靜音／縮放／房間模式符合；YouTube 在自動化 Chrome 約 40 秒後變黑，沒有 Kick 時也一樣，四路同播與真 Kick 的劇院模式待一般 Chrome 補測）
- [x] 8.2 桌機 Chrome：Kick 聊天室會跳出新訊息，另開視窗能開
- [ ] 8.3 推 `next`（先問使用者）後，由使用者在真的 iPhone Safari 與 Android Chrome 確認播放、靜音與播放器音量鈕；結果寫回 design 的 Open Questions

## 9. 收尾

- [x] 9.1 跑 `/interrogate` 與 `/deslop`，處理找到的問題
- [x] 9.2 更新 vault：Kick 筆記補 1.1、1.2、8.x 的結果，新增決策紀錄（重建 iframe、800px 縮放、工具列獨立一列、快速收藏不存成 `other`）
