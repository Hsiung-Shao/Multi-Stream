# 推薦 VTuber 與投稿審核

使用者在 `/schedule/submit` 推薦 VTuber。所屬團體不在資料庫時表單說明可以直接送出，名稱相近時列出既有團體。管理者在 `/admin` 的「投稿」分頁核准或駁回，核准時確認新團體的類型與地區。

## Sub-features

- `contribute-new-group` 新團體的說明與「團體官網或 X」欄位；既有、未查證的團體不出現；連結格式錯誤擋下。
- `contribute-similar-group` 相近的既有團體，公司排在子團前面，點了就填入。
- `contribute-groups-unavailable` 團體清單讀不到時不下判斷，照樣送得出去。
- `contribute-new-group-mobile` 375px 寬沒有橫向捲動。
- `contribute-admin` 後台的既有／新團體標示、團體地區必選、改用相近團體、駁回。沒有 journey，要用第 2 層。

## How to get to it (user POV)

- 直接開 `/schedule/submit`，或在開台週表按「推薦 VTuber」。
- 後台：`/admin` →「投稿」。要管理者帳號而且已通過兩步驟驗證（aal2）。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 團體清單由 journey 的 `routeState.groups` 指定（陣列，或 `'error'` 表示讀取失敗）；頁面讀過之後 `ctx.server.groupsServed` 是 `true`。

- **整組跑。** `node .claude/skills/verify/verify.mjs run contribute-new-group contribute-similar-group contribute-groups-unavailable contribute-new-group-mobile`。最後一行 `VERIFY PASS（4/4）`。
- **新團體。** 所屬選「企業勢」、名稱填清單沒有的公司。名稱欄下方的 `p[aria-live=polite]` 有文字，並出現 `#cf-group-url`。
- **相近團體。** 填 `hololive`。`[aria-labelledby=cf-group-similar]` 的第一顆按鈕是 `hololive production`，點了填入名稱欄，說明消失。

後台（第 2 層）：

- 在本機 Supabase 放幾筆 `action='add'`、`status='pending'` 的投稿，`payload` 帶 `affiliation_type` 與 `group_name`。
- 管理者：建測試帳號，`user_profiles.trust_level` 設成 `admin`，用 `/auth/v1/factors` 註冊 TOTP 並驗證，拿到 aal2 的 session 寫進 `localStorage['sb-127-auth-token']`。
- 每張投稿是一個 `article`。團體地區是 `[aria-label=團體地區]`，沒選時「核准」是 disabled。
- 結果查資料庫：`vtubers.group_id`、`vtuber_groups` 的 `nationality` 與筆數。測完刪掉 `vtubers`、`vtuber_channels`、`youtube_channels`、`vtuber_groups`、`admin_actions` 與測試帳號。

## Gotchas

- 清單還沒讀完時也不會有新團體的說明。驗「沒有說明」之前先確認清單讀過，不然會誤判通過。
- 不能用 `performance.getEntriesByType('resource')` 判斷清單讀過：dev 模式載入的模組太多，紀錄會滿。
- 同一個 checkout 同時只能跑一個 `verify.mjs run`（vite 會拒絕第二個），多條 journey 寫在同一次執行。
- 投稿 API 每小時每個 IP 只收 3 次，第 2 層重跑時會遇到 `rate_limited`。
