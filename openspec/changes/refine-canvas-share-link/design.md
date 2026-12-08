## Context

`src/App.tsx` 在模組載入時用 `parseShare` 快照 `?streams=`;解析不出任何合法項目時回 `null`,之後就完全當成一般的 `/canvas`,所以網址上的 query 沒有人清。合法連結則在套用完後 `history.replaceState` 換成 `cleanPath('canvas')`。

語言偵測順序是網址前綴 → `localStorage` 的 `i18nextLng` → 瀏覽器語言(`src/i18n/i18n.ts`)。`buildShareUrl` 固定輸出 `<origin>/canvas?…`。

## Goals / Non-Goals

**Goals:**
- 壞掉的分享連結不留在網址列。
- 「連結不帶語言前綴、跟著收件人語言」有規格與 journey。

**Non-Goals:**
- 不提示使用者「這條連結沒有可開啟的直播」(使用者選擇只換網址)。
- 不新增含聊天室的版型。
- 不改 `parseShare` 的回傳型別:它回 `null` 代表「當成一般網址」,其他呼叫端與測試都依賴這點。

## Decisions

- **在 App.tsx 另外快照「網址帶了 `streams` 參數但沒有合法項目」**,等 `page_view` 送出後做 `replaceState`,畫布的處理照走原本的 else 分支。替代方案是讓 `parseShare` 回傳空清單,但那會讓「當成一般網址」的判斷散到每個呼叫端(第一輪的破壞對照正好證明這樣會弄丟恢復對話框)。
- **整個 query 一起換掉**,和合法連結的做法一致(合法連結也是換成不帶 query 的乾淨路徑)。只有網址帶 `streams` 參數時才換;一般的 `/canvas?utm_…` 不受影響。
- **語言不改程式**,只補規格與 journey。

## Risks / Trade-offs

- 壞連結上若同時帶其他參數(例如 `utm_source`)會一起被清掉 → 與合法連結現有行為一致。GA 的 `page_view` 是在 `initGA()` 完成後才讀 `location`,所以換網址要排在它後面(`.finally`),否則 `page_view` 會送出清掉後的網址、utm 從 GA 消失。第一版在同一個 effect 裡同步換網址就踩到這點,由 interrogate 的審查者量出來。
