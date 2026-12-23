## Context

研究依據：vault 的〈Kick 直播平台嵌入、聊天室與官方 API〉。設計要面對的事實（標「實測」的是 2026-12-22 在桌機 Chrome 量的）：

| 事實 | 來源 |
|---|---|
| 播放器網址 `https://player.kick.com/<slug>?autoplay=true&muted=<bool>`，沒有 postMessage 或 JS API | 官方嵌入說明、實測 |
| 讀不到播放器目前的靜音與音量；有聲時音量固定從 60% 開始 | 實測 |
| 頁面還沒被互動過時要求有聲播放，會退回靜音播放 | 實測 |
| iframe 寬度從寬縮過 768px，播放器會自己解除靜音；768px 以下沒有音量鈕 | 實測 |
| 固定 800px 寬再用 CSS 縮到 480、320px，音量鈕看得到也按得到 | 實測 |
| 改 iframe 的 `src`：約 1.5 秒恢復有聲，但 `history.length` 從 2 變 3 | 實測 |
| 重建 iframe 元素：約 1.6～2.1 秒恢復，`history.length` 不變 | 實測 |
| slug 大寫也能播放 | 實測 |
| 有畫面的 Chrome：寬度在 1200、1000、810、801、800px 之間來回，靜音維持不變；縮到 700px 立刻自己開聲音 | 實測 |
| 開發者條款：只能用官方播放器、不得遮蓋 | [Kick 開發者條款](https://dev.kick.com/terms-of-service) |
| 聊天室 popout 頁可以放進 iframe，但在 iframe 裡登入會失敗 | 實測；[KickDevDocs #262](https://github.com/KickEngineering/KickDevDocs/issues/262) |

現有程式的 `StreamIframe` 圍繞「有 player 物件可以呼叫」設計（註冊、套用音量、輪詢偏移、背景降畫質），Kick 一項都用不到。

## Goals / Non-Goals

**Goals:**

- Kick 能和另外兩個平台混著看，靜音操作的結果一致。
- 做不到的（調音量、在內嵌聊天室發言）在畫面上講清楚。
- 不改變 Twitch、YouTube 的行為。

**Non-Goals:**

- 偵測使用者在 Kick 播放器裡自己按的靜音。做不到，見 Risks。
- 建立通用的「平台外掛」架構。只有三個平台，差異集中在少數幾處。
- 階段 2、3 的內容。

## Decisions

### 1. Kick 播放器是獨立元件，由 StreamIframe 分流

新增 `src/components/Canvas/WindowParts/KickPlayer.tsx`。現在的 `StreamIframe` 改名為內部的 SDK 版本，對外的 `StreamIframe` 只看平台決定渲染哪一個；畫布 1 處、手機版 2 處的呼叫端不用改。

| 做法 | 結果 |
|---|---|
| 獨立元件（採用） | Kick 只是一個 iframe，不碰 `playerStore`、偏移輪詢與首次互動重套 |
| 在現有元件裡加分支 | 每個 effect 都要多一個「Kick 就跳過」，容易漏 |

分流一定要在元件層：在同一個元件裡先判斷平台再呼叫 hook 會違反 hook 規則。

### 2. 靜音＝用新的 key 重建 iframe

iframe 的 React `key` 由 slug、實際靜音狀態、進入總靜音的次數與 `_reloadKey` 組成，任何一個變就換新元素。總靜音次數是必要的：新直播預設標成靜音，使用者常會直接在播放器裡開聲音，這時只看靜音狀態的話，按全部靜音不會有任何變化。不改 `src`：那會在瀏覽器歷史多留一筆，使用者按上一頁會先倒退播放器。

- `allow` 必須有 `autoplay`；沒有的話，重建後仍是靜音（實測）。另加 `fullscreen`。
- 不延遲也不合併連續點擊：重建會立刻移除舊的播放器，按靜音時聲音馬上消失。
- `volume` 不進 key，調總音量不會重新載入。

### 3. 還沒互動過的頁面先靜音播放，第一次互動後補開聲音

頁面沒有互動過（`navigator.userActivation.hasBeenActive` 是 `false`）時，不管設定都用 `muted=true` 載入；監聽第一次 `pointerup`／`keydown`，確認已算互動後，設定為有聲的那幾路重建一次。這和 `StreamIframe` 對 Twitch、YouTube 的處理一致，判斷條件抽成共用的 hook。瀏覽器沒有 `userActivation` 時當成已互動，由 Kick 自己退回靜音。

### 4. 固定最小 800px 寬，用 CSS 縮放

外框用 `ResizeObserver` 量寬高：內部寬度＝`max(800, 外框寬)`，比例＝外框寬 ÷ 內部寬度，內部高度＝外框高 ÷ 比例，`transform-origin: 0 0`。直接寫 iframe 的 style，不經過 React state，拖曳時不重繪。

- 量到寬度是 0（視窗暫時隱藏）時不更新，避免除以 0，也避免縮過 768px。
- 內部寬度永遠連續而且不低於 800px，所以跨過 800px 時不會觸發 Kick 的版面切換。
- 選 800 不選 769：留一點餘裕給捲軸與小數誤差；800 是實測過的值。

### 5. store 照舊保留 Kick 的 `level`，介面不顯示

不為 Kick 改音量模型的資料形狀。`level` 會跟著總音量等比例縮放，但沒有人讀它。這樣「每路 ≤ 總音量」的規則、已存的畫面與排序都不用特例。

用一個函式 `supportsVolume(platform)`（放在 `audioLevels.ts`）決定媒體控制要不要列出這一路。桌機的總音量調到 0 會呼叫 `setAllMuted`，手機版原本會保留各路的數字而仍是有聲（三個平台都一樣），改成歸零時進入總靜音，與桌機一致。

### 6. Kick 視窗的工具列獨立一列

Kick 的標誌在左上、頻道資訊在右上、播放與音量鍵在左下。房間模式的懸浮工具（左上）與名稱標籤（左下，平常一直顯示）剛好各蓋住一個。

聊天室視窗已經有「工具列佔一列、內容在下面」的版面，Kick 直播視窗沿用它：

- 一般畫布：工具列一直顯示，拖曳把手、放大、設為主畫面、重新載入、移除都在。不顯示 hover 操作提示。
- 平常就看得到的把手（房間底部把手、邊緣停靠把手、聊天室展開標籤）：畫布上有 Kick 時，整張畫布讓出它們佔的那一條。
- 下方兩個縮放角會吃掉播放鍵的點擊，Kick 視窗不放；上方兩角與四條邊仍可縮放。
- 房間模式：名稱、靜音狀態與工具按鈕合成一列，不用左下角標籤；閒置時也不收起，因為收起會改變播放器的大小。

考慮過「維持懸浮，只移開標誌的位置」：小視窗裡沒有一塊夠大又不碰到 Kick 元素的位置，而且 Kick 改版就失效。

### 7. 網址解析：只收「剛好一段路徑」

| 輸入 | 結果 |
|---|---|
| `kick.com/<slug>`、`www.`、`player.kick.com/<slug>` | 頻道 |
| 有第二段路徑（`/videos/…`、`/clips/…`、`popout/<slug>/chat`） | 不支援的 Kick 網址 |
| 帶 `clip` 查詢參數 | 不支援的 Kick 網址 |
| 保留字（`browse`、`categories`、`category`、`clips`、`following`、`search`、`video`、`dashboard`、`popout`、`settings` 等） | 不支援的 Kick 網址 |

- slug 轉小寫，沿用 `validateChannelId` 的字元規則。
- `originalUrl` 正規化成 `https://kick.com/<slug>`。現在的重複檢查比對 `originalUrl` 字串，不正規化就會漏掉大小寫與 `player.` 的差別。只對 Kick 這樣做，不動另外兩個平台。
- `useStreamSearch` 的 `isStreamUrl` 要認得 `kick.com/`，否則貼到一半會被拿去搜尋 Twitch，也會送出搜尋事件。
- 頻道不存在時不另外檢查，讓 Kick 播放器自己顯示錯誤。本站沒有 API 可以查。

### 8. 分享連結用 `ki:`

`ki:<slug>`，開啟與產生都轉小寫。舊版網頁遇到未知前綴會略過，所以部署期間不會壞；使用者若還開著舊分頁，只會少看到 Kick 那幾路。

### 9. 聊天室用 popout 頁，內嵌與另開視窗同一個網址

`https://kick.com/popout/<slug>/chat`。沿用現有的 `sandbox` 屬性：2026-12-22 在有畫面的 Chrome 比對過，加與不加都在 4 秒內顯示聊天室，而且持續有新訊息。

`StreamChat`、`ChatPopoutButton` 現在是「不是 Twitch 就當 YouTube」，要改成明確列出三個平台，並用 TypeScript 的窮舉檢查擋住以後漏改。

分頁規則（`chatRole` 的 `other`）不改：它本來就是「不是 Twitch 的都獨立分頁」。布局縮圖的色線從 `'twitch' | 'youtube' | 'both'` 改成平台清單，才畫得出三色。

### 10. 平台標示集中成一份

`PLATFORM_DOT` 現在有兩份、手機版還有三處二選一。合成一份 `Record<StreamPlatform, …>`，少填一個平台型別檢查就不過。Kick 用 `#53FC18`；標示旁一律有頻道名稱，不只靠顏色分辨。

### 11. 快速收藏略過 Kick，但要說出來

`favoritesService.addFavorite` 遇到 Kick 網址會存成 `other`。這次不使用這條路：階段 2 會有正式的 Kick 平台值，先存成 `other` 之後還要轉換使用者的本機與雲端資料。使用者自己在收藏管理貼 Kick 網址時維持現狀（存成 `other`），不在這次處理。

## Risks / Trade-offs

- [使用者在 Kick 播放器裡自己按靜音，本站不知道，M 的狀態可能相反] → 無法偵測。常見問題寫明；按兩次 M 會回到一致的狀態，進入總靜音一律會變成靜音。
- [切換靜音會中斷約 2 秒，也可能再看到片頭廣告] → 使用者已同意先接受。房間模式每換一次焦點，有變動的 Kick 都會重新載入。
- [popout 聊天室不是官方文件列出的嵌入方式，之後可能被擋] → 「另開視窗」是獨立的路徑，內嵌失效時仍可用。
- [小視窗裡的 Kick 按鈕會等比例變小，手機上可能不好按] → 上 main 前用真手機確認；不好按就只能在播放器全螢幕時調音量，要寫進說明。
- [CSS 縮放算不算條款所說的「修改播放器」，條款沒寫明] → 等比例縮放、完整顯示、不裁切。Kick 若有意見，退路是限制最小視窗寬度。
- [小視窗也以 800px 載入，畫質可能比需要的高、比較吃頻寬] → 驗證時看 4 路混合的實際表現。
- [假播放器只能證明網址與重新載入次數，證明不了真的有聲音] → 自動驗證與真實 Kick 驗證分開列，真實的那幾項不能用假播放器的結果代替。

## Migration Plan

1. 沒有資料庫與金鑰步驟。先推 `next`，在預覽站用真的 Kick 頻道驗證，再由使用者決定何時上 `main`。
2. 退回：還原這次的 commit。瀏覽器裡已存著 Kick 直播的使用者，舊程式會顯示空白視窗，可以自己移除；其他直播不受影響。

## Open Questions

- Safari、Firefox、iOS、Android 的自動播放與靜音行為都還沒測（開發機沒有安裝 Firefox）。結果若和桌機 Chrome 不同，要先回來改這份設計，再決定上 `main`。
