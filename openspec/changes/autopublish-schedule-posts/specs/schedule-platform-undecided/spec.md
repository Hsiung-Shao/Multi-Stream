## ADDED Requirements

### Requirement: 看不出平台的場次照樣列出

週表圖沒有標示平台時，場次 SHALL 上架並標成「平台未定」，MUST NOT 顯示為 YouTube 或 Twitch。

#### Scenario: 週表頁
- **WHEN** 場次平台未定
- **THEN** 卡片顯示灰色「平台未定」，頭像沒有平台色點

#### Scenario: 個人週表頁與嵌入小工具
- **WHEN** 場次平台未定
- **THEN** 兩處都寫「平台未定」，不寫平台名稱

### Requirement: 點平台未定的場次時不替觀眾猜

實況主有兩個平台時，系統 MUST 讓觀眾選擇平台；只有一個平台時 SHALL 直接使用那個平台。

#### Scenario: 兩個平台都有
- **WHEN** 觀眾按下平台未定場次的觀看按鈕，實況主有 YouTube 與 Twitch
- **THEN** 出現 YouTube 與 Twitch 兩個選項，選了才加入畫布或開啟頻道

#### Scenario: 只有一個平台
- **WHEN** 實況主只登錄 YouTube
- **THEN** 直接開 YouTube 頻道，不多問一步

### Requirement: 平台篩選不會藏掉未定場次

選了某個平台時，週表 SHALL 列出該平台的場次，以及有那個平台頻道的實況主的未定場次。

#### Scenario: 篩選 Twitch
- **WHEN** 觀眾選 Twitch，有一場平台未定，實況主有 Twitch 頻道
- **THEN** 該場次列出，仍標「平台未定」
- **WHEN** 實況主沒有 Twitch 頻道
- **THEN** 該場次不列出

### Requirement: 開台後換成正確平台

真實場次出現並與預告合併後，畫面 SHALL 顯示真實場次的平台，MUST NOT 因預告而顯示「也在」另一個平台。

#### Scenario: 預告未定、在 Twitch 開台
- **WHEN** 平台未定的預告與同一時間的 Twitch 直播合併
- **THEN** 只列一場 Twitch 直播，沒有「也在 YouTube」標籤
