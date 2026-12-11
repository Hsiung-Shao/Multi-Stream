## ADDED Requirements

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
