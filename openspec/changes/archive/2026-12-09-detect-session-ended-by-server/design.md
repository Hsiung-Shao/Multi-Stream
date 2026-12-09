## Context

`src/features/auth/authStore.ts` 用 `sb.auth.onAuthStateChange` 接 SDK 事件，一律 `apply(session)`。`SIGNED_OUT` 不帶原因，而且同一個瀏覽器的每個分頁都會收到（SDK 用 `BroadcastChannel` 轉播）。被踢的偵測只有 `checkSessionAlive()` 一條路：切回分頁時呼叫 `getUser()`，回 401／403／`session_not_found` 就 `signOut('kicked')`。

用真的 SDK（auth-js 2.115.0）加假後端跑出來的實際行為：

| 情況 | SDK 做了什麼 | 網站現在的反應 |
|---|---|---|
| 開頁時權杖已過期 | 初始化時續期，伺服器回 400 `refresh_token_not_found`，`_removeSession()`，發 `SIGNED_OUT` | 變成未登入，沒有提示、沒有 `logout` |
| 權杖過期後切回分頁 | 同上（SDK 自己的 visibilitychange 處理）；網站的 `getUser()` 拿到的是 400，不在 401／403 判斷內 | 同上 |
| 分頁一直在前景 | 過期前 90 秒續期被拒，權杖還有效所以先保留；過期後再試一次才 `_removeSession()` | 同上 |
| 開頁時權杖還沒過期 | 不連伺服器，直接還原 | 顯示已登入，直到切回分頁或過期 |
| 切回分頁、權杖沒過期（現有的路） | `getUser()` 回 403 `session_not_found`，SDK 也會 `_removeSession()` | 提示與 `logout {kicked}` 都有 |

SDK 會清掉登入的錯誤不只被踢：過期後續期收到任何 4xx（`session_expired`、`refresh_token_already_used`、429）都會。5xx 與網路錯誤不會（SDK 當成可重試）。所以不能把「不是自己按的 `SIGNED_OUT`」一律當成被踢。

SDK 對外不給原因：`_recoverAndRefresh` 與自動續期把錯誤吞掉（只有 debug log），`SIGNED_OUT` 的參數是 `null`。能看到伺服器錯誤碼的公開介面只有 `createClient` 的 `global.fetch`。

## Goals / Non-Goals

**Goals:**

- 被踢不管怎麼發現，都顯示提示、送一次 `logout {kicked}`。
- 另一個分頁的登出、刪除帳號不誤判。
- 同一次登出跨分頁只送一次 `logout`。
- 被踢與其他原因的登入失效分得出來。

**Non-Goals:**

- 過期時的畫面提示。
- 改變踢人的規則（誰踢誰、什麼時候踢）。
- 跨瀏覽器或跨裝置的去重。

## Decisions

### 1. 在 fetch 邊界記下伺服器的回答

Supabase 用戶端改用包一層的 `fetch`。`/auth/v1/` 的回應失敗、錯誤碼是 `refresh_token_not_found` 或 `session_not_found` 時，把「目前存在 localStorage 的那個 session 被踢了」寫進紀錄。其他請求與其他錯誤碼原樣放行、不記。

| 做法 | 結果 |
|---|---|
| 包 `fetch`（採用） | 公開介面；拿到伺服器的錯誤碼；在 SDK 處理回應之前就記下，早於任何 `SIGNED_OUT` |
| 讀 SDK 的私有欄位 `lastRefreshFailure` | 拿得到錯誤，但是私有欄位，升級就可能壞 |
| 不分原因，非自己按的 `SIGNED_OUT` 都算被踢 | 429 或過期會被說成「在其他裝置登入」，是錯的 |
| `SIGNED_OUT` 之後自己再問伺服器 | 權杖已經被 SDK 清掉，問不到 |

包在 `src/lib/supabase.ts` 而不是讓 `authStore` 註冊監聽：`getSupabase()` 還有別的呼叫者（收藏直播狀態、YouTube 頻道資料），用戶端可能比 `initAuth()` 早建立，SDK 初始化時的續期就會漏接。

### 2. 一份跨分頁的紀錄，以 session 為鍵

`localStorage['ms_session_end'] = { sid, reason, reported }`，只留最近一筆。

- `sid`：存取權杖 JWT 的 `session_id`。同一個登入在所有分頁都一樣，續期、輸入驗證碼後也不變；重新登入會換。沒有 `session_id` 時用 `user.id@last_sign_in_at`。
- `reason`：`user`｜`kicked`｜`expired`｜`account_deleted`。
- `reported`：`logout` 送過了沒。

兩個動作（`src/lib/sessionEnd.ts`）：

- `noteKicked(sid)`：伺服器說這個 session 不存在。這個 `sid` 還沒有紀錄才寫。
- 送出登出請求（`/auth/v1/logout`，`scope` 不是 `others`）時，這個 `sid` 還沒有紀錄就寫成 `user`、已回報。`authStore` 的登出在呼叫 SDK 前已經寫好紀錄，所以這只會碰到不經 `authStore` 的登出：管理後台直接呼叫 SDK 的 `signOut`。不這樣做的話它會被當成登入過期、送出 `logout {expired}`；管理後台的登出本來就不送事件。記在 fetch 那層而不是改管理後台的兩個呼叫點：以後別處直接呼叫 SDK 登出也不會漏。
- `claimSessionEnd(sid, reason?)`：有人要回報這個 session 結束了。已經 `reported` 就回傳紀錄上的原因與 `first: false`。否則原因取「明確給的」→「紀錄上的」→ `expired`，寫回 `reported: true`，回傳 `first: true`。讀與寫包在 `navigator.locks` 裡（沒有這個 API 的瀏覽器直接做）。第一個回報的分頁馬上拿到結果，但寫完後多握住鎖 200 毫秒才放：localStorage 的寫入傳到別的分頁行程要時間，剛寫完就放鎖，下一個拿到鎖的分頁有時還讀不到。

用 `sid` 當鍵而不是時間窗（「最近 N 秒內有人按過登出」）：背景分頁的計時器會被瀏覽器延後到一秒甚至一分鐘，時間窗會漏。

紀錄在 SDK 發 `SIGNED_OUT` 之前就寫好（被踢在 fetch 回應時寫、自己登出在呼叫 SDK 前寫），所以哪個分頁先處理 `SIGNED_OUT` 都讀得到對的原因，不依賴分頁之間的事件順序。

### 3. authStore：知道沒有 session 的每條路都走同一個函式

`authStore` 記住「這個分頁目前的登入」`current = { sid, signedIn }`：`initAuth()` 載入 SDK 之前先從 localStorage 讀一次（開頁時權杖已過期的情況，SDK 在第一個事件之前就把它清掉了），之後每次 `apply(session)` 更新。

- `sessionGone(signedOut)`：localStorage 裡還存著同一個 session 時，看 SDK 有沒有發 `SIGNED_OUT`。沒發（開頁時 `getSession()` 回 `null`）就什麼都不做：權杖過期、續期又遇到伺服器故障或斷線時，SDK 交出 `null` 但沒有刪登入資料，那不是登出。有發就是別的分頁結束了登入、它的寫入還沒同步到這個分頁：Chrome 在分頁行程之間同步 localStorage 比 BroadcastChannel 慢，審查在兩個視窗並排、機器有負載時重現過。這時先等這個分頁讀得到「登入資料已刪掉」（`storedSessionRemoved`，每 20 毫秒看一次，最多 2 秒）：別的分頁是先寫紀錄再刪登入資料，同一個分頁的寫入照順序同步，所以讀到刪除時紀錄也到了。接著取走 `current`，`claimSessionEnd(sid)`。`first` 而且 `signedIn` 才送 `logout`；原因是 `kicked` 就設 `kicked: true`。
- SDK 事件的 session 是 `null`、或 `initAuth()` 的 `getSession()` 回 `null` 時，先 `await sessionGone()` 再 `apply(null)`。`logout` 因此排在 `login_state` 變成 `anon` 之前。
- `signOut(reason)`：取走 `current`，在呼叫 SDK 的 `signOut` 之前 `claimSessionEnd(sid, reason)`。自己按的原因蓋過紀錄上的 `kicked`（續期被拒後權杖還有效的那 90 秒內按登出，算自己登出）。
- `checkSessionAlive()` 什麼時候登出不改（401／403、或 SDK 說本機沒有登入資料），但原因不再由它認定：改成不帶原因的本機登出，原因讀紀錄。伺服器回 `session_not_found` 時 fetch 那層已經記下 `kicked`；其他情況（權杖無效、帳號停用、登入資料被清掉、別的分頁已經登出而這個分頁的廣播還排著沒處理）是紀錄上的原因或 `expired`，不顯示被踢提示。原本一律當被踢，審查時重現出四種誤判。SDK 清掉登入後的 `SIGNED_OUT` 與這裡的登出誰先取走 `current` 誰回報，另一個不做事。
- `kicked` 旗標只在紀錄上的原因是 `kicked` 時設，`apply()` 收到任何有效的 session 就清掉：被踢的分頁跟著別的分頁的新登入變成已登入後，不會把舊提示留到下一次登出。

`signOut` 在呼叫 SDK 之後，如果 localStorage 裡還留著這個 session 就自己刪掉：權杖過期又連不上伺服器時，SDK 拿不到 session 就直接回錯誤、不清登入資料，畫面是未登入、重新整理後卻又變回已登入，而紀錄已經標成回報過（之後真的被踢就沒有提示也沒有 `logout`）。接著在把狀態定成未登入之前，先等佇列裡的事件處理完：開頁時排進來、還帶著 session 的事件不會晚一步把狀態改回已登入。

事件帶著 session、但紀錄上這個 session 已經結束並回報過（`hasEnded`）時不套用：別的分頁切回前景時，SDK 可能讀到還沒同步刪除的登入資料，發出 `SIGNED_IN` 並廣播給每個分頁，不擋的話按登出的分頁和其他分頁都會變回已登入。

SDK 事件的處理改成一條依序執行的佇列：`sessionGone()` 要等鎖，是非同步的；不排隊的話 `SIGNED_OUT` 之後緊接的 `SIGNED_IN` 可能先套用。

### 4. 開頁還原登入後查一次

`initAuth()` 還原出登入、而且這次載入不是從平台帶 `?code=` 回來時，呼叫一次 `checkSessionAlive()`（不等它），並把它算進「每分鐘最多查一次」。代價是已登入的人每次整頁載入多一個 `GET /auth/v1/user`；未登入的訪客不受影響（連 SDK 都不載）。

### 5. `expired` 只進事件，不進畫面

`track.logout` 的 `reason` 多一個 `expired`。畫面上 `kicked` 旗標維持布林值，過期不顯示任何提示（現狀）。

## Risks / Trade-offs

- 帳號在別的瀏覽器被刪除、或管理者刪掉 session，續期時伺服器的回應和被踢一樣 → 會顯示被踢提示、`reason` 是 `kicked`。文件寫明。
- `reported` 的搶先靠 `navigator.locks` 互斥，但 localStorage 在不同分頁行程之間不是立刻同步的。在 verify 的無頭 Chromium 裡量過：兩個分頁同時搶 300 次，寫完就放鎖時有 36 次兩邊都以為自己是第一個；寫完多握 100 毫秒是 0 次。實作握 200 毫秒。代價是同一個瀏覽器的第二個分頁晚 200 毫秒才知道「已經有人回報」，這段時間它的畫面還停在已登入；回報的那個分頁不受影響。握的時間是量出來的經驗值，不是瀏覽器保證的上限，極慢的機器上仍可能各送一次。
- 被踢的證據（`noteKicked`）是在收到伺服器回應時寫的，沒有包在鎖裡。另一個分頁如果在這筆寫入傳到之前就處理 `SIGNED_OUT`，會把原因記成 `expired`、不顯示提示。背景分頁量不到（計時器被延後），兩個視窗並排、6 個並行時 18 次出現 2 次。修正是 `SIGNED_OUT` 時先等登入資料的刪除同步過來（決策 3），修正後同樣的跑法 36 次都過。同步超過 2 秒才到的話還是會記成 `expired`。
- 包 `fetch` 讓每個 Supabase 請求多一次字串比對；失敗的 auth 回應多一次 `clone().json()`。量很小。
- 每次整頁載入多一個 auth 請求 → 回應約 1–2 KB，只有已登入的人。
- 讀 SDK 存在 localStorage 的 session 格式（`sb-*-auth-token` 的 JSON）。`hasStoredSession()` 已經依賴這個鍵名；格式變了只會讓開頁過期那條路退回「不提示」，不會壞。

## Migration Plan

純前端改動，隨 `next` 與 `main` 的部署生效。回復就是 revert 這個 change 的 commit；`ms_session_end` 留在 localStorage 沒有副作用（改版清 localStorage 時會被清掉）。

## Open Questions

- 過期時要不要也給一行提示（需要五種語言的新文案）。
- 殘留的 `ms_oauth_fresh` 與重新授權 Twitch 踢其他裝置要不要改（見 proposal「不做」）。
