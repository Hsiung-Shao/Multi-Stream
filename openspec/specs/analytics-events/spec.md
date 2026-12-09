# analytics-events Specification

## Purpose
網站送給 GA4 的事件會直接決定報表上的流量來源、網頁路徑與到達網頁。這份規格記錄事件要守的規則：參數不撞 GA4 的保留名稱、`page_view` 的內容、閒置超過 30 分鐘後怎麼送、加入收藏的事件，以及帳號事件（登入、登出、綁定、兩步驟驗證、刪除帳號）與使用者屬性 `login_state`。

## Requirements

### Requirement: 事件參數不使用 GA4 的保留名稱

網站送給 GA4 的自訂事件 SHALL NOT 帶名為 `source`、`medium`、`campaign`、`term`、`content` 的參數；`value` 參數 SHALL 只放數字。事件的觸發來源 SHALL 放在 `entry_point`，週表篩選的值 SHALL 放在 `filter_value`。

#### Scenario: 從提示切換到新版畫布

- **WHEN** 使用者在畫布看到「試試新版畫布」提示並按下切換
- **THEN** 送出的 `canvas_shell_switch` 帶 `entry_point` 為 `prompt`、`to` 為 `room`
- **AND** 這段操作送出的事件都沒有 `source`、`medium`、`campaign` 參數

### Requirement: page_view 的 page_path 不含查詢字串

`page_view` 的 `page_path` SHALL 只有路徑；完整網址（含查詢字串、不含 hash）SHALL 放在 `page_location`。

#### Scenario: 帶查詢字串的網址

- **WHEN** 使用者開啟 `/canvas?streams=bad&utm_source=verify`
- **THEN** `page_view` 的 `page_path` 是畫布的路徑，沒有 `?` 之後的內容
- **AND** `page_location` 仍帶著 `utm_source=verify`

### Requirement: 閒置超過 30 分鐘後的工作階段有 page_view

距離上一個送出的事件超過 30 分鐘時，網站 SHALL 在下一個事件之前先送一個目前頁面的 `page_view`。「上一個送出的事件」SHALL 以同一個瀏覽器的所有分頁計算：別的分頁在 30 分鐘內送過事件時，這個分頁的事件 SHALL 照常送出、不補 `page_view`。

只在離開分頁時才送的事件（`session_pause`、`session_end`，以及分頁已經隱藏時回報的 `web_vitals`）在超過 30 分鐘的情況下 SHALL NOT 送出，也 SHALL NOT 補 `page_view`。分頁還看得到時回報的 `web_vitals`（LCP 在第一次點擊或按鍵時定案）SHALL 比照一般事件。使用者關閉追蹤時送的 `tracking_disabled` SHALL 照常送出，但 SHALL NOT 補 `page_view`。

30 分鐘內的事件 SHALL 照常送出、不補 `page_view`。

#### Scenario: 閒置後回來操作

- **WHEN** 使用者在畫布加入直播，超過 30 分鐘沒有任何事件後按下「分享畫布」
- **THEN** `copy_link` 之前先送出一個 `page_view`

#### Scenario: 30 分鐘內離開

- **WHEN** 使用者在畫布操作後，30 分鐘內離開這個頁面
- **THEN** 送出 `session_end`

#### Scenario: 閒置後直接離開

- **WHEN** 使用者超過 30 分鐘沒有任何事件，然後直接離開這個頁面
- **THEN** 不送 `session_end`、`session_pause`、`web_vitals`
- **AND** 不補 `page_view`

### Requirement: 加入收藏送出 add_favorite

收藏成功加入時，網站 SHALL 送出 `add_favorite`，只帶 `platform`（`twitch`、`youtube`、`other`）。事件 SHALL NOT 帶收藏名稱或頻道名稱。已經收藏過而沒有加入時 SHALL NOT 送出。

#### Scenario: 把畫布上的直播加入收藏

- **WHEN** 使用者在畫布加入 Twitch 直播 `demo_channel`，按動態島的一鍵收藏
- **THEN** 送出 `add_favorite`，`platform` 是 `twitch`
- **AND** 事件內容沒有 `demo_channel`

### Requirement: 登入完成送出 login

使用者用平台帳號登入完成時，網站 SHALL 送出一次 `login`，`method` 是登入用的平台（`twitch`、`google`、`discord`；不知道時是 `unknown`）。帳號是這次登入才建立的，網站 SHALL 在 `login` 之前另外送出 `sign_up`，帶同樣的 `method`。

還原既有的登入、切回分頁、綁定登入方式回來、已登入的人重新授權平台（例如匯入追蹤清單要多一個權限），SHALL NOT 送出 `login` 或 `sign_up`。帳號開了兩步驟驗證時，SHALL 等輸入驗證碼、登入完成後才送出。事件 SHALL NOT 帶 user id、Email 或顯示名稱。

#### Scenario: 從平台登入回來

- **WHEN** 使用者按「用 Twitch 登入」，在平台完成登入後回到網站
- **THEN** 送出一次 `login`，`method` 是 `twitch`
- **AND** 事件內容沒有帳號名稱

#### Scenario: 已登入的人重新整理

- **WHEN** 已登入的使用者重新整理頁面
- **THEN** 不送 `login`

#### Scenario: 按了登入又放棄

- **WHEN** 使用者按「用 Twitch 登入」後在平台頁按上一頁，之後這個分頁還原了在別處完成的登入
- **THEN** 這個分頁不送 `login`

### Requirement: 登入失敗送出 login_error

平台登入回來帶著錯誤時，網站 SHALL 送出 `login_error`，`reason` 是顯示給使用者的同一個錯誤碼。使用者自己在平台按取消時 SHALL NOT 送出。

#### Scenario: 平台回報錯誤

- **WHEN** 使用者按登入後，平台帶著 `error_code=unexpected_failure` 把使用者送回網站
- **THEN** 送出 `login_error`，`reason` 是 `unexpected_failure`

### Requirement: 登出送出 logout

已登入的使用者登出時，網站 SHALL 送出一次 `logout`，`reason` 是：

- `user`：自己按登出。
- `kicked`：伺服器回報這個登入已經不存在（被其他裝置的新登入踢掉）。不論是開頁時、切回分頁時、還是分頁一直開著時發現的。
- `expired`：登入失效，但伺服器沒有回報這個登入不存在（session 過期、續期被拒、權杖無效、帳號停用、這個分頁的登入資料已經不在）。
- `account_deleted`：刪除帳號後。

同一次登出，不論同一個瀏覽器開了幾個分頁，SHALL 只送一次；在另一個分頁登出或刪除帳號時，這個分頁 SHALL NOT 再送。登入還沒完成（等輸入驗證碼）就取消或失效時 SHALL NOT 送出。連不上伺服器時 SHALL NOT 當成登出。

#### Scenario: 按登出

- **WHEN** 已登入的使用者在設定頁的帳號區按「登出」
- **THEN** 送出 `logout`，`reason` 是 `user`

#### Scenario: 被踢之後才開頁，權杖已經過期

- **WHEN** 這個登入已被其他裝置的新登入踢掉、存取權杖也過期了，使用者開啟設定頁
- **THEN** 送出一次 `logout`，`reason` 是 `kicked`

#### Scenario: 被踢之後重新整理，權杖還沒過期

- **WHEN** 這個登入已被其他裝置的新登入踢掉、存取權杖還沒過期，使用者開啟設定頁
- **THEN** 送出一次 `logout`，`reason` 是 `kicked`

#### Scenario: 分頁放到權杖過期才切回來

- **WHEN** 已登入的分頁放到存取權杖過期，期間這個登入被踢掉，使用者切回分頁
- **THEN** 送出一次 `logout`，`reason` 是 `kicked`

#### Scenario: 分頁一直開著等到續期被拒

- **WHEN** 已登入的分頁一直開在前景，這個登入被踢掉，存取權杖過期後自動續期被伺服器拒絕
- **THEN** 送出一次 `logout`，`reason` 是 `kicked`

#### Scenario: 登入過期而不是被踢

- **WHEN** 存取權杖過期，伺服器拒絕續期的原因是 session 過期（`session_expired`），使用者開啟設定頁
- **THEN** 送出一次 `logout`，`reason` 是 `expired`

#### Scenario: 權杖還沒過期，伺服器不認這個登入但沒說它不存在

- **WHEN** 存取權杖還沒過期，伺服器不認這個登入、回報的原因不是「登入不存在」（例如權杖無效），使用者開啟設定頁
- **THEN** 送出一次 `logout`，`reason` 是 `expired`

#### Scenario: 另一個分頁按登出

- **WHEN** 同一個瀏覽器開著兩個已登入的分頁，使用者在其中一個按「登出」
- **THEN** 兩個分頁合起來只送出一次 `logout`，`reason` 是 `user`

#### Scenario: 兩個分頁同時被踢

- **WHEN** 同一個瀏覽器開著兩個已登入的分頁，這個登入被踢掉，兩個分頁都發現了
- **THEN** 兩個分頁合起來只送出一次 `logout`，`reason` 是 `kicked`

### Requirement: 綁定、兩步驟驗證與刪除帳號送出事件

- 綁定登入方式成功時 SHALL 送出 `account_link`，`method` 是綁上的平台；失敗時 SHALL 送出 `account_link_error`，`reason` 是錯誤碼。使用者自己在平台按取消時兩個都 SHALL NOT 送出。
- 解除綁定成功時 SHALL 送出 `account_unlink`，`method` 是解除的平台。
- 啟用兩步驟驗證成功時 SHALL 送出 `two_factor_enable`。停用成功時 SHALL 送出 `two_factor_disable`，`entry_point` 是 `settings`（在設定頁停用）或 `backup_code`（用備援碼解除）。
- 刪除帳號成功時 SHALL 送出 `account_delete`。

操作失敗時 SHALL NOT 送出對應的成功事件。

#### Scenario: 解除綁定失敗

- **WHEN** 已登入的使用者在設定頁按解除某個登入方式，而伺服器拒絕
- **THEN** 不送 `account_unlink`

### Requirement: 使用者屬性 login_state 跟著登入狀態

網站 SHALL 把使用者屬性 `login_state` 設成 `signed_in`（已登入）或 `anon`（未登入，含登入還沒完成）。登入狀態改變時 SHALL 更新。GA 還沒啟動時設定的使用者屬性 SHALL 在啟動後套用。

#### Scenario: 未登入的訪客

- **WHEN** 沒登入的使用者開啟設定頁
- **THEN** 使用者屬性 `login_state` 是 `anon`

#### Scenario: 已登入的使用者

- **WHEN** 已登入的使用者開啟設定頁
- **THEN** 使用者屬性 `login_state` 是 `signed_in`

#### Scenario: 登出後

- **WHEN** 已登入的使用者按「登出」
- **THEN** 使用者屬性 `login_state` 變成 `anon`

### Requirement: 投稿與回報成功送出事件

伺服器收下使用者的投稿或回報時，網站 SHALL 送出一次對應的事件：

- 推薦 VTuber：`contribute_submit`，`kind` 是 `vtuber`。
- 投稿週表：`contribute_submit`，`kind` 是 `schedule`。
- 資料回報：`report_submit`，`kind` 是回報的種類（`vtuber_info`、`stream`、`roster`、`missing_vtuber`）。
- 歌回時間軸：`song_submit`，`kind` 是 `new`（新歌回）或 `revision`（修正既有歌回），`song_count` 是這次送出的片段數。

送出失敗（伺服器拒絕、逾時、網路錯誤、使用者取消，或回應不是伺服器的成功回應）SHALL NOT 送出事件。事件 SHALL NOT 帶使用者填寫的內容：名稱、說明、備註、聯絡方式、網址都不帶。

#### Scenario: 回報送出成功

- **WHEN** 使用者在實況主的個人頁開啟回報表單，勾選原因後送出，伺服器收下
- **THEN** 送出一次 `report_submit`，`kind` 是 `vtuber_info`
- **AND** 事件內容沒有使用者填的說明與聯絡方式

#### Scenario: 回報被伺服器拒絕

- **WHEN** 使用者送出回報，伺服器回錯誤
- **THEN** 不送 `report_submit`

#### Scenario: 推薦 VTuber 成功

- **WHEN** 使用者送出推薦 VTuber 的表單，伺服器收下
- **THEN** 送出一次 `contribute_submit`，`kind` 是 `vtuber`

#### Scenario: 投稿週表成功

- **WHEN** 使用者送出某位實況主的週表，伺服器收下
- **THEN** 送出一次 `contribute_submit`，`kind` 是 `schedule`

#### Scenario: 修正既有歌回

- **WHEN** 使用者送出含 3 個片段的歌回時間軸，伺服器回這是既有歌回的修正
- **THEN** 送出一次 `song_submit`，`kind` 是 `revision`，`song_count` 是 3

#### Scenario: 歌回投稿中途取消

- **WHEN** 使用者送出歌回後在伺服器回應前按取消
- **THEN** 不送 `song_submit`

### Requirement: 聽滿一首歌送出 song_play

歌回的一個片段被記成一次播放時，網站 SHALL 送出一次 `song_play`。記成一次播放的規則和站上的播放次數相同：聽滿計次門檻，而且同一首歌在 30 分鐘內沒有記過。事件 SHALL NOT 帶歌曲代碼或歌名。

#### Scenario: 聽滿門檻

- **WHEN** 使用者播放一首歌，聽滿計次門檻
- **THEN** 送出一次 `song_play`

#### Scenario: 30 分鐘內重聽同一首

- **WHEN** 使用者聽滿一首歌之後，10 分鐘後再把同一首聽滿一次
- **THEN** 第二次不送 `song_play`

### Requirement: 回應公告送出 announcement_respond

伺服器收下使用者對公告的投票或問卷回答時，網站 SHALL 送出一次 `announcement_respond`，`kind` 是 `poll`（投票）或 `survey`（問卷）。伺服器回「已經回應過」、送出失敗、後台預覽模式 SHALL NOT 送出。事件 SHALL NOT 帶選了什麼或填了什麼。

#### Scenario: 投票成功

- **WHEN** 使用者在公告的投票視窗選一個選項後送出，伺服器收下
- **THEN** 送出一次 `announcement_respond`，`kind` 是 `poll`
- **AND** 事件內容沒有選項

#### Scenario: 已經投過

- **WHEN** 使用者送出投票，伺服器回這個裝置已經回應過
- **THEN** 不送 `announcement_respond`

#### Scenario: 問卷送出成功

- **WHEN** 使用者填完公告的問卷後送出，伺服器收下
- **THEN** 送出一次 `announcement_respond`，`kind` 是 `survey`

### Requirement: 搜尋結果出現送出 view_search_results

「加入直播」搜尋框（動態島、首頁、空畫布、空視窗共用）查到結果時，網站 SHALL 送出 `view_search_results`：`search_term` 是查詢字，`result_count` 是結果筆數（沒有結果是 0），`platform` 是搜尋的平台（`twitch` 或 `youtube`）。

- 輸入的是網址時不是搜尋，SHALL NOT 送出。搜尋框沒認出來而拿去搜尋的網址（含斜線的字，例如 `Twitch.tv/name`）也 SHALL NOT 送出。
- 查詢字長得像 Email 時 SHALL NOT 送出：`@` 或全形 `＠` 前面有字就算，包含打到一半的。開頭是 `@` 的 YouTube 代稱照送。
- 同一個搜尋框連續對同一組查詢字與平台查到結果，SHALL 只送一次。
- 搜尋沒查成（伺服器錯誤、逾時、網路錯誤）SHALL NOT 送出，即使畫面顯示成沒有結果；之後對同一個查詢字重搜成功 SHALL 送出。
- 結果回來時已經過期而沒有顯示（使用者已經換了查詢字重新搜尋、切了平台、清空了輸入，或搜尋框已經離開畫面），SHALL NOT 送出。

#### Scenario: 搜尋有結果

- **WHEN** 使用者在空畫布的搜尋框切到 YouTube，輸入實況主的名字後停下來
- **THEN** 結果清單出現，並送出一次 `view_search_results`，`search_term` 是輸入的字，`platform` 是 `youtube`，`result_count` 是清單的筆數

#### Scenario: 搜尋沒有結果

- **WHEN** 使用者搜尋一個查不到的名字
- **THEN** 送出 `view_search_results`，`result_count` 是 0

#### Scenario: 貼網址

- **WHEN** 使用者在搜尋框貼上一條 Twitch 網址
- **THEN** 不送 `view_search_results`

#### Scenario: 查詢字像 Email

- **WHEN** 使用者在搜尋框輸入 `someone@example.com`
- **THEN** 不送 `view_search_results`

#### Scenario: Email 打到一半

- **WHEN** 使用者在搜尋框打到 `someone@exam` 就停下來
- **THEN** 不送 `view_search_results`

#### Scenario: 搜尋沒查成

- **WHEN** 使用者在 YouTube 平台搜尋，伺服器回錯誤，畫面顯示沒有結果
- **THEN** 不送 `view_search_results`

#### Scenario: 結果回來時搜尋框已經不在

- **WHEN** 使用者在週表的搜尋框輸入後，搜尋框在結果回來前被收起
- **THEN** 不送 `view_search_results`

#### Scenario: 同一個查詢字再按 Enter

- **WHEN** 使用者搜尋後結果已出現，再對同一個查詢字按 Enter 重新搜尋
- **THEN** 不再多送一次 `view_search_results`
