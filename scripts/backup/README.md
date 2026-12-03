# 正式資料庫每週備份

- `backup.mjs <config.json>`：以唯讀角色匯出 → gpg 公鑰加密 → 存兩處，各留 8 份。未加密的資料不寫入硬碟。
- `restore-check.mjs <備份檔> <私鑰檔>`：還原到沒有網路的一次性容器，核對每張表筆數。沒有還原到遠端的選項。
- `setup-role.mjs <密碼檔> <SQL 檔>`：產生 `backup_reader` 的密碼（DPAPI 加密檔）與建立角色的 SQL（只含雜湊）。
- 執行時把整個資料夾複製到專案外（worktree 會被清理），並以 Windows 工作排程器每週執行。

設定檔（不含密碼）：

```json
{
  "db": { "host": "<session pooler 主機>", "port": 5432, "user": "backup_reader.<project ref>", "caFile": "D:/backup/multi-stream/prod-ca.crt" },
  "passwordFile": "D:/backup/multi-stream/backup-reader.dpapi",
  "gpgCmd": "C:/Program Files/Git/usr/bin/gpg.exe",
  "publicKey": "D:/backup/multi-stream/backup-public.asc",
  "destinations": ["D:/backup/multi-stream/encrypted", "C:/Users/<你>/OneDrive/multi-stream-backup"],
  "minBytes": 1000000
}
```

不包含：`net` 的連線暫存、`cron.job_run_details`、Storage 檔案本體、角色密碼。Vault 密鑰是加密狀態，換專案時要重設。
私鑰或其密碼遺失，備份就無法打開。
