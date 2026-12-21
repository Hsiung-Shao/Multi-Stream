## Why

使用者推薦的 VTuber 所屬團體不在資料庫時，投稿其實送得出去，但表單沒有說可以，使用者容易以為不能投。後台核准則會被 `group_unresolved` 擋下，審核者要自己發現並勾選「這是新團體（建立）」；而且新團體的地區直接沿用 VTuber 的地區，投稿填錯時團體也跟著錯。

2026-12-22 查正式庫，有一筆待審投稿就是這個情況（團體填「VSPO」，資料庫沒有同名團體）。

## What Changes

投稿表單（`/schedule/submit`）：

- 填的團體不在資料庫時，說明可以直接送出、審核時會一併建立。
- 名稱和既有團體相近時，列出那些團體，點一下就填入。例如欄位範例寫的「hololive」，資料庫的名稱是「hololive production」。
- 新團體多一個選填欄位「團體官網或 X」，給審核者查證。

後台投稿審核（`/admin`）：

- 待審投稿標出所屬是「既有團體」還是「新團體」，不用等核准失敗才知道。
- 新團體的名稱、類型、地區分開填。地區不預填，選了才能核准。
- 列出名稱相近的既有團體，點一下就改用該團體。
- 顯示投稿者附的團體連結。

不做：

- 團體別名（讓「VSPO」與「ぶいすぽっ！」對到同一團體）。需要改資料庫，等這類投稿變多再做。
- 自動建立團體。新團體一律由審核者核准才會建立。
- 替既有團體補連結，或把投稿附的連結寫進 `vtuber_groups`。
- 處理目前待審的那筆投稿。由審核者決定。

## Capabilities

### New Capabilities

- `vtuber-submissions`：推薦新 VTuber 時所屬團體的填寫與提示，以及後台核准時既有團體與新團體的處理。

### Modified Capabilities

（無）

## Impact

- 前端：`src/features/contribute/`（表單、團體清單查詢、API 型別）、`src/features/admin/components/ContributionsTab.tsx`、`src/features/admin/hooks/useAdminSubmissions.ts`，以及兩邊共用的團體名稱比對函式。
- 後端：`functions/lib/vtuber-submit.js`、`functions/api/vtuber/contribute.js` 多收一個選填的團體連結。後台核准 API 不變。
- 文案：`schedule` namespace 新增 key，五種語言都補。後台維持只有繁中。
- 資料庫：沒有 migration，也不改既有資料。團體連結存在投稿的 `payload`（jsonb），核准函式不讀它。
- 部署：隨 Pages 部署生效，沒有手動步驟。回復方式是 revert commit；已存進 `payload` 的連結留著沒有影響。
