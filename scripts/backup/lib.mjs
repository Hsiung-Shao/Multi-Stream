import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import fs from 'node:fs';
import path from 'node:path';

export const IMAGE = 'public.ecr.aws/supabase/postgres:17.12.0.006';
export const CONTAINER = `ms-restore-${process.pid}`;
const NAME_RE = /^multi-stream-\d{8}-\d{6}\.dump\.gpg$/;

// 每張表的筆數（net 是連線暫存、cron.job_run_details 是執行紀錄，不備份）
export const COUNT_SQL = `select 'COUNT', n.nspname || '.' || c.relname,
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from only %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and n.nspname <> 'net'
  and not (n.nspname = 'cron' and c.relname = 'job_run_details')
order by 2;`;

// 筆數與匯出共用同一個快照，資料邊寫邊備份也對得起來
const DUMP_SCRIPT = `psql -XqAt -F $'\\t' -v ON_ERROR_STOP=1 <<'SQL'
set statement_timeout = 0;
set idle_in_transaction_session_timeout = 0;
begin isolation level repeatable read read only;
select pg_export_snapshot() as snap \\gset
\\setenv SNAP :snap
\\o /dev/stderr
${COUNT_SQL}
\\! pg_dump --snapshot="$SNAP" -Fc --lock-wait-timeout=60s --exclude-table-data='net.*' --exclude-table-data=cron.job_run_details && echo DUMP_OK >&2
rollback;
SQL`;

const LOCAL_HOSTS = ['host.docker.internal', 'localhost', '127.0.0.1'];

// 日誌設 none：預設會把未加密的 stdout 存進 Docker 磁碟。timeout 在容器內，docker 指令被關掉也會停。
export function dumpCommand({ host, port, user, caFile }, password) {
  if (!caFile && !LOCAL_HOSTS.includes(host)) throw new Error('遠端資料庫必須設定 caFile（驗證伺服器憑證）');
  const tls = caFile
    ? ['-v', `${path.resolve(caFile)}:/ca.crt:ro`, '-e', 'PGSSLROOTCERT=/ca.crt', '-e', 'PGSSLMODE=verify-full']
    : ['--add-host', 'host.docker.internal:host-gateway'];
  return {
    cmd: 'docker',
    args: ['run', '--rm', '-i', '--init', '--log-driver', 'none', '--entrypoint', 'timeout', '-e', 'PGPASSWORD', '-e', `PGHOST=${host}`, '-e', `PGPORT=${port}`,
      '-e', `PGUSER=${user}`, '-e', 'PGDATABASE=postgres', '-e', 'PGCONNECT_TIMEOUT=30', ...tls, IMAGE, '-k', '10', '1200', 'bash', '-c', DUMP_SCRIPT],
    env: { ...process.env, PGPASSWORD: password },
  };
}

// msys 版 gpg 吃 D:/ 形式，反斜線會被當跳脫
export const slash = (p) => p.replace(/\\/g, '/');

function done(child) {
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  return new Promise((resolve) => {
    child.on('error', (e) => resolve({ code: -1, stderr: `${stderr}\n${e.message}` }));
    child.on('close', (code) => resolve({ code, stderr }));
  });
}

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const countsName = (f) => f.replace(/\.dump\.gpg$/, '.counts.json');

function rotate(dir, keep) {
  const old = fs.readdirSync(dir).filter((f) => NAME_RE.test(f)).sort().reverse().slice(keep);
  for (const f of old) {
    fs.rmSync(path.join(dir, f));
    fs.rmSync(path.join(dir, countsName(f)), { force: true });
  }
}

export async function runBackup({ dump, gpgCmd, publicKey, destinations: [main, copy], minBytes, keep = 8, now, secret }) {
  const errors = [];
  const fail = (msg) => errors.push(secret ? String(msg).split(secret).join('***') : String(msg));
  const name = `multi-stream-${stamp(now)}.dump.gpg`;
  const file = path.join(main, name);
  const part = `${file}.part`;
  const countsFile = path.join(main, countsName(name));

  try {
    const src = spawn(dump.cmd, dump.args, { env: dump.env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 1_260_000 });
    const gpg = spawn(gpgCmd, ['--batch', '--yes', '--no-options', '--trust-model', 'always', '--compress-algo', 'none',
      '--recipient-file', slash(publicKey), '--output', slash(part), '--encrypt'], { stdio: ['pipe', 'ignore', 'pipe'] });
    const [srcDone, gpgDone] = [done(src), done(gpg)];
    const piped = await pipeline(src.stdout, gpg.stdin).then(() => null, (e) => { src.kill(); return e; });
    const [s, g] = await Promise.all([srcDone, gpgDone]);

    const counts = {};
    let dumpOk = false;
    const rest = [];
    for (const line of s.stderr.split(/\r?\n/)) {
      const m = /^COUNT\t([^\t]+)\t(\d+)$/.exec(line);
      if (m) counts[m[1]] = Number(m[2]);
      else if (line === 'DUMP_OK') dumpOk = true;
      else if (line.trim()) rest.push(line.trim());
    }
    const detail = rest.slice(-5).join(' | ');
    if (s.code !== 0 || !dumpOk) fail(`匯出失敗（代碼 ${s.code}）：${detail}`);
    if (!Object.keys(counts).length) fail('沒有拿到任何資料表筆數');
    if (g.code !== 0) fail(`加密失敗（代碼 ${g.code}）：${g.stderr.trim()}`);
    if (piped && !errors.length) fail(`傳輸中斷：${piped.message}`);
    if (!errors.length && fs.statSync(part).size < minBytes) fail(`備份檔太小（${fs.statSync(part).size} bytes）`);

    if (!errors.length) {
      fs.writeFileSync(countsFile, JSON.stringify(counts, null, 1));
      fs.renameSync(part, file);
    }
  } catch (e) {
    fail(e.message);
  }
  if (errors.length) {
    for (const f of [part, countsFile, file]) fs.rmSync(f, { force: true });
    return { ok: false, errors, file: null };
  }

  try {
    rotate(main, keep);
  } catch (e) {
    fail(`清理舊備份失敗：${e.message}`);
  }
  try {
    const target = path.join(copy, name);
    fs.copyFileSync(file, `${target}.part`);
    fs.copyFileSync(countsFile, path.join(copy, countsName(name)));
    fs.renameSync(`${target}.part`, target);
    rotate(copy, keep);
  } catch (e) {
    fail(`副本失敗：${e.message}`);
  }
  return { ok: !errors.length, errors, file };
}

export function compareCounts(expected, actual) {
  return Object.entries(expected)
    .filter(([t, n]) => actual[t] !== n)
    .map(([table, n]) => ({ table, expected: n, actual: actual[table] ?? null }));
}

export function assertBackupFile(arg) {
  if (!arg || arg.includes('://')) throw new Error('只接受本機備份檔，不接受網址');
  const file = path.resolve(arg);
  if (!NAME_RE.test(path.basename(file)) || !fs.existsSync(file)) throw new Error(`不是有效的備份檔：${path.basename(file)}`);
  return file;
}

// 無網路：還原出來的排程工作（pg_cron／pg_net）不可能打到正式站
export function restoreContainerArgs(image, name) {
  return ['run', '-d', '--rm', '--network', 'none', '--name', name, '-e', 'POSTGRES_PASSWORD=x', image,
    'postgres', '-c', 'config_file=/etc/postgresql/postgresql.conf', '-c', 'cron.database_name=restore_check'];
}

export async function restoreCheck({ file, keyFile, gpgCmd, homedir, image = IMAGE, passArgs = [] }) {
  const expected = JSON.parse(fs.readFileSync(countsName(file), 'utf8'));
  if (!Object.keys(expected).length) throw new Error('筆數檔是空的');
  const name = CONTAINER;
  const docker = async (args, input) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const end = done(child);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
    return { ...(await end), out };
  };
  const sql = (db, query) => docker(['exec', '-i', '-e', 'PGPASSWORD=x', name, 'psql', '-h', '127.0.0.1', '-U', 'supabase_admin',
    '-d', db, '-XqAt', '-F', '\t', '-v', 'ON_ERROR_STOP=1'], query);
  const must = (r, what) => { if (r.code !== 0) throw new Error(`${what}：${r.stderr.trim().slice(-600)}`); };

  const imp = spawn(gpgCmd, ['--homedir', homedir, '--batch', '--import', slash(path.resolve(keyFile))], { stdio: ['ignore', 'ignore', 'pipe'] });
  must(await done(imp), '匯入私鑰失敗');
  try {
    must(await docker(restoreContainerArgs(image, name)), '測試資料庫啟動失敗');
    for (let i = 0; ; i++) {
      const log = await docker(['logs', name]);
      if (/init process complete/.test(log.out + log.stderr) && (await sql('postgres', 'select 1')).code === 0) break;
      if (i >= 60) throw new Error('測試資料庫 2 分鐘內沒有就緒');
      await new Promise((r) => setTimeout(r, 2000));
    }
    // 正式庫有、映像檔沒有的角色
    must(await sql('postgres', `do $$ declare r text; begin
      foreach r in array array['supabase_realtime_admin','supabase_functions_admin','supabase_privileged_role','backup_reader'] loop
        if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if;
      end loop; end $$;`), '建立角色失敗');
    must(await sql('postgres', 'create database restore_check template template0;'), '建立資料庫失敗');

    const gpg = spawn(gpgCmd, ['--homedir', homedir, '--no-options', '--pinentry-mode', 'loopback', ...passArgs, '--decrypt', slash(file)],
      { stdio: ['inherit', 'pipe', 'pipe'] });
    gpg.stderr.pipe(process.stderr, { end: false });
    const restore = spawn('docker', ['exec', '-i', '-e', 'PGPASSWORD=x', name, 'pg_restore', '-h', '127.0.0.1', '-U', 'supabase_admin',
      '-d', 'restore_check', '--exit-on-error'], { stdio: ['pipe', 'ignore', 'pipe'] });
    const [gDone, rDone] = [done(gpg), done(restore)];
    await pipeline(gpg.stdout, restore.stdin).catch(() => {});
    const r = await rDone;
    gpg.stdout.destroy();
    const g = await gDone;
    // 還原提早失敗時 gpg 也會報錯，先看是不是還原的問題
    if (r.code !== 0 && g.code !== 0) throw new Error(`解密或還原失敗：${g.stderr.trim().slice(-600)}
還原訊息：${r.stderr.trim().slice(-600)}`);
    must(g, '解密失敗');
    must(r, '還原失敗');

    const counted = await sql('restore_check', COUNT_SQL);
    must(counted, '計算筆數失敗');
    const actual = Object.fromEntries(counted.out.trim().split(/\r?\n/).map((l) => l.split('\t')).map(([, t, n]) => [t, Number(n)]));
    return { tables: Object.keys(expected).length, rows: Object.values(expected).reduce((a, b) => a + b, 0), diff: compareCounts(expected, actual) };
  } finally {
    await docker(['rm', '-f', name]);
  }
}

