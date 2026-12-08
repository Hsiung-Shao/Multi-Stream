## 1. harness 能力

- [ ] 1.1 `verify.mjs`：journey 可宣告剪貼簿權限（允許或拒絕），由 harness 對該分頁的 browser context 設定
- [ ] 1.2 `verify.mjs`：提供讀寫剪貼簿的 ctx 方法，以及取得並關閉 `window.prompt` 對話框的 ctx 方法

## 2. journey（每條對應 spec 的 Scenario）

- [ ] 2.1 開啟連結：一個 Twitch 頻道不帶聊天室、帶 `chat=1`、多個頻道、含 YouTube 影片
- [ ] 2.2 網址換回乾淨路徑：繁中保留 `/zh-TW`、英文 `/canvas`
- [ ] 2.3 取代原有直播且不詢問恢復
- [ ] 2.4 清單容錯：不合法項目、重複與大小寫、超過 16 台、沒有任何合法項目
- [ ] 2.5 分享按鈕：複製連結與提示、複製出來的連結可還原
- [ ] 2.6 空畫布按分享：提示且剪貼簿不變
- [ ] 2.7 剪貼簿被拒：prompt 對話框預填連結

## 3. 驗證地圖

- [ ] 3.1 新增 `features/share-link.md`，更新 `features/README.md` 與 `features/canvas.md` 的入口說明
- [ ] 3.2 `SKILL.md` 補上新的 ctx 方法與把手

## 4. 收尾

- [ ] 4.1 破壞對照：暫時改壞分享連結的一處行為，確認對應 journey 失敗，再還原
- [ ] 4.2 `verify.mjs run all`（繁中與英文）、`npm run build`、`npm run test -- --run` 全過
