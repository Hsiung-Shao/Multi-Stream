// 用法：node backup.mjs <config.json>（設定範例見 README.md）
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dumpCommand, runBackup } from './lib.mjs';

let logDir = process.cwd();
let result;
let password;
try {
  const config = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  logDir = config.destinations[0];
  // 密碼檔用 Windows DPAPI 加密，只有同一個 Windows 帳號解得開
  password = execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "$ErrorActionPreference='Stop'; " +
    '[Console]::Out.Write([Net.NetworkCredential]::new("", ((Get-Content -Raw -LiteralPath $env:BK_PW).Trim() | ConvertTo-SecureString)).Password)'],
  { env: { ...process.env, BK_PW: config.passwordFile }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (!password) throw new Error('密碼檔解不開（要用同一個 Windows 帳號）');
  result = await runBackup({ ...config, dump: dumpCommand(config.db, password), now: new Date(), secret: password });
} catch (e) {
  result = { ok: false, errors: [password ? e.message.split(password).join('***') : e.message], file: null };
}

const line = `${new Date().toISOString()} ${result.ok ? 'OK' : 'FAIL'} ${result.file ? path.basename(result.file) : ''} ${result.errors.join(' / ')}`;
console.log(line);
try { fs.appendFileSync(path.join(logDir, 'backup.log'), `${line}\n`); } catch (e) { console.error(`寫入紀錄失敗：${e.message}`); }
if (!result.ok) {
  try { execFileSync('msg.exe', ['*', '/TIME:86400', `multi-stream backup FAILED. See ${path.join(logDir, 'backup.log')}`]); } catch { /* 通知失敗不影響結束代碼 */ }
  process.exitCode = 1;
}
