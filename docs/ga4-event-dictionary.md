# GA4 事件字典

> 對應程式碼版本 `feat/ga4-fixes`。新增/移除事件時請同步更新本文件。

## 事件來源類型

- **GA4 內建**：GA4 SDK 自動送的事件（如 `session_start`、`first_visit`、`user_engagement`）
- **手動送**：本專案程式碼用 `track.*` 結構化 helper 或 `logEvent()` 向後相容 wrapper 送
- **強化評估**：GA4 後台啟用的自動評估（如 `scroll`、`click`、`form_start`、`video_start`）

## 結構化事件（spec 對齊，新事件首選）

定義在 [src/utils/analytics.ts](../src/utils/analytics.ts) 的 `track` 物件。

| 事件名稱 | 觸發時機 | 參數 | 是否標關鍵事件 | 程式碼位置 |
|---|---|---|---|---|
| `apply_preset` | 套用儲存的 preset 或預設 template 布局 | `preset_name`, `stream_count` | ✓ | [useStreamStore.ts applyLayout/applyTemplateLayout](../src/store/useStreamStore.ts) |
| `apply_custom` | 套用自訂布局 | `stream_count` | ✓ | [useStreamStore.ts applyCustomLayout](../src/store/useStreamStore.ts) — 待補 |
| `create_custom` | 新建自訂布局 | `stream_count` | — | [useStreamStore.ts createCustomLayout](../src/store/useStreamStore.ts) — 待補 |
| `change_layout` | 切換布局類型 | `layout_type`, `stream_count` | — | 待補 |
| `change_chat_layout` | 切換聊天室位置 | `chat_position` | — | 待補 |
| `add_favorite` | 收藏成功加入一筆（批次匯入每筆各送一次） | `platform` | — | [FavoritesService.ts](../src/features/favorites/FavoritesService.ts) |
| `remove_favorite` | 移除收藏 | `platform`, `channel_name` | — | [FavoritesManagerMain.tsx remove](../src/features/favorites/components/FavoritesManagerMain.tsx) — 待從 logEvent 遷移 |
| `batch_import` | 批量匯入收藏 | 現況經 `logEvent`：`event_category`, `event_label`, `value`（筆數）；遷移到 `track.batchImport` 後是 `import_count`, `entry_point` | ✓ | [BatchImportSection.tsx](../src/features/favorites/components/BatchImportSection.tsx) — 待從 logEvent 遷移 |
| `twitch_import` | Twitch 追隨頻道匯入 | `import_count` | — | **dev only** — main 沒此功能 |
| `export_json` | 匯出收藏 JSON | — | — | [BackupSection.tsx](../src/features/favorites/components/BackupSection.tsx) — 待從 logEvent 遷移 |
| `import_json` | 匯入收藏 JSON | — | — | 同上 |
| `toggle_mute_all` | 全體靜音切換 | `is_muted` | — | 待補 |
| `click_donation_cta` | 點擊贊助按鈕 | `location`, `payment_method` | ✓ | **待 dev 贊助 UI 上線後接** |
| `view_search_results` | 「加入直播」搜尋框查到結果（沒有結果也送，`result_count` 是 0）。不送的情況：貼網址或查詢字含斜線、`@` 前面有字（像 Email，打到一半也算；開頭是 `@` 的 YouTube 代稱照送）、搜尋沒查成（伺服器錯誤、逾時、網路錯誤）、結果回來時搜尋框已經不在。同一個搜尋框連續對同一組查詢字與平台只送一次 | `search_term`, `result_count`, `platform` (twitch/youtube) | ✓ | [useStreamSearch.ts](../src/components/Navigation/useStreamSearch.ts) |
| `stream_start` | 加入新直播視窗 | `platform` (twitch/youtube/kick), `is_first_stream` | ✓ | [useStreamStore.ts addStream](../src/store/useStreamStore.ts) |
| `stream_milestone` | 觀看時間達到里程碑 | `milestone_minutes` (5/15/30/60) | — | [useStreamHeartbeat.ts](../src/hooks/useStreamHeartbeat.ts) |
| `schedule_open_multi` | 開台週表勾選後按「在畫布同時觀看」 | `selected_count`, `added_count`, `tab` (live/upcoming/mixed), `scope` (all/favorites) | ✓ | [useScheduleSelection.ts](../src/features/schedule/useScheduleSelection.ts) |
| `schedule_filter_change` | 開台週表切換篩選或日期 | `filter` (scope/nationality/group/platform/day), `filter_value` | — | [ScheduleBoard.tsx](../src/features/schedule/ScheduleBoard.tsx) |
| `schedule_watch` | 週表卡片按「觀看」單開一路 | `platform`, `status`, `entry_point` (board/person), `result` (added/switched/full/failed) | — | [useWatchOnCanvas.ts](../src/features/schedule/useWatchOnCanvas.ts) |
| `embed_copy` | 嵌入產生器按「複製網址」或「複製嵌入碼」 | `type` (url/code), `kind` (person/group), `theme`, `days`, `lang` | — | [EmbedScheduleDialog.tsx](../src/features/schedule/EmbedScheduleDialog.tsx) |
| `embed_download` | 嵌入產生器下載週表圖 PNG | `kind` (person/group), `theme`, `days`, `lang` | — | [EmbedScheduleDialog.tsx](../src/features/schedule/EmbedScheduleDialog.tsx) |
| `canvas_shell_switch` | 換畫布外殼 | `from`, `to`, `entry_point` (prompt/settings) | — | [analytics.ts](../src/utils/analytics.ts) `track.canvasShellSwitch` |
| `song_playlist_create` | 建立歌單 | `entry_point` (blank/queue/share/add_menu), `song_count` | — | [analytics.ts](../src/utils/analytics.ts) `track.songPlaylistCreate` |

## 投稿、回報、歌回與公告

定義在 `track` 物件。伺服器收下才送；被拒絕、逾時、網路錯誤、使用者取消都不送。事件不帶使用者填寫的內容（名稱、說明、備註、聯絡方式、網址、問卷回答）。

| 事件名稱 | 觸發時機 | 參數 | 程式碼位置 |
|---|---|---|---|
| `contribute_submit` | 推薦 VTuber 或投稿週表，伺服器收下 | `kind`：`vtuber`（推薦 VTuber）、`schedule`（投稿週表） | [contribute/api.ts](../src/features/contribute/api.ts) |
| `report_submit` | 資料回報送出成功 | `kind`：`vtuber_info`、`stream`、`roster`、`missing_vtuber` | [contribute/api.ts](../src/features/contribute/api.ts) |
| `song_submit` | 歌回時間軸投稿成功 | `kind`：`new`（新歌回）、`revision`（修正既有歌回）；`song_count`：這次送出的片段數 | [songs/submitApi.ts](../src/features/songs/submitApi.ts) |
| `song_play` | 歌回的一個片段被記成一次播放。規則和站上的播放次數相同：聽滿 30 秒或片段一半，同一首 30 分鐘內只算一次 | — | [usePlayReporter.ts](../src/features/songs/hooks/usePlayReporter.ts) |
| `announcement_respond` | 公告的投票或問卷送出成功。伺服器回「已經回應過」、後台預覽不送 | `kind`：`poll`（投票）、`survey`（問卷） | [announcements/api.ts](../src/features/announcements/api.ts) |

`kind` 已在 GA4 後台登錄成事件範圍的自訂維度、`result_count` 登錄成自訂指標「搜尋結果數」（2026-12-09；登錄前送出的事件不會補進報表）。`embed_copy`、`embed_download` 的 `kind` 會一起進同一個維度。`search_term` 是 GA4 內建維度，`platform`、`song_count` 已登錄。

沒有涵蓋：

- 送出失敗沒有事件，失敗原因看伺服器日誌。
- 意見回饋（`src/features/feedback/`）沒有事件。
- 歌回頁與週表頁自己的篩選搜尋不送 `view_search_results`。
- `view_search_results` 在使用者打字停超過 0.5 秒時就會搜尋，所以打到一半的字也會各送一次。
- `song_play` 不帶歌曲代碼；每首歌的播放次數看站上的統計。
- `song_play` 的「同一首 30 分鐘內只算一次」記在瀏覽器的 localStorage。localStorage 不能用時（被停用、容量滿），同一首隔一分鐘以上再聽滿會再送一次；站上的播放次數另有伺服器端的去重，不受影響。
- 使用者改了查詢字、新的搜尋還沒開始（停不到 0.5 秒）時，上一個查詢字的結果若剛好回來，會顯示並送出。

## 帳號

定義在 `track` 物件，從 [authStore.ts](../src/features/auth/authStore.ts) 與 [mfa.ts](../src/features/auth/mfa.ts) 送出。都不帶 user id、Email、顯示名稱。`method` 是平台：`twitch`、`google`、`discord`，不知道時是 `unknown`（部署當下正在平台那邊登入的人）。

| 事件名稱 | 觸發時機 | 參數 |
|---|---|---|
| `sign_up` | 帳號是這次登入才建立的（建立時間與這次登入時間差不到一分鐘），緊接著會再送 `login` | `method` |
| `login` | 從平台帶著 `?code=` 回來的那次載入、登入完成（開了兩步驟驗證的帳號要等輸入驗證碼）。還原既有的登入、切回分頁、綁定回來、已登入的人重新授權 Twitch（匯入追蹤清單）都不送 | `method` |
| `login_error` | 平台登入回來帶著錯誤。使用者自己在平台按取消（`access_denied`）不送 | `reason`：顯示給使用者的同一個錯誤碼，平台那端失敗是 `external_failure` |
| `logout` | 已登入的人登出，或登入被伺服器結束。同一個登入在同一個瀏覽器只送一次，不論開了幾個分頁。登入還沒完成（等驗證碼）就結束不送 | `reason`：`user`（自己按）、`kicked`（伺服器說這個登入已經不存在，通常是被其他裝置的新登入踢掉）、`expired`（登入不能用了，但伺服器沒說它不存在：放太久、權杖無效、帳號停用、瀏覽器的登入資料被清掉）、`account_deleted`（刪除帳號後） |
| `account_link` | 綁定另一種登入方式成功 | `method` |
| `account_link_error` | 綁定失敗。使用者自己在平台按取消（`access_denied`）不送 | `reason`：錯誤碼，最常見是 `identity_already_exists` |
| `account_unlink` | 解除一種登入方式成功 | `method` |
| `two_factor_enable` | 啟用兩步驟驗證成功 | — |
| `two_factor_disable` | 停用兩步驟驗證成功 | `entry_point`：`settings`（設定頁）、`backup_code`（用備援碼解除） |
| `account_delete` | 刪除帳號成功，緊接著會再送 `logout`（`reason: account_deleted`） | — |

`login`、`sign_up` 是 GA4 的建議事件，`method` 是內建維度。`reason` 已在 GA4 後台登錄成事件範圍的自訂維度（2026-12-09）。

已知的缺口：

- `kicked` 不只是被踢：帳號在別的瀏覽器被刪除、或 session 被管理者刪掉，續期時伺服器的回應和被踢一樣，也會記成 `kicked`（畫面上同樣顯示被踢的提示）。
- 這項修正上線之前，切回分頁時伺服器回 401／403 一律記成 `kicked`；之後只有伺服器明確說「登入不存在」才是 `kicked`，其餘是 `expired`。
- `expired` 只進事件，畫面上沒有提示，使用者只會看到自己變成未登入。
- 被踢的人要等這個瀏覽器下一次向伺服器確認才會送 `logout`：開頁、切回分頁（每分鐘最多查一次）、或權杖續期時。分頁關掉之後再也沒開的人不會送。
- 這項修正上線之前，`kicked` 只在「分頁沒關、權杖還沒過期、切回分頁」時送得出來，其他情況只看得到 `login_state` 變成 `anon`。比較上線前後的 `kicked` 數字時要算進去；`expired` 是上線後才有的值。
- 平台登入完成後回到的是另一個分頁（例如手機上由平台 App 開新分頁回來）時不送 `login`：記登入方式的旗標放在 `sessionStorage`，不跨分頁。
- 帳號建立後一分鐘內登出再登入，會再送一次 `sign_up`。
- 在別的分頁登出、刪除帳號時，這個分頁只會把 `login_state` 改成 `anon`，不再送一次 `logout`。兩個分頁同時發現被踢，偶爾仍可能各送一次（靠瀏覽器的鎖擋，不是絕對）。
- 管理後台（`/admin`）的登入登出不送這些事件。

## Heartbeat / Session（觀看時長系統）

[src/hooks/useStreamHeartbeat.ts](../src/hooks/useStreamHeartbeat.ts) 自動管理：

| 事件 | 頻率 / 時機 | 參數 |
|---|---|---|
| `stream_heartbeat` | 每 60 秒（前景時） | `stream_count`, `platforms` (畫布上出現的平台，字母順序以逗號串接：`kick`、`twitch`、`youtube`，例如 `kick,twitch,youtube`), `total_watch_seconds`, `is_active` |
| `session_pause` | 視窗切到背景（工作階段已過期時不送，見下方） | `active_watch_seconds` |
| `session_resume` | 視窗回到前景 | — |
| `session_end` | `pagehide` 事件（工作階段已過期時不送，見下方） | `total_watch_seconds`, `max_concurrent_streams` |

工作階段過期：GA4 的工作階段在 30 分鐘沒有事件後結束。網站距離上一個事件（同一個瀏覽器的所有分頁一起算）超過 30 分鐘時，下一個事件之前會先補一個 `page_view`；`session_pause`、`session_end` 與分頁已隱藏時回報的 `web_vitals` 這時不送。規格在 `openspec/specs/analytics-events/spec.md`。

## Page View

| 事件 | 觸發 | 來源 |
|---|---|---|
| `page_view` | App 首載 + SPA 路由變更 + 工作階段過期後的第一個事件之前 | [App.tsx:51](../src/App.tsx#L51) `logPageView()` 首載；[useRouter.ts:60](../src/hooks/useRouter.ts#L60) 路由變更 |

> 已刪除的重複觸發點（不再使用）：
> - useRouter L61 額外的 `logEvent('Navigation', 'page_view', page)`
> - AboutPage / PrivacyPage 的 `useEffect → logEvent('AboutPage'/'PrivacyPage', 'page_view')`

## 向後相容（deprecated）

`logEvent(category, action, label?, value?)` 仍可用，內部對映為 `gtag('event', action, {event_category, event_label, value})`。**新事件請改用 `track.*`**，這個 wrapper 不會再加新功能。

仍透過 `logEvent` 送的事件（待逐步遷移）：

| 事件名稱 | 用法 |
|---|---|
| `tracking_disabled` | Privacy 拒絕追蹤（`entry_point` 固定 `user_action`） |
| `toggle_theme` | 主題切換（AboutPage / PrivacyPage） |
| `click_social` | 社群連結點擊 |
| `click_nav` | WelcomeCard 導覽連結 |
| `click_support` | Buy Me a Coffee 點擊 |
| `open_modal` | Tutorial / VersionHistory / Feedback modal 開啟 |
| `submit_success` / `submit_error` | Feedback 提交結果 |
| `switch_tab` | Tutorial 切頁 |
| `feature_used` | 功能首次使用（userSegmentation） |
| `segment_update` | 使用者分群更新 |
| `remove_favorite` / `batch_*` / `export_json` / `import_json` | 收藏管理（已有結構化 helper，待替換呼叫端） |

## User Properties

用 [src/utils/analytics.ts](../src/utils/analytics.ts) 的 `setUserProperties()` 設定。GA 還沒啟動（gtag.js 還在載入，或使用者還沒同意 Cookie）時先記著，啟動後套用，排在補送的事件之前。

[src/utils/userSegmentation.ts](../src/utils/userSegmentation.ts) 設定：

- `visitor_type`：`new` / `returning` / `power_user`
- `visit_frequency`：訪問頻次分群
- `feature_depth`：使用功能深度
- `session_length`：本工作階段累積長度

[src/features/auth/authStore.ts](../src/features/auth/authStore.ts) 設定：

- `login_state`：`signed_in`（已登入）、`anon`（未登入，含平台登入完成但還沒輸入兩步驟驗證碼）。登入狀態改變時更新
  - 已登入的人每次載入頁面，第一個 `page_view` 可能比 `login_state` 早送出（登入資料要等 Supabase SDK 載好才知道）。這個 `page_view` 帶的是這位使用者上一次的值，不是這次設定的

> 這 5 個都已在 GA4 後台「自訂定義」登錄為使用者範圍的自訂維度（`login_state` 於 2026-12-09 登錄）。

## User-ID

網站不設 GA4 的 user_id，事件也不帶帳號的 id、Email 或顯示名稱。已登入與未登入只用使用者屬性 `login_state` 區分。
