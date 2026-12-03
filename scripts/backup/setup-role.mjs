// 用法：node setup-role.mjs <密碼檔> <輸出 SQL 檔>
// 產生隨機密碼：本機只存 DPAPI 加密檔，SQL 只含 SCRAM 雜湊，明文不顯示也不落地。
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const [pwFile, sqlFile] = process.argv.slice(2);
if (!sqlFile) throw new Error('需要兩個參數：密碼檔、輸出 SQL 檔');
if (fs.existsSync(pwFile)) throw new Error(`${pwFile} 已存在，不覆蓋`);

const password = randomBytes(32).toString('hex');
const salt = randomBytes(16);
const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
const hmac = (text) => createHmac('sha256', salted).update(text).digest();
const stored = createHash('sha256').update(hmac('Client Key')).digest('base64');
const verifier = `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${hmac('Server Key').toString('base64')}`;

execFileSync('powershell.exe', ['-NoProfile', '-Command',
  "$ErrorActionPreference='Stop'; ConvertTo-SecureString $env:BK_SECRET -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $env:BK_PW -Encoding ascii"],
{ env: { ...process.env, BK_SECRET: password, BK_PW: pwFile } });

fs.writeFileSync(sqlFile, `create role backup_reader with login bypassrls connection limit 5 password '${verifier}';
grant pg_read_all_data to backup_reader;
alter role backup_reader set default_transaction_read_only = on;
alter role backup_reader set statement_timeout = 0;
`);
console.log(`已產生 ${sqlFile}`);
