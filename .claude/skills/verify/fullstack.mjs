#!/usr/bin/env node
// 完整後端層：建置產物 ＋ Pages Functions（wrangler）＋「本機」Supabase。只在 Scenario 需要真的 /api 或資料庫時用。
//
//   node .claude/skills/verify/fullstack.mjs up   --dir=<隔離目錄> [--port=8788]   # 需要先 npm run build、本機 Supabase 已啟動
//   node .claude/skills/verify/fullstack.mjs doctor --dir=<隔離目錄>
//   node .claude/skills/verify/fullstack.mjs down --dir=<隔離目錄>
//
// 防呆（改這支前必讀）：
//   - 一律在隔離目錄跑 wrangler。wrangler 會自動讀當前目錄的 .dev.vars，而專案根目錄那份指向正式站。
//   - .dev.vars 由這支腳本產生，值取自 `supabase status -o env`；API_URL 不是 127.0.0.1／localhost 就中止。
//   - 啟動後再打一次 /api/supabase-config，回傳的 url 不是本機就立刻關掉。
//   - 隔離目錄不可以在 repo 裡（避免 .dev.vars 被 commit）。

import { execSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const argv = process.argv.slice(2);
const command = argv[0];
const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/s.exec(a);
    return [m[1], m[2] ?? true];
}));

const isLocal = (u) => { try { return ['127.0.0.1', 'localhost'].includes(new URL(u).hostname); } catch { return false; } };
const fail = (msg) => { console.error(`FAIL ${msg}`); process.exit(1); };

function isolatedDir() {
    if (!flags.dir || flags.dir === true) fail('要給 --dir=<隔離目錄>（repo 以外，例如 session 的 scratchpad）');
    const dir = path.resolve(String(flags.dir));
    const rel = path.relative(ROOT, dir);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) fail(`隔離目錄不可以在 repo 裡：${dir}`);
    return dir;
}

function supabaseEnv() {
    let out;
    try {
        out = execSync('npx supabase status -o env', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
        fail('讀不到本機 Supabase 狀態：先開 Docker Desktop，在專案根目錄跑 npx supabase start');
    }
    const env = Object.fromEntries([...out.matchAll(/^([A-Z0-9_]+)="?([^"\r\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
    if (!isLocal(env.API_URL)) fail(`supabase status 的 API_URL 不是本機：${env.API_URL}`);
    if (!env.ANON_KEY || !env.SERVICE_ROLE_KEY) fail('supabase status 沒有回 ANON_KEY／SERVICE_ROLE_KEY');
    return env;
}

async function readConfig(port) {
    const res = await fetch(`http://localhost:${port}/api/supabase-config`);
    return res.json();
}

async function up() {
    const dir = isolatedDir();
    const port = Number(flags.port ?? 8788);
    if (!existsSync(path.join(ROOT, 'build', 'index.html'))) fail('沒有 build/：先 npm run build');
    const env = supabaseEnv();
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    cpSync(path.join(ROOT, 'build'), path.join(dir, 'build'), { recursive: true });
    cpSync(path.join(ROOT, 'functions'), path.join(dir, 'functions'), { recursive: true });
    writeFileSync(path.join(dir, '.dev.vars'), [
        `SUPABASE_URL=${env.API_URL}`,
        `SUPABASE_ANON_KEY=${env.ANON_KEY}`,
        `SUPABASE_SERVICE_ROLE_KEY=${env.SERVICE_ROLE_KEY}`,
        `IP_HASH_SALT=${randomBytes(16).toString('hex')}`,
        `CRON_SHARED_SECRET=${randomBytes(16).toString('hex')}`,
        // Cloudflare 公開的 Turnstile 測試金鑰（一律通過）
        'TURNSTILE_SITE_KEY=1x00000000000000000000AA',
        'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA',
        '',
    ].join('\n'));
    const logFile = path.join(dir, 'wrangler.log');
    const log = openSync(logFile, 'w');
    const child = spawn(`npx --yes wrangler@4 pages dev build --port ${port} --kv RATE_LIMIT_KV --ip 127.0.0.1`, {
        cwd: dir, shell: true, detached: true, stdio: ['ignore', log, log], env: { ...process.env, FORCE_COLOR: '0', WRANGLER_SEND_METRICS: 'false' },
    });
    child.unref();
    writeFileSync(path.join(dir, 'wrangler.pid'), String(child.pid));
    const deadline = Date.now() + 120_000;
    let cfg = null;
    while (Date.now() < deadline) {
        try { cfg = await readConfig(port); break; } catch { await sleep(1000); }
    }
    if (!cfg) { await down(); fail(`wrangler 120 秒內沒起來，看 ${logFile}`); }
    if (!isLocal(cfg.url)) { await down(); fail(`/api/supabase-config 回的不是本機 Supabase（${cfg.url}），已關閉`); }
    console.log(`READY http://localhost:${port}（Supabase ${cfg.url}，pid ${child.pid}，log ${logFile}）`);
}

async function doctor() {
    const dir = isolatedDir();
    const port = Number(flags.port ?? 8788);
    if (!existsSync(path.join(dir, 'wrangler.pid'))) fail(`這個目錄沒有由 fullstack.mjs up 啟動的 instance：${dir}`);
    let cfg;
    try { cfg = await readConfig(port); } catch { fail(`http://localhost:${port} 沒有回應`); }
    if (!isLocal(cfg.url)) fail(`後端指向的不是本機 Supabase：${cfg.url} —— 不要驅動這個 instance`);
    const builtAt = readFileSync(path.join(dir, 'build', 'index.html'), 'utf8').match(/"softwareVersion":\s*"([^"]+)"/)?.[1] ?? 'unknown';
    console.log(`DOCTOR OK http://localhost:${port} → Supabase ${cfg.url}（build 版本 ${builtAt}）`);
}

async function down() {
    const dir = isolatedDir();
    const pidFile = path.join(dir, 'wrangler.pid');
    if (!existsSync(pidFile)) { console.log('沒有要關的 instance'); return; }
    const pid = readFileSync(pidFile, 'utf8').trim();
    try {
        if (process.platform === 'win32') execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
        else process.kill(-Number(pid), 'SIGTERM');
    } catch { /* 已經不在 */ }
    rmSync(pidFile, { force: true });
    rmSync(path.join(dir, '.dev.vars'), { force: true });
    console.log(`已關閉 pid ${pid}，並刪除隔離目錄的 .dev.vars`);
}

const commands = { up, doctor, down };
if (!commands[command]) {
    console.error('用法：fullstack.mjs <up|doctor|down> --dir=<隔離目錄> [--port=8788]');
    process.exit(2);
}
await commands[command]();
