# analytics-events Specification

## Purpose
網站送給 GA4 的事件會直接決定報表上的流量來源、網頁路徑與到達網頁。這份規格記錄事件要守的規則：參數不撞 GA4 的保留名稱、`page_view` 的內容、閒置超過 30 分鐘後怎麼送，以及加入收藏的事件。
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

