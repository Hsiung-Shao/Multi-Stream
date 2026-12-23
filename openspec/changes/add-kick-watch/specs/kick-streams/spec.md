## ADDED Requirements

### Requirement: 貼上 Kick 頻道網址把直播加入畫布
使用者在加入直播的輸入框貼上 `kick.com/<頻道名>`、`www.kick.com/<頻道名>` 或 `player.kick.com/<頻道名>`（可以不帶 `https://`、可以帶查詢參數）並送出時，系統 SHALL 把該頻道的 Kick 官方播放器加入畫布，並照一般新增直播的規則配上聊天室。頻道名 SHALL 不分大小寫視為同一台。只輸入名稱而不是網址時，SHALL 維持當成 Twitch 頻道處理。

#### Scenario: 貼上頻道網址
- **WHEN** 使用者在空畫布的搜尋框輸入 `https://kick.com/demo_kick` 並送出
- **THEN** 畫布出現 `demo_kick` 的 Kick 播放器與 `demo_kick` 的 Kick 聊天室

#### Scenario: 不帶 https 的網址
- **WHEN** 使用者在空畫布的搜尋框輸入 `kick.com/demo_kick` 並送出
- **THEN** 畫布出現 `demo_kick` 的 Kick 播放器
- **AND** 沒有出現 Twitch 的搜尋結果清單

#### Scenario: 同一個頻道加兩次
- **WHEN** 畫布上已有 `demo_kick`，使用者再貼上 `https://player.kick.com/DEMO_KICK` 並送出
- **THEN** 畫面顯示這個直播已經在畫布上
- **AND** 畫布上仍只有一個 `demo_kick` 的播放器

#### Scenario: 只輸入名稱
- **WHEN** 搜尋平台是 Twitch、沒有搜尋結果，使用者輸入 `demo_channel` 並送出
- **THEN** 畫布出現 Twitch 頻道 `demo_channel` 的播放器

#### Scenario: 重新整理後恢復
- **WHEN** 畫布上有 `demo_kick`，使用者重新整理頁面並選擇恢復上次的觀看畫面
- **THEN** 畫布出現 `demo_kick` 的 Kick 播放器與聊天室

### Requirement: Kick 的非直播網址明確顯示不支援
使用者貼上 Kick 的錄影、剪輯或站內功能頁網址時，系統 SHALL 顯示「Kick 只支援頻道直播網址」的訊息，SHALL NOT 把它當成直播加入畫布。

#### Scenario: 錄影網址
- **WHEN** 使用者在空畫布輸入 `https://kick.com/demo_kick/videos/abc123` 並送出
- **THEN** 畫面顯示 Kick 只支援頻道直播網址的訊息
- **AND** 畫布上沒有任何播放器

#### Scenario: 剪輯網址
- **WHEN** 使用者在空畫布輸入 `https://kick.com/demo_kick?clip=clip_abc123` 或 `https://kick.com/demo_kick/clips/clip_abc123` 並送出
- **THEN** 畫面顯示 Kick 只支援頻道直播網址的訊息
- **AND** 畫布上沒有任何播放器

#### Scenario: 站內功能頁
- **WHEN** 使用者在空畫布輸入 `https://kick.com/browse` 並送出
- **THEN** 畫面顯示 Kick 只支援頻道直播網址的訊息
- **AND** 畫布上沒有任何播放器

### Requirement: 本站的靜音操作對 Kick 有效
單路靜音、全部靜音、快捷鍵、房間模式的焦點切換，以及手機版的總靜音，SHALL 讓 Kick 播放器變成對應的靜音或有聲狀態。Kick 沒有外部控制介面，系統 SHALL 以重新載入該路播放器達成；同一次操作 SHALL NOT 重新載入靜音狀態沒有改變的其他播放器，進入總靜音時例外：使用者可能在 Kick 播放器裡自己開了聲音而本站看不到，所以每一路 Kick 都 SHALL 重新載入成靜音。切換靜音 SHALL NOT 增加瀏覽器的上一頁紀錄。

#### Scenario: 單路靜音
- **WHEN** `demo_kick` 正在有聲播放，使用者把滑鼠停在 `demo_kick` 的視窗上按 M
- **THEN** `demo_kick` 重新載入後以靜音播放
- **AND** 畫布上其他直播沒有重新載入

#### Scenario: 全部靜音再解除
- **WHEN** 畫布上有有聲播放的 `demo_kick` 與 `demo_channel`，使用者按「全部靜音」，再按「解除靜音」
- **THEN** 按「全部靜音」後兩路都是靜音
- **AND** 解除後兩路都恢復有聲播放

#### Scenario: 在播放器裡開了聲音後全部靜音
- **WHEN** 本站把 `demo_kick` 標為靜音，使用者在 Kick 播放器裡自己開了聲音，再按「全部靜音」
- **THEN** `demo_kick` 重新載入後以靜音播放

#### Scenario: 切換靜音後按上一頁
- **WHEN** 使用者從首頁進入畫布、加入 `demo_kick`、切換它的靜音三次，再按瀏覽器的上一頁
- **THEN** 瀏覽器離開畫布，回到進入畫布之前的頁面

#### Scenario: 從分享連結開啟且還沒有操作過頁面
- **WHEN** 使用者直接開啟 `/canvas?streams=ki:demo_kick`，設定為新直播不自動靜音，之後在頁面上按了第一下
- **THEN** 按之前 `demo_kick` 以靜音播放
- **AND** 按之後 `demo_kick` 以有聲播放

### Requirement: Kick 不提供本站的音量調整並說明原因
媒體控制 SHALL NOT 列出 Kick 直播；路數、編號與左移右移 SHALL 只依列出來的直播計算。畫布上只有 Kick 時，媒體控制 SHALL 說明音量請在 Kick 播放器調整，SHALL NOT 顯示沒有串流。Kick 的重新載入與移除使用直播視窗自己的工具。每個 Kick 播放器下方 SHALL 一直顯示「音量請在 Kick 播放器調整」，不需要打開媒體控制，手機版也一樣；SHALL NOT 蓋住播放器。畫布上有 Kick 時，總音量旁 SHALL 說明總音量調不到 Kick，調到 0 才會靜音。調整總音量時，其他平台 SHALL 照原本的規則變化，Kick 播放器 SHALL NOT 重新載入；總音量調到 0 時 Kick SHALL 跟著靜音，從 0 調回時 SHALL 恢復有聲。

#### Scenario: 媒體控制不列出 Kick
- **WHEN** 畫布上有 `demo_kick` 與 `demo_channel`，使用者打開媒體控制
- **THEN** 媒體控制只列出 `demo_channel` 一路，有音量推桿、數字框與 M 鈕
- **AND** 看不到 `demo_kick`

#### Scenario: 兩路直播中間隔著 Kick 時排序
- **WHEN** 畫布上依序是 `demo_channel`、`demo_kick`、`demo_other`，使用者在媒體控制選取 `demo_other` 按「左移」
- **THEN** 媒體控制裡 `demo_other` 排到 `demo_channel` 前面

#### Scenario: 畫布上只有 Kick
- **WHEN** 畫布上只有 `demo_kick`，使用者打開媒體控制
- **THEN** 媒體控制說明音量請在 Kick 播放器調整，沒有顯示「暫無串流」

#### Scenario: 播放器下方的音量提示
- **WHEN** 畫布上有 `demo_kick` 與 `demo_channel`，使用者沒有打開媒體控制
- **THEN** `demo_kick` 的播放器下方看得到音量提示，沒有蓋住播放器
- **AND** `demo_channel` 沒有這個提示

#### Scenario: 總音量旁的說明
- **WHEN** 畫布上有 `demo_kick`，使用者打開媒體控制，或使用手機版的總音量
- **THEN** 總音量旁說明它調不到 Kick，調到 0 會靜音

#### Scenario: 調整總音量
- **WHEN** 畫布上有有聲播放的 `demo_kick` 與 `demo_channel`，使用者把總音量從 50 調到 30
- **THEN** `demo_channel` 的音量等比例變小
- **AND** `demo_kick` 的播放器沒有重新載入

#### Scenario: 總音量調到 0 再調回
- **WHEN** 畫布上有有聲播放的 `demo_kick`，使用者把總音量調到 0，再調回 50
- **THEN** 調到 0 後 `demo_kick` 以靜音播放
- **AND** 調回後 `demo_kick` 以有聲播放

#### Scenario: 手機版總音量調到 0
- **WHEN** 使用者在手機寬度的觀看頁有有聲播放的 `demo_kick`，把總音量調到 0，再調回 50
- **THEN** 調到 0 後 `demo_kick` 以靜音播放
- **AND** 調回後 `demo_kick` 以有聲播放

#### Scenario: 手機版
- **WHEN** 使用者在手機寬度（375px）的觀看頁有 `demo_kick`
- **THEN** `demo_kick` 那張卡片標示為 Kick，播放器下方顯示音量提示，總音量旁說明調不到 Kick
- **AND** 頁面沒有橫向捲動，直向與橫向都一樣

### Requirement: 改變視窗大小不影響 Kick 的播放與靜音
Kick 播放器內部的寬度 SHALL 一律不小於 800px，視窗較窄時 SHALL 以等比例縮小顯示並填滿視窗可用的寬度。使用者拖曳調整視窗、切換布局、或進出劇院模式時，系統 SHALL NOT 因為大小改變而重新載入播放器，靜音狀態 SHALL 維持不變。旋轉手機會換成另一種版面，三個平台的播放器都會重新載入；重新載入後 SHALL 沿用本站記錄的靜音狀態。

#### Scenario: 靜音的視窗拖小
- **WHEN** `demo_kick` 的視窗寬 1000px 且靜音，使用者把它拖到寬 400px
- **THEN** 播放器完整顯示在視窗裡，沒有被裁切
- **AND** 播放器內部的寬度是 800px，沒有重新載入
- **AND** 沒有發出聲音

#### Scenario: 視窗放大
- **WHEN** 使用者把 `demo_kick` 的視窗從寬 400px 拖到寬 1000px
- **THEN** 播放器以原尺寸填滿視窗，沒有重新載入

### Requirement: 本站的控制項不蓋住 Kick 播放器
Kick 視窗的工具列、名稱與操作提示 SHALL 放在播放器以外的一列，SHALL NOT 疊在播放器上。平常就看得到的把手與標籤（房間模式的底部把手、邊緣停靠型動態島的把手、聊天室收合後的展開標籤）同樣 SHALL NOT 疊在播放器上。一般畫布與房間模式都適用。使用者主動叫出的面板與指令列、拖曳與調整大小的過程中暫時出現的標示不在此限。

#### Scenario: 一般畫布
- **WHEN** 使用者把滑鼠移到 `demo_kick` 的視窗上
- **THEN** 工具列在播放器上方的獨立一列，拖曳、放大、重新載入與移除都能操作
- **AND** 沒有任何本站的按鈕或提示文字疊在播放器上

#### Scenario: 房間模式
- **WHEN** 使用者在房間模式有 `demo_kick`，並把滑鼠移到那一格上
- **THEN** 名稱、靜音狀態與工具按鈕都在播放器以外的一列
- **AND** 沒有任何本站的按鈕或文字疊在播放器上

#### Scenario: 房間模式的舞台是 Kick
- **WHEN** 使用者在房間模式的舞台版型把 `demo_kick` 放上舞台，另有 `demo_channel` 在候場
- **THEN** `demo_channel` 排在舞台旁邊，沒有疊在 `demo_kick` 上

#### Scenario: 聊天室收合後的展開標籤
- **WHEN** 畫布上有 `demo_kick`，使用者收合聊天室
- **THEN** 右緣的展開標籤看得到，沒有疊在播放器上

#### Scenario: 邊緣停靠型動態島
- **WHEN** 使用者選了邊緣停靠型動態島，畫布上有 `demo_kick`
- **THEN** 停靠的把手看得到，沒有疊在播放器上

### Requirement: Kick 聊天室
Kick 直播的聊天室視窗 SHALL 顯示該頻道的 Kick 聊天室，並提供「另開視窗」按鈕開啟同一個聊天室；按鈕的說明 SHALL 指出 Kick 要在新視窗才能發言。嵌入的 Kick 聊天室不能登入，所以聊天室下方 SHALL 一直顯示「發言請另開視窗」，SHALL NOT 蓋住聊天室；按它 SHALL 開啟同一個新視窗。共用聊天室與房間模式的分頁 SHALL 把每個 Kick 頻道列為獨立分頁。合併聊天室 SHALL 維持只合併 Twitch。

#### Scenario: 另開視窗
- **WHEN** 使用者按 `demo_kick` 聊天室的「另開視窗」
- **THEN** 新視窗開啟 `demo_kick` 的 Kick 聊天室

#### Scenario: 聊天室下方的發言提示
- **WHEN** 畫布上有 `demo_kick` 的聊天室，使用者按聊天室下方的「發言請另開視窗」
- **THEN** 新視窗開啟 `demo_kick` 的 Kick 聊天室
- **AND** 提示沒有蓋住聊天室，Twitch 的聊天室沒有這個提示

#### Scenario: 共用聊天室切換到 Kick
- **WHEN** 畫布使用共用聊天室，有 `demo_channel` 與 `demo_kick`，使用者選 `demo_kick` 的分頁
- **THEN** 聊天室換成 `demo_kick` 的 Kick 聊天室
- **AND** 兩個播放器都沒有重新載入

#### Scenario: 合併聊天室開著
- **WHEN** 合併聊天室開著，畫布上有 `demo_channel`、`night_radio` 與 `demo_kick`
- **THEN** 「合併」分頁只包含兩個 Twitch 頻道
- **AND** `demo_kick` 是另外一個分頁

### Requirement: 畫面上正確標示 Kick
凡是列出畫布上直播並標示平台的地方（聊天室分頁與選單、布局縮圖、手機版觀看與聊天頁），Kick 直播 SHALL 使用 Kick 自己的標示色，SHALL NOT 顯示成 YouTube 或 Twitch。貼上不支援的網址時，錯誤訊息 SHALL 把 Kick 列在支援的平台裡。

#### Scenario: 三個平台並列
- **WHEN** 畫布上各有一個 Twitch、YouTube 與 Kick 直播，使用者打開布局清單
- **THEN** 三路的平台標示色各不相同

#### Scenario: 不支援的網址
- **WHEN** 使用者貼上 `https://example.com/live` 並送出
- **THEN** 錯誤訊息列出 Twitch、YouTube 與 Kick

### Requirement: 收藏目前畫布時說明 Kick 沒有被收藏
使用者用動態島把目前畫布上的直播一次加入收藏時，系統 SHALL 略過 Kick 直播並告訴使用者略過了幾個，SHALL NOT 讓使用者以為 Kick 已經收藏。

#### Scenario: 混合平台
- **WHEN** 畫布上有 `demo_channel` 與 `demo_kick`，使用者按動態島的快速收藏
- **THEN** 收藏裡多了 `demo_channel`，沒有 `demo_kick`
- **AND** 畫面顯示有 1 個 Kick 直播沒有收藏

#### Scenario: 只有 Kick
- **WHEN** 畫布上只有 `demo_kick`，使用者按動態島的快速收藏
- **THEN** 畫面顯示目前不能收藏 Kick 直播，沒有出現收藏成功的訊息
