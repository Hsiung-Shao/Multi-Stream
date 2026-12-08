## 1. harness 能力

- [x] 1.1 `verify.mjs`：journey 可宣告剪貼簿權限（允許或拒絕），由 harness 對該分頁的 browser context 設定
- [x] 1.2 `verify.mjs`：提供讀寫剪貼簿的 ctx 方法，以及取得並關閉 `window.prompt` 對話框的 ctx 方法

## 2. journey（每條對應 spec 的 Scenario）

- [x] 2.1 開啟連結：一個 Twitch 頻道不帶聊天室、帶 `chat=1`、多個頻道、含 YouTube 影片
- [x] 2.2 網址換回乾淨路徑：繁中保留 `/zh-TW`、英文 `/canvas`
- [x] 2.3 取代原有直播且不詢問恢復
- [x] 2.4 清單容錯：不合法項目、重複與大小寫、超過 16 台、沒有任何合法項目
- [x] 2.5 分享按鈕：複製連結與提示、複製出來的連結可還原
- [x] 2.6 空畫布按分享：提示且剪貼簿不變
- [x] 2.7 剪貼簿被拒：prompt 對話框預填連結

## 3. 驗證地圖

- [x] 3.1 新增 `features/share-link.md`，更新 `features/README.md` 與 `features/canvas.md` 的入口說明
- [x] 3.2 `SKILL.md` 補上新的 ctx 方法與把手

## 4. 串流 ID 撞號

- [x] 4.1 單元測試：連續加入多個 Twitch 頻道，每台的 ID 都不重複（修正前會失敗）
- [x] 4.2 `addStream` 產生不重複的 ID（`Date.now()` 與目前最大 ID 加一取較大者）

## 5. 審查（/interrogate）後的修正

- [ ] 5.1 harness：動作期間意外跳出 prompt／alert 時，關掉它並讓 journey 失敗（不能卡死）；每條 journey 加整體逾時；跑完強制結束行程
- [ ] 5.2 journey：五台帶 `chat=1` 只顯示直播
- [ ] 5.3 journey：ID 前後的空白被去掉
- [ ] 5.4 journey：沒有任何合法項目時不影響原本的畫布（出現恢復對話框）
- [ ] 5.5 journey：頻道名有大寫時連結裡是小寫
- [ ] 5.6 `features/share-link.md` 更新成修正後的現況（over-limit 已通過、撞號已修、新 Scenario 的對照）

## 6. 收尾

- [ ] 6.1 破壞對照：暫時改壞分享連結的一處行為，確認對應 journey 失敗，再還原
- [ ] 6.2 `verify.mjs run all`（繁中與英文）、`npm run build`、`npm run test -- --run` 全過
