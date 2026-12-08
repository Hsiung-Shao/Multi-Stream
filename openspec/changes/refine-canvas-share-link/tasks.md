## 1. 沒有合法項目時換回乾淨網址

- [x] 1.1 journey:`share-link-no-valid-items` 加上「沒有任何合法項目時網址換回乾淨路徑」(繁中與英文兩種前綴),先確認它在修正前失敗
- [x] 1.2 `src/App.tsx`:網址帶 `streams` 參數但沒有合法項目時,把網址換成乾淨的畫布路徑
- [x] 1.3 單元測試或既有測試確認 `parseShare` 的回傳不變

## 2. 連結不帶語言前綴、跟著收件人語言

- [x] 2.1 journey:固定繁中介面按分享,剪貼簿的連結不帶 `/zh-TW`
- [x] 2.2 journey:語言偏好繁中的人開無前綴連結,播放器出現、網址變 `/zh-TW/canvas`、頁面語言繁中

## 3. 文件與驗證

- [x] 3.1 `features/share-link.md` 的 Scenario 對照表與 Gotchas 更新
- [x] 3.2 破壞對照:拿掉 1.2 的修正、讓 `buildShareUrl` 帶語言前綴,對應的 journey 要失敗
- [x] 3.3 `verify.mjs run all`(繁中與英文)、`npm run build`、`npm run test -- --run`
