## ADDED Requirements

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

已登入的使用者登出時，網站 SHALL 送出一次 `logout`，`reason` 是 `user`（自己按登出）、`kicked`（切回分頁時發現被其他裝置的新登入踢掉）或 `account_deleted`（刪除帳號後）。登入還沒完成（等輸入驗證碼）就取消時 SHALL NOT 送出。

#### Scenario: 按登出

- **WHEN** 已登入的使用者在設定頁的帳號區按「登出」
- **THEN** 送出 `logout`，`reason` 是 `user`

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
