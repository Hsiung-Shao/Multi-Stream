// 用法：node restore-check.mjs <備份檔.dump.gpg> <私鑰檔.asc>
// 只還原到沒有網路的一次性容器，核對筆數後刪除；沒有「還原到遠端」的選項。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertBackupFile, CONTAINER, restoreCheck } from './lib.mjs';

const GPG_DIR = 'C:\\Program Files\\Git\\usr\\bin';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
// msys 的 gpg-agent socket 需要 /c/ 形式的路徑
const homedir = home.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
function cleanup() {
  try { execFileSync(path.join(GPG_DIR, 'gpgconf.exe'), ['--homedir', homedir, '--kill', 'all'], { stdio: 'ignore' }); } catch { /* agent 可能沒啟動 */ }
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
// 按 Ctrl-C 也要刪掉暫存私鑰與裝著資料的容器
process.on('SIGINT', () => {
  try { execFileSync('docker', ['rm', '-f', CONTAINER], { stdio: 'ignore' }); } catch { /* 容器可能還沒建立 */ }
  cleanup();
  process.exit(130);
});
try {
  const file = assertBackupFile(process.argv[2]);
  const r = await restoreCheck({ file, keyFile: process.argv[3], gpgCmd: path.join(GPG_DIR, 'gpg.exe'), homedir });
  for (const d of r.diff) console.error(`筆數不符 ${d.table}：應有 ${d.expected}，還原後 ${d.actual}`);
  console.log(r.diff.length ? 'FAIL' : `PASS：${r.tables} 張表、${r.rows} 筆全部相符`);
  if (r.diff.length) process.exitCode = 1;
} catch (e) {
  console.error(`FAIL：${e.message}`);
  process.exitCode = 1;
} finally {
  cleanup();
}
