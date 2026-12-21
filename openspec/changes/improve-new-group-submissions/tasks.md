## 1. 共用的團體比對

- [ ] 1.1 團體清單查詢改成包含所有類型，回傳名稱、類型、地區與讀取狀態；表單的輸入建議維持只列企業勢與社團
- [ ] 1.2 新增同名與相近比對的純函式與單元測試（大小寫、前後空白、全形、標點、過短的名稱、最多 5 個）

## 2. 投稿

- [ ] 2.1 `validateContribution` 接收選填的團體連結並檢查格式，`contribute.js` 存進 `payload.group_url`；補單元測試（留空、格式錯誤、非 http(s)、個人勢不存）
- [ ] 2.2 表單加上新團體說明、相近團體與「團體官網或 X」欄位；切換所屬或改成既有團體後不送出殘留的連結
- [ ] 2.3 en、zh-TW、zh-CN、ja、ko 補上新文案與 `invalid_group_url` 錯誤訊息，跑 `node scripts/local/i18n-audit.mjs`

## 3. 後台審核

- [ ] 3.1 投稿卡片標示既有團體或新團體，顯示團體連結與相近的既有團體；清單讀不到時讓審核者自己選
- [ ] 3.2 新團體的名稱、類型、地區分開填，沒選地區不能核准；更新 `group_unresolved`、`group_exists` 的提示文字與元件測試

## 4. 驗證

- [ ] 4.1 `npm run typecheck`（0 錯誤）、`npm run test -- --run`、`npm run build` 都通過
- [ ] 4.2 verify 第 1 層：新增投稿的功能檔與 journey，驗證投稿表單的每個 Scenario
- [ ] 4.3 verify 第 2 層（本機 Supabase）：驗證後台的每個 Scenario，並查資料庫確認團體、地區與駁回後的結果；結束後刪除測試資料
- [ ] 4.4 手機寬度 375px 檢查表單沒有橫向捲動

## 5. 收尾

- [ ] 5.1 跑 `/interrogate` 與 `/deslop`，處理找到的問題
- [ ] 5.2 更新 Obsidian 的 VTuber 名冊與資料回報決策紀錄
