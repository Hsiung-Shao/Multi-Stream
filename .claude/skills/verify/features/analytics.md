# GA4 事件

網站送給 GA4 的事件。使用者看不到事件本身，看得到的是 GA4 報表：流量來源、網頁路徑、到達網頁。本機與預覽站是 mock 模式，事件不會送出，改印在 console（`[GA4 Mock] event <名稱> {參數}`），journey 從這裡讀。

## Sub-features

- `analytics-reserved-params` 事件參數不撞 GA4 保留字（`source` 改放 `entry_point`）。
- `analytics-page-path` `page_view` 的 `page_path` 不含查詢字串。
- `analytics-session-revival` 閒置超過 30 分鐘後補 `page_view`；離開類事件不送。
- `analytics-add-favorite` 加入收藏送 `add_favorite`。
- `account-analytics-login-state` 使用者屬性 `login_state` 跟著登入狀態；按登出送 `logout`。
- `account-analytics-login` 從平台登入回來送 `login`，失敗送 `login_error`，重新整理不再送。
- `account-analytics-abandoned-login` 按了登入又在平台按上一頁，之後還原別處完成的登入不送 `login`。
- `account-analytics-unlink-failed` 解除登入方式失敗時不送 `account_unlink`。
- `account-analytics-other` 綁定成功與失敗、解除成功、兩步驟驗證、刪除帳號、`sign_up`。尚無 journey（見 Gotchas）。
- `account-analytics-logout-ended` 登入被伺服器結束時的 `logout`：`reason` 是 `kicked`（被踢，開頁、切回分頁、前景續期被拒三種發現方式）或 `expired`（session 過期），另一個分頁登出或同時被踢時兩個分頁合計只送一次。journey `account-kicked-reload-expired`、`account-kicked-reload`、`account-kicked-return`、`account-kicked-foreground`、`account-session-expired`、`account-session-rejected-reload`、`account-other-tab-signout`、`account-other-tab-signout-switch`、`account-kicked-two-tabs`（畫面與步驟見 [帳號與設定](./account.md)）。
- `analytics-filter-value` 週表篩選的值放 `filter_value`。尚無 journey（見 Gotchas）。
- `analytics-inp-guard` INP 超過 60 秒不回報。尚無 journey（見 Gotchas）。
- `analytics-multi-tab` 閒置時間跨分頁計算（別的分頁有事件就不算閒置）。尚無 journey（見 Gotchas）。
- `feature-analytics-search` 空畫布搜尋框（YouTube）查到結果或查不到都送 `view_search_results`；同一個查詢字按 Enter 重搜、貼網址、查詢字像 Email（打到一半也算）、搜尋沒查成、離開畫布後才回來的結果都不送。
- `feature-analytics-report` 個人頁回報：伺服器拒絕不送 `report_submit`；成功送一次（`kind: vtuber_info`），不帶使用者填的說明與聯絡方式。
- `feature-analytics-contribute` 提供週表成功送 `contribute_submit`（`schedule`），推薦 VTuber 成功送 `contribute_submit`（`vtuber`）。
- `feature-analytics-announcement` 公告投票、問卷送出成功各送一次 `announcement_respond`（`poll`／`survey`），不帶選項與回答；伺服器回「已回應過」不送。
- `feature-analytics-song-submit` 歌回投稿：修正既有歌回送 `song_submit`（`revision`、`song_count`）；送出後在回應前按取消不送；新歌回送 `song_submit`（`new`）。
- `analytics-song-play` 聽滿計次門檻送 `song_play`；30 分鐘內重聽同一首不送。尚無 journey（見 Gotchas）。

## How to get to it (user POV)

- 畫布（`/canvas`）右上角的「試試新版畫布」提示，按切換。
- 直接開帶查詢字串的網址。
- 在畫布加入直播後按動態島的「分享畫布」（`[data-island-fn="share"]`）或一鍵收藏（`[data-island-fn="save"]`）。
- 整頁離開（換到別的網址、關分頁）。
- 設定頁的外觀切換畫布外殼（`entry_point: settings`）。尚無 journey。
- 登入頁（`/login`）按「用 Twitch 登入」，從平台回來。
- 設定頁帳號區（`#account`）的登出、登入方式清單。
- 登入被其他裝置踢掉或過期：開 `/settings` 時、切回分頁時、分頁一直開著時；另一個分頁登出（入口與 journey 見 [帳號與設定](./account.md)）。
- 空畫布（`/canvas`）中央的搜尋框：按左邊的平台鈕切到 YouTube（圖示 `lucide-youtube`），輸入名字，結果清單（`[data-search-results]`）在框下方展開。
- 實況主個人頁（`/schedule/mira-demo`）資料卡的「回報錯誤」（旗子圖示）與「提供週表」（日曆加號圖示）兩顆按鈕，各開一個對話框（`#report-form`、`#schedule-entries-form`）。
- 推薦 VTuber 表單（`/schedule/submit`）：貼 YouTube 頻道網址，自動帶入名稱後送出。
- 公告：進站約 1.5 秒後自動彈出投票視窗；問卷是右下角的小按鈕，點開問卷視窗。
- 歌回投稿頁（`/songs/submit`）：貼影片網址，修正既有時間軸或投新歌回，按送出（送出中有「取消」）。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 基準狀態（`cookie_consent=rejected` 不影響：本機是 mock 模式，照樣印事件）。

- **整組跑。** `node .claude/skills/verify/verify.mjs run analytics-reserved-params analytics-page-path analytics-session-revival analytics-add-favorite`。最後一行 `VERIFY PASS（4/4）`。
- **保留字。** 開 `/canvas`，按 `[role=dialog][aria-labelledby=room-prompt-title] button:last-of-type`。console 有 `canvas_shell_switch {"from":"original","to":"room","entry_point":"prompt"}`，所有事件都沒有 `"source":`。
- **page_path。** 開 `/canvas?streams=bad&utm_source=verify`。第一個 `page_view` 的 `page_path` 是 `/zh-TW/canvas`（英文是 `/canvas`），`page_location` 帶 `utm_source=verify`。
- **閒置後回來。** 加入 `demo_channel`，用 `advanceClock(page, 31)` 把 `Date.now` 往後撥 31 分鐘，按分享。`copy_link` 之前多一個 `page_view`。
- **離開。** `recordLeaveLog(page)` 之後整頁換到 `/`，`leaveLog(page)` 含 `session_end`。再撥 62 分鐘、換到 `/faq`，`leaveLog` 是空的。
- **加入收藏。** 加入 `demo_channel`，按 `[data-island-fn="save"]`。console 有 `add_favorite {"platform":"twitch"}`。
- **帳號事件整組跑。** `node .claude/skills/verify/verify.mjs run account-analytics-login-state account-analytics-login account-analytics-abandoned-login account-analytics-unlink-failed`。最後一行 `VERIFY PASS（4/4）`。
- **login_state。** 用 `signedIn: true` 開 `/settings`。console 有 `[GA4 Mock] set user_properties {"login_state":"signed_in"}`。按帳號區最下面那列的第一顆（登出），有 `logout {"reason":"user"}`，接著 `login_state` 變 `anon`。
- **登入。** 未登入開 `/login`，按「用 Twitch 登入」。瀏覽器被帶到假 Supabase 的 `/auth/v1/authorize?provider=twitch`。再開 `/login?code=verify-demo-code`，SDK 用剛才存的驗證碼換到假 session。console 有 `login {"method":"twitch"}`，只有一次；之後重新整理 `/settings` 不再多。
- **登入失敗。** 按「用 Twitch 登入」後改開 `/login?error=server_error&error_code=unexpected_failure&error_description=…`。登入頁有 `main [role=alert]`，console 有 `login_error {"reason":"unexpected_failure"}`。
- **放棄登入。** 按「用 Twitch 登入」後直接再開 `/login`（等於在平台按上一頁），把 `fakeSession(lang)` 寫進 `localStorage` 的 `FAKE_SESSION_KEY`（等於在另一個分頁登入完成），再開 `/settings`。帳號區是已登入，console 沒有 `login`。
- **被踢與過期的 logout。** 整組跑 `node .claude/skills/verify/verify.mjs run account-kicked-reload-expired account-kicked-reload account-kicked-return account-kicked-foreground account-session-expired account-session-rejected-reload account-other-tab-signout account-other-tab-signout-switch account-kicked-two-tabs account-kicked-two-windows`，最後一行 `VERIFY PASS（10/10）`。console 的 `logout` 前五條各恰好一次、`"reason":"kicked"`（`account-session-expired` 是 `"reason":"expired"`）；`account-other-tab-signout` 兩個分頁合計一次、在 A、`"reason":"user"`；`account-kicked-two-tabs`、`account-kicked-two-windows` 兩個分頁合計一次、`"reason":"kicked"`。斷言在畫面穩定後再等 1.5 秒，多送時錯誤訊息印出每個分頁實際的行。
- **解除失敗。** 用 `signedIn: true` 開 `/settings`，按登入方式清單 Google 那一列的按鈕。假後端回 403，清單下方有 `#account [role=alert]`，console 沒有 `account_unlink`。

- **第二批功能事件整組跑。** `node .claude/skills/verify/verify.mjs run feature-analytics-search feature-analytics-report feature-analytics-contribute feature-analytics-announcement feature-analytics-song-submit`（繁中與 `--lang=en` 各一次）。最後一行 `VERIFY PASS（5/5）`。
- **假後端的回應。** journey 欄位 `routeState.apiResponses` 指定這條 journey 的 API 回應（用法見 `../SKILL.md`）；沒指定的寫入一律 403。下面幾條都靠它：回報第一次 403、第二次 `{ ok: true }`；公告用 `GET /api/announcements/active` 回一則投票一則問卷；歌回用 `GET /api/songs/timeline` 回既有時間軸、`POST /api/songs/submissions` 慢 3 秒才回。
- **搜尋有結果／沒結果。** 開 `/canvas`，按搜尋框的平台鈕切到 YouTube，輸入 `Mira`（假後端對 Mira Demo 的子字串回一筆）。清單出現一列，console 有 `view_search_results {"search_term":"Mira","result_count":"1","platform":"youtube"}`。換成 `NoSuchVtuber`：`result_count` 是 `0`，沒有清單。
- **重搜、貼網址、Email。** 查不到時按 Enter：假後端收到第二次同一個查詢字的搜尋（journey 用 `routeState.onApiRequest` 記下），事件數不變。貼 `https://www.twitch.tv/demo_channel` 等 1.5 秒：沒有搜尋請求，也沒有事件。輸入 `someone@example.com`：搜尋有打出去，沒有事件。
- **Email 打到一半、搜尋沒查成。** 搜尋 journey 自己指定 `GET /api/youtube/search-channels` 的回應：查詢字 `ServerDown` 回 500、`SlowQuery` 3 秒後才回（查無結果），其餘回 `undefined`＝照預設。輸入 `someone@exam`：搜尋有打出去，沒有事件。輸入 `ServerDown`：搜尋有打出去，畫面沒有結果清單，沒有事件。
- **結果回來時搜尋框已經不在。** 輸入 `SlowQuery`，等搜尋打出去（還沒回來），叫出動態島按「首頁」離開畫布。這一步要是站內換頁：journey 先在 `window` 放一個記號，換頁後記號還在才算（整頁重新載入會讓瀏覽器自己中斷請求，驗不到東西）。再等 3.5 秒，事件數不變。
- **回報。** 開 `/schedule/mira-demo`，按旗子鈕，勾第一個原因，說明欄填 `verify-secret-note`、聯絡方式填 `verify-secret-contact`，按送出。第一次假後端回 403：表單顯示錯誤、對話框仍開著、沒有事件。再按一次送出：成功提示、對話框關閉、`report_submit {"kind":"vtuber_info"}` 剛好一行，那一行沒有上面兩段字。
- **投稿週表。** 同一頁按日曆加號鈕。時間欄的鍵盤輸入跟著瀏覽器語言（作業系統，不是網站語言）的格式：journey 用 `Intl` 查出欄位順序，時、分打 `1 0 3 0`，上午／下午用上鍵選，值變成 `10:30`。標題與備註各填一段字，送出。對話框換成成功畫面，按「完成」關閉，`contribute_submit {"kind":"schedule"}` 一行。
- **推薦 VTuber。** 開 `/schedule/submit`，在 YouTube 網址欄貼 `https://www.youtube.com/@verifydemo`。假後端的 `channel-lookup` 回一個查得到、不在週表、沒人在審的頻道，名稱欄自動帶入 `Verify Demo`。捲到最下面按送出：畫面變成「已收到」，多一行 `contribute_submit {"kind":"vtuber"}`。
- **公告。** 開 `/faq` 等投票視窗彈出，選第一個選項、按送出：視窗變成結果畫面，`announcement_respond {"kind":"poll"}` 一行。關掉視窗、按右下角問卷小按鈕、單選題選第一個、文字題填 `verify-secret-answer`、送出：視窗變成「謝謝填寫」，多一行 `{"kind":"survey"}`。事件都沒有選項 id、選項文字、回答。
- **已經投過。** 假後端改回 `{ ok: false, reason: 'already_responded' }`，用 `ctx.fresh()` 開全新分頁（沒有「投過」的記號）再投一次：視窗照樣變成結果畫面，這個分頁沒有 `announcement_respond`。
- **歌回修正。** 開 `/songs/submit`，貼 `https://www.youtube.com/watch?v=dQw4w9WgXcQ`（假後端回有 3 個片段的既有時間軸）。切到修正模式，表格預填 3 列。按送出（假後端 3 秒後才回）、出現「取消」鈕時按取消：回到可送出的狀態，等過 3.5 秒仍沒有 `song_submit`。假後端改回馬上回應，再按送出：成功畫面，`song_submit {"kind":"revision","song_count":"3"}` 一行，沒有歌名與影片 id。
- **新歌回。** 同一頁按成功畫面的「再投一支」，貼 `https://www.youtube.com/watch?v=aqz-KE-bpKQ`（假後端回 404＝新歌回），填標題、在 VTuber 欄貼 uuid、新增一列填開始 `0:10`、結束 `3:20`、歌名，送出。多一行 `song_submit {"kind":"new","song_count":"1"}`。

## Gotchas

- 30 分鐘是用改寫 `Date.now` 模擬的，不是真的等。換頁後改寫失效，要重撥。上一個事件的時間記在 localStorage（`ga_last_event_at`），是撥快時記的，所以換頁後要撥得比上一次多 31 分鐘（31 → 62）。
- `ctx.fresh()` 開的分頁是獨立的 browser context，不共用 localStorage；要「同一個瀏覽器的兩個分頁」用 `ctx.sibling()`（同一個 context，共用 localStorage、BroadcastChannel、Web Locks）。閒置時間跨分頁計算（`analytics-multi-tab`）還沒用它寫 journey，目前只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- 離開頁面那一刻印的 console 進不了 `page.consoleLines`（CDP 來不及送），要用 `recordLeaveLog`／`leaveLog` 經 sessionStorage 讀。
- 離開畫布時除了 `session_end` 還會有 `session_pause` 與兩個 `web_vitals`（CLS、INP 在分頁轉到背景時回報）。
- 週表總覽（`/schedule`）在第 1 層的假資料下是 404，走不到篩選器，`filter_value` 只有單元測試（`tests/utils/analyticsHygiene.test.ts`）。
- INP 的假數值來自電腦休眠，瀏覽器裡做不出來，只有單元測試（`tests/utils/webVitals.test.ts`、`tests/utils/webVitalsBeacon.test.ts`）。
- GA4 實際怎麼歸類工作階段只能在正式站的報表看，這裡驗的是網站送出什麼。
- 登入 journey 沒有經過真的 Twitch：按下登入後 SDK 真的產生驗證碼、真的跳轉，回來時真的拿 `?code=` 去換 session，只有平台與 Supabase 是假的。假帳號建立於 2026-11-01，所以不會送 `sign_up`。
- 假後端對寫入一律回 403，所以綁定成功、解除成功、啟用與停用兩步驟驗證、刪除帳號都做不出來；新帳號的 `sign_up`、已登入的人重新授權 Twitch（按鈕在匯入追蹤清單的面板裡，要先有伺服器保管的權杖）也做不出來。這些只有單元測試（`tests/features/auth/accountAnalytics.test.ts`、`tests/features/auth/mfaAnalytics.test.ts`）。
- 被其他裝置踢掉的 `logout` 靠假後端的 `authSession`（`kicked`／`expired`）做得出來，做法與限制（合成 `visibilitychange`、改 `Date.now` 的時鐘、「兩個分頁同一瞬間發現」只有 `tests/features/auth/sessionEndedByServer.test.ts`）見 [帳號與設定](./account.md) 的 Gotchas。
- 帳號區的登出與解除按鈕沒有不分語言的選擇器，journey 用位置找（`signOutButton`、`googleLinkButton`）；帳號區版面改了要跟著改。
- mock 模式印出的 console 把所有參數值都轉成字串，所以 `result_count`、`song_count` 看起來是 `"1"`、`"3"`；數字型別是否正確只有單元測試能驗（`tests/features/featureAnalytics.test.ts`、`tests/components/useStreamSearchAnalytics.test.tsx`）。journey 比對時兩邊都轉成字串。
- 第 1 層看不到「聽滿門檻的 `song_play`」與「30 分鐘內重聽同一首不送」：播放計次要 YouTube 播放器真的在播（`useSegmentPlayer` 靠 IFrame API 的播放狀態與時間），而假環境擋掉 `https://www.youtube.com/iframe_api`，歌回頁的播放器載入失敗（投稿頁會顯示「播放器載入失敗」）。不寫假的 YouTube 播放器去湊。只有單元測試：`tests/features/songs/playReporter.test.ts`（`record` 的回傳值、30 分鐘內同首不再記、重新整理後仍記得）、`tests/features/songs/usePlayReporter.test.tsx`（記成播放才送 `song_play`；10 分鐘後重聽不送、超過 30 分鐘才再送）。
- 投稿的「成功」只看到前端行為：假後端對寫入的回應是 journey 自己指定的，所以「伺服器真的收下並存進資料庫」要用第 2 層（`../SKILL.md`）。這幾條證明的是：前端在收到成功回應時送事件、收到失敗或已回應時不送、事件不帶使用者填的內容。
- 時間欄（`<input type="time">`）的欄位順序與有沒有上午／下午跟瀏覽器語言，不跟網站語言：這台機器的 headless Chromium 是繁中，欄位是「上午／下午 時:分」，英文網址下也一樣。journey 用 `Intl.DateTimeFormat(navigator.language)` 查出順序再輸入，換一台機器也能跑；輸入只能用鍵盤事件（`Input.insertText` 對它無效）。
- 按鈕在第一屏之外時，CDP 的點擊座標會落在視窗外而沒效果：長頁面（推薦 VTuber 表單、歌回投稿頁）的送出鈕要先捲進視窗再點（journey 的 `scrollThenClick`）。
- 歌回投稿頁在假環境缺的東西：播放器（見上）、oEmbed 影片標題（被擋，標題欄靠週表假資料的 `Weekend chat` 或手填）、影片長度（取不到，不檢查片段是否超出長度）。
- 歌回新歌回是用貼 uuid 選 VTuber（`VtuberPicker` 吃 uuid，用的是假資料的 `00000000-0000-4000-8000-00000000d3e0`），不經過搜尋下拉。
- 公告問卷的小按鈕靠 `aria-label`（＝公告標題，是 journey 自己給的資料，不隨語言變）找；對話框最後一顆按鈕是「送出」，回應後變「關閉」。
- Twitch 搜尋在假環境會失敗（沒有假的 Twitch API），所以搜尋 journey 只走 YouTube 平台；Twitch 平台的 `platform: twitch` 只有單元測試。
