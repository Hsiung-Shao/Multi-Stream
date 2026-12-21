## Context

- 投稿的團體名稱是自由文字，存在 `vtuber_contributions.payload.group_name`，前後端都不檢查團體是否存在。
- `approve_vtuber_contribution` 用 `lower(btrim(name))` 比對既有團體，對不到就回 `group_unresolved`。帶 `new_group: { name, kind, nationality }` 時建立團體，同名則回 `group_exists`。
- 後台 API 的 `validateOverrides` 已經分開接收 `new_group` 的三個欄位，只是畫面把 `nationality` 填成 VTuber 的地區。
- 表單的輸入建議只查 `kind in (agency, circle)`。2026-12-22 正式庫有 337 個團體，其中 226 個是 `unverified`，不在建議清單裡，但核准時對得到。

## Goals / Non-Goals

**Goals:**

- 投稿者知道新團體可以送出。
- 審核者打開投稿就看得出要不要建立團體，並且不會不小心建出地區錯誤或重複的團體。

**Non-Goals:**

- 辨認完全不同的寫法（「VSPO」與「ぶいすぽっ！」）。需要別名資料。
- 修改核准函式或團體表。

## Decisions

### 1. 比對放在前端，兩個畫面共用一份團體清單與比對函式

清單查 `vtuber_groups` 的名稱、類型、地區，包含所有類型。表單的輸入建議仍只列企業勢與社團，但判斷「在不在資料庫」要用全部，否則 226 個未查證團體會被誤標成新團體。

- 同名：`trim` 後不分大小寫，和核准函式一致。
- 相近：NFKC 正規化、轉小寫、去掉空白與標點後，至少 2 個字，且其中一方包含另一方。最多列 5 個。

不做後端查詢端點：清單可以公開讀取、只有幾百列，表單本來就會抓。畫面上的判斷只是提示，真正的把關仍是核准函式。

### 2. 清單讀不到時不下判斷

表單不顯示提示，照常能送出。後台顯示讀不到清單，由審核者自己選「既有團體」或「新團體」；選錯時核准函式會回 `group_unresolved` 或 `group_exists`，不會寫進錯的資料。

### 3. 後台依比對結果決定模式，審核者可以改

- 同名 → 既有團體，送 `group_name`。
- 不同名 → 新團體，送 `new_group`。類型預設為投稿的企業勢或社團，可改成未查證；地區空白，選了才能按核准。

地區不預填，因為 VTuber 的地區不一定等於團體的地區，而且預設值容易被直接略過。代價是每個新團體多選一次。

### 4. 團體連結放在 `payload.group_url`

不放 `source_urls`：那裡混著地區證據，審核者分不出哪個是團體的。不加欄位，所以不用 migration。後端用既有的 `normalizeHttpUrl` 檢查，格式錯回 `invalid_group_url`；後台用既有的 `Ext` 顯示，只有 http(s) 會變成連結。

表單只在判定為新團體時顯示這個欄位。之後改成既有團體或個人勢，欄位裡殘留的值不送出。

## Risks / Trade-offs

- 別名認不出來，「VSPO」對不到「ぶいすぽっ！」→ 有常用縮寫的團體建成「ぶいすぽっ！（VSPO）」這種名稱（2026-12-22 使用者裁定），之後填縮寫或本名都會列在相近團體裡。代價是網站上的團體名稱也帶著縮寫。
- 短名稱可能列出不相關的相近團體 → 只是建議，最多 5 個，不會自動套用。
- 清單查詢上限 1,000 列（目前 337）→ 超過時較後面的團體會被當成新團體，核准函式仍會用 `group_exists` 擋下重複。

## Migration Plan

沒有 migration。先上 `next` 驗證，再依平常流程上 `main`。回復方式是 revert commit。

## Open Questions

（無）
