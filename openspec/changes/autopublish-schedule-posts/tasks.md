## 1. 修復來源

- [x] 1.1 X 改讀 `/media` 端點，失敗的帳號排到最後再試，逐帳號記錄上次成功時間；補單元測試
- [x] 1.2 第三方文字依字元截斷，不再產生半個 emoji；補單元測試

## 2. 資料庫

- [x] 2.1 migration：`platform_tbd`、批次表、貼文的批次與被取代場次紀錄、`skipped` 狀態
- [x] 2.2 `schedule_post_publish`、`schedule_batch_revert`、`schedule_posts_health`
- [x] 2.3 合併加上一對一 3 小時規則，指紋範圍同步；快照與團體嵌入函式帶出 `platform_tbd`
- [x] 2.4 在獨立的本機資料庫跑 SQL 測試，並和改動前的合併結果對照

## 3. 排程腳本

- [x] 3.1 規則：平台未定、時間未定直接上架、31 天與明寫月日、星期檢查、休息日取代
- [x] 3.2 第二次讀圖：挑選、指示檔、逐日比對、沒有結果時的處理
- [x] 3.3 `apply` 改走 `schedule_post_publish`，記錄批次與來源掃描率；新增 `revert` 與 `health` 指令
- [x] 3.4 排程任務說明的新版草稿與 README

## 4. 前端與 Edge Functions

- [x] 4.1 快照帶出 `platform_tbd`，社群預告不再產生「也在」標籤
- [x] 4.2 卡片、時段列、篩選、觀看選擇、個人週表頁；結構化資料不再輸出 `watch?v=post:…`
- [x] 4.3 嵌入小工具與個人頁的伺服器端內容
- [x] 4.4 後台總覽的排程健康燈；公開狀態端點帶出同一份狀態
- [x] 4.5 五種語言文案，跑 `node scripts/local/i18n-audit.mjs`

## 5. 驗證

- [x] 5.1 `npm run typecheck` 0 錯誤，`npm run test -- --run`、`npm run build` 通過
- [x] 5.2 verify 第 1 層：平台未定的每個 Scenario
- [x] 5.3 本機資料庫跑完整流程：上架、取代、合併、復原、健康檢查，並查資料庫確認
- [x] 5.4 用 83 張已上架週表、47 張曾送審週表與 6 張沒看過的日本週表，比較改動前後的精度與上架率
- [x] 5.5 量快照大小與查詢時間的前後差

## 6. 收尾

- [x] 6.1 跑 `/interrogate` 與 `/deslop`，處理找到的問題
- [x] 6.2 更新 Obsidian 的排程讀圖、fxtwitter 筆記與決策紀錄
