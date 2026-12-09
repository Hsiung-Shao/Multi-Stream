## MODIFIED Requirements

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
