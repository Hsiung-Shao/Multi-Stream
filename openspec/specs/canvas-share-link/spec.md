# canvas-share-link Specification

## Purpose
使用者把畫布上的直播組成一條 `/canvas?streams=…` 連結分享出去，別人開啟後看到同一組直播（與聊天室）。這份規格記錄開啟連結、網址換回乾淨路徑、清單容錯，以及動態島「分享畫布」按鈕的行為。
## Requirements
### Requirement: 開啟分享連結會把連結裡的直播放上畫布
使用者開啟 `/canvas?streams=<清單>` 時，系統 SHALL 把清單裡的每一台直播依序加入畫布。清單以逗號分隔，Twitch 頻道寫成 `tw:<頻道名>`，YouTube 影片寫成 `yt:<影片 ID>`。沒有帶 `chat=1` 時 SHALL 只加入直播。帶 `chat=1` 且連結裡的直播是 1、2、3、4 或 6 台時，SHALL 連同各台的聊天室一起加入；其他台數沒有含聊天室的版型，SHALL 只顯示直播。

#### Scenario: 一個 Twitch 頻道、不帶聊天室
- **WHEN** 使用者在空的畫布狀態開啟 `/canvas?streams=tw:demo_channel`
- **THEN** 畫布出現 `demo_channel` 的播放器
- **AND** 畫布上沒有 `demo_channel` 的聊天室

#### Scenario: 帶 chat=1 時聊天室一起出現
- **WHEN** 使用者開啟 `/canvas?streams=tw:demo_channel&chat=1`
- **THEN** 畫布出現 `demo_channel` 的播放器與 `demo_channel` 的聊天室

#### Scenario: 多個頻道
- **WHEN** 使用者開啟 `/canvas?streams=tw:demo_channel,tw:night_radio`
- **THEN** 畫布同時出現 `demo_channel` 與 `night_radio` 兩個播放器

#### Scenario: 五台帶 chat=1 只顯示直播
- **WHEN** 使用者開啟一條列了 5 個不同 Twitch 頻道、帶 `chat=1` 的分享連結
- **THEN** 畫布出現這 5 個頻道的播放器
- **AND** 畫布上沒有任何聊天室

#### Scenario: 連結含 YouTube 影片
- **WHEN** 使用者開啟 `/canvas?streams=yt:dQw4w9WgXcQ&chat=1`
- **THEN** 畫布出現影片 `dQw4w9WgXcQ` 的聊天室

### Requirement: 分享連結處理完後網址換回乾淨的畫布路徑
開啟分享連結後，系統 SHALL 把網址列換成不帶查詢參數的畫布路徑，並保留語言前綴，讓重新整理不會再加入一次。

#### Scenario: 繁中網址保留語言前綴
- **WHEN** 使用者開啟 `/zh-TW/canvas?streams=tw:demo_channel`，且播放器已出現
- **THEN** 網址列的路徑是 `/zh-TW/canvas`，沒有查詢參數

#### Scenario: 英文網址
- **WHEN** 語言偏好是英文的使用者開啟 `/canvas?streams=tw:demo_channel`，且播放器已出現
- **THEN** 網址列的路徑是 `/canvas`，沒有查詢參數

### Requirement: 分享連結取代畫布上原有的直播
開啟分享連結時，系統 SHALL 先清掉畫布上原有的直播，只留連結裡的；此時 SHALL NOT 詢問是否恢復上次的觀看畫面。

#### Scenario: 原本正在看別台
- **WHEN** 使用者的畫布上剛加入 `night_radio`，接著開啟 `/canvas?streams=tw:demo_channel`
- **THEN** 畫布出現 `demo_channel` 的播放器
- **AND** 畫布上沒有 `night_radio` 的播放器
- **AND** 沒有出現「恢復上次的觀看畫面？」對話框

### Requirement: 分享連結的清單容錯
系統 SHALL 忽略清單裡不合法的項目（未知的前綴、缺少前綴、ID 不是合法的頻道名或影片 ID），其餘照常加入。ID 前後的空白 SHALL 先去掉再判斷。Twitch 頻道名 SHALL 不分大小寫視為同一台，重複的項目只加入一次。一條連結最多 SHALL 加入 16 台，超過的忽略。清單裡沒有任何合法項目時，系統 SHALL 當成一般的畫布網址處理：不清掉原有的直播，照常詢問是否恢復上次的觀看畫面；網址 SHALL 換回不帶查詢參數的畫布路徑，路徑依目前的介面語言決定（繁中是 `/zh-TW/canvas`，其他語言是 `/canvas`）。

#### Scenario: 不合法的項目被忽略
- **WHEN** 使用者開啟 `/canvas?streams=bad,xx:foo,tw:demo_channel,tw:has.dot`
- **THEN** 畫布只出現 `demo_channel` 一個播放器

#### Scenario: ID 前後的空白被去掉
- **WHEN** 使用者開啟 `/canvas?streams=tw:%20demo_channel`
- **THEN** 畫布出現 `demo_channel` 的播放器

#### Scenario: 重複與大小寫不同的同一台只出現一次
- **WHEN** 使用者開啟 `/canvas?streams=tw:demo_channel,tw:DEMO_CHANNEL,tw:demo_channel`
- **THEN** 畫布只出現一個 `demo_channel` 的播放器

#### Scenario: 超過 16 台
- **WHEN** 使用者開啟一條列了 17 個不同 Twitch 頻道的分享連結
- **THEN** 畫布出現前 16 個頻道的播放器
- **AND** 第 17 個頻道的播放器沒有出現

#### Scenario: 沒有任何合法項目
- **WHEN** 使用者在空的畫布狀態開啟 `/canvas?streams=bad,xx:foo`
- **THEN** 畫布維持空白，顯示空畫布的搜尋框

#### Scenario: 沒有任何合法項目時網址換回乾淨路徑
- **WHEN** 使用者開啟沒有任何合法項目的分享連結（`streams=bad,xx:foo`），不論畫布上原本有沒有直播
- **THEN** 網址列變成不帶任何查詢參數的畫布路徑：介面是繁中時是 `/zh-TW/canvas`，英文時是 `/canvas`

#### Scenario: 沒有任何合法項目時不影響原本的畫布
- **WHEN** 使用者的畫布上剛加入 `night_radio`，接著開啟 `/canvas?streams=bad,xx:foo`
- **THEN** 出現「恢復上次的觀看畫面？」對話框

### Requirement: 分享按鈕把目前畫布組成連結並複製
畫布上有直播時，使用者按動態島的「分享畫布」按鈕，系統 SHALL 把目前的直播組成 `<網站來源>/canvas?streams=<清單>`，畫布上有聊天室時加上 `&chat=1`，寫入剪貼簿，並顯示已複製的提示。Twitch 頻道名在連結裡 SHALL 是小寫。不論分享者的介面是哪一種語言，連結 SHALL NOT 帶語言前綴。

#### Scenario: 有直播與聊天室時複製連結
- **WHEN** 畫布上有 `demo_channel` 的直播與聊天室，使用者按「分享畫布」
- **THEN** 剪貼簿的內容是 `<網站來源>/canvas?streams=tw:demo_channel&chat=1`
- **AND** 畫面顯示已複製的提示

#### Scenario: 頻道名有大寫時連結裡是小寫
- **WHEN** 使用者用 `https://www.twitch.tv/DEMO_CHANNEL` 把直播加入畫布，再按「分享畫布」
- **THEN** 剪貼簿的內容是 `<網站來源>/canvas?streams=tw:demo_channel&chat=1`

#### Scenario: 繁中介面複製的連結不帶語言前綴
- **WHEN** 使用者在 `/zh-TW/canvas` 的畫布上有 `demo_channel` 的直播與聊天室，按「分享畫布」
- **THEN** 剪貼簿的內容是 `<網站來源>/canvas?streams=tw:demo_channel&chat=1`

#### Scenario: 複製出來的連結可以還原同一個畫布
- **WHEN** 使用者在全新的瀏覽器狀態開啟「有直播與聊天室時複製連結」複製到的連結
- **THEN** 畫布出現 `demo_channel` 的播放器與聊天室

### Requirement: 空畫布不能分享
畫布上沒有任何可分享的直播時，使用者按「分享畫布」，系統 SHALL 顯示要先加入直播的提示，且 SHALL NOT 改動剪貼簿。

#### Scenario: 空畫布按分享
- **WHEN** 剪貼簿內容是 `sentinel`，畫布是空的，使用者按「分享畫布」
- **THEN** 畫面顯示要先加入直播的提示
- **AND** 剪貼簿內容仍是 `sentinel`

### Requirement: 無法寫入剪貼簿時讓使用者手動複製
瀏覽器拒絕寫入剪貼簿時，系統 SHALL 跳出一個內含分享連結的對話框，讓使用者手動複製。

#### Scenario: 剪貼簿權限被拒
- **WHEN** 瀏覽器不允許寫入剪貼簿，畫布上有 `demo_channel` 的直播與聊天室，使用者按「分享畫布」
- **THEN** 跳出瀏覽器的輸入對話框，預填內容是 `<網站來源>/canvas?streams=tw:demo_channel&chat=1`

### Requirement: 分享連結跟著收件人的語言
收件人開啟不帶語言前綴的分享連結時，介面語言 SHALL 依收件人自己儲存的語言偏好決定（偏好優先於瀏覽器語言），連結處理完後網址 SHALL 換成該語言的畫布路徑。

#### Scenario: 偏好繁中的收件人開啟連結
- **WHEN** 語言偏好是繁體中文、瀏覽器語言是英文的使用者開啟 `/canvas?streams=tw:demo_channel`
- **THEN** 畫布出現 `demo_channel` 的播放器
- **AND** 網址列變成 `/zh-TW/canvas`
- **AND** 頁面語言是繁體中文

#### Scenario: 偏好英文的收件人開啟連結
- **WHEN** 語言偏好是英文、瀏覽器語言是繁體中文的使用者開啟 `/canvas?streams=tw:demo_channel`
- **THEN** 畫布出現 `demo_channel` 的播放器
- **AND** 網址列是 `/canvas`
- **AND** 頁面語言是英文

