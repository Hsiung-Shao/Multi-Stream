// 備份核心：dump → gpg 加密 → 主/副本落地 → 輪替。dump 用假子程序、gpg 用真的（暫存鑰匙）
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertBackupFile, compareCounts, restoreContainerArgs, runBackup } from '../../scripts/backup/lib.mjs';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const GPG = 'C:/Program Files/Git/usr/bin/gpg.exe';
const GPGCONF = 'C:/Program Files/Git/usr/bin/gpgconf.exe';
const SECRET = 'hunter2-fake-pass';
const MARKER = 'PLAINTEXT-MARKER-9f3a1c';
const NOW = new Date(2026, 11, 4, 3, 5, 9); // 本地時間 → 20261204-030509
const NEW_NAME = 'multi-stream-20261204-030509.dump.gpg';

// msys gpg 的 homedir 一定要 /c/... 形式，Windows 路徑會讓 gpg-agent 起不來
const toMsys = (p: string) => p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`);

// 假 dump：argv = [mode, payload 檔, secret]
const DUMP_JS = `
const [mode, file, secret] = process.argv.slice(1);
const buf = require('fs').readFileSync(file);
const e = (l) => process.stderr.write(l + '\\n');
const counts = () => { e('COUNT\\tpublic.users\\t12'); e('COUNT\\tauth.users\\t3'); e('COUNT\\tpublic.vtubers\\t2878'); };
if (mode === 'ok') process.stdout.write(buf, () => { counts(); e('DUMP_OK'); });
else if (mode === 'midcut') process.stdout.write(buf.subarray(0, buf.length >> 1), () => { counts(); e('connection reset by peer'); process.exit(2); });
else if (mode === 'exit1') process.stdout.write(buf, () => { counts(); e('DUMP_OK'); e('pg_dump: error: query failed'); process.exit(1); });
else if (mode === 'nodumpok') process.stdout.write(buf, counts);
else if (mode === 'nocount') process.stdout.write(buf, () => e('DUMP_OK'));
else if (mode === 'secret') { e('FATAL: password authentication failed for password=' + secret + ' (retry ' + secret + ')'); process.exitCode = 1; }
`;
const dump = (mode: string, payload: string) => ({ cmd: process.execPath, args: ['-e', DUMP_JS, mode, payload, SECRET] });

let base = '';
let home = '';
let pubKey = '';
let tmpWatch = '';
let smallPayload = '';
let bigPayload = '';
let bigBytes: Buffer;
const savedTmp = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
let seq = 0;

const gpgRun = (args: string[], input?: Buffer) =>
    spawnSync(GPG, ['--homedir', toMsys(home), '--batch', '--pinentry-mode', 'loopback', '--passphrase', '', ...args], { input, maxBuffer: 64 * 1024 * 1024 });

const decrypt = (file: string) => {
    const r = gpgRun(['--decrypt', '--output', '-', file]);
    expect(r.status, String(r.stderr)).toBe(0);
    return r.stdout as Buffer;
};

beforeAll(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
    home = path.join(base, 'h');
    tmpWatch = path.join(base, 'tmp');
    fs.mkdirSync(home);
    fs.mkdirSync(tmpWatch);
    const k = gpgRun(['--quick-generate-key', 'test@example.invalid', 'default', 'default', 'never']);
    expect(k.status, String(k.stderr)).toBe(0);
    pubKey = path.join(base, 'pub.gpg');
    fs.writeFileSync(pubKey, gpgRun(['--export', 'test@example.invalid']).stdout);

    smallPayload = path.join(base, 'small.bin');
    fs.writeFileSync(smallPayload, Buffer.concat([Buffer.from(MARKER), crypto.randomBytes(4096)]));
    // 1.2MB 二進位，開頭含 0x00 / LF / CR 組合，其餘亂數
    bigBytes = Buffer.concat([Buffer.from(MARKER), Buffer.from([0, 10, 13, 13, 10, 0, 0, 255, 10, 10, 13]), crypto.randomBytes(1_200_000)]);
    bigPayload = path.join(base, 'big.bin');
    fs.writeFileSync(bigPayload, bigBytes);

    // 之後 os.tmpdir() 指向 tmpWatch，才抓得到模組偷偷落地的明文暫存
    for (const key of ['TEMP', 'TMP', 'TMPDIR'] as const) process.env[key] = tmpWatch;
});

afterAll(() => {
    for (const [key, v] of Object.entries(savedTmp)) {
        if (v === undefined) delete process.env[key];
        else process.env[key] = v;
    }
    spawnSync(GPGCONF, ['--homedir', toMsys(home), '--kill', 'all']);
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const mkDirs = () => {
    const d = fs.mkdtempSync(path.join(base, `d${++seq}-`));
    const primary = path.join(d, 'main');
    const replica = path.join(d, 'copy');
    fs.mkdirSync(primary);
    fs.mkdirSync(replica);
    return { d, primary, replica };
};

const run = (dumpSpec: ReturnType<typeof dump>, dirs: string[], extra: Record<string, unknown> = {}) =>
    runBackup({ dump: dumpSpec, gpgCmd: GPG, publicKey: pubKey, destinations: dirs, minBytes: 1000, now: NOW, secret: SECRET, ...extra });

const ls = (dir: string) => fs.readdirSync(dir).sort();

// 檔案內容任一處含明文標記
const hasPlaintext = (dir: string) =>
    fs.existsSync(dir) && fs.readdirSync(dir, { recursive: true, withFileTypes: true }).some((e) => e.isFile() && fs.readFileSync(path.join(e.parentPath, e.name)).includes(MARKER));

// 預先放 n 組舊備份（名稱與 mtime 都由舊到新）＋ 不相干的檔
const OTHERS = ['readme.txt', 'multi-stream-notes.txt', 'other-20250101-000000.dump.gpg', 'multi-stream-20261111-120000.dump.gpg.sig'];
const oldName = (i: number) => `multi-stream-202611${String(i + 10).padStart(2, '0')}-120000.dump.gpg`;
const seedOld = (dir: string, n: number) => {
    for (let i = 1; i <= n; i++) {
        const t = new Date(2026, 10, 10 + i);
        for (const f of [oldName(i), oldName(i).replace('.dump.gpg', '.counts.json')]) {
            fs.writeFileSync(path.join(dir, f), `old-${i}`);
            fs.utimesSync(path.join(dir, f), t, t);
        }
    }
    for (const f of OTHERS) fs.writeFileSync(path.join(dir, f), 'other');
};

describe('匯出失敗不留檔', () => {
    it.each([
        ['midcut', '中途斷線（exit 2、只吐一半）'],
        ['exit1', '印了 DUMP_OK 但 exit code 非 0'],
        ['nodumpok', 'exit 0 但沒有 DUMP_OK'],
        ['nocount', '有 DUMP_OK 但一筆 COUNT 都沒有'],
    ])('%s：%s → ok=false、兩個資料夾都沒有任何檔', async (mode) => {
        const { primary, replica } = mkDirs();
        const r = await run(dump(mode, smallPayload), [primary, replica]);
        expect(r.ok).toBe(false);
        expect(r.file).toBeNull();
        expect(r.errors.length).toBeGreaterThan(0);
        expect(ls(primary)).toEqual([]); // 殘留 .part / 半截 .dump.gpg 都會讓這裡不空
        expect(ls(replica)).toEqual([]);
        expect(hasPlaintext(tmpWatch)).toBe(false);
    });

    it('中途斷線的錯誤訊息要帶出 dump 印的那一行', async () => {
        const { primary, replica } = mkDirs();
        const r = await run(dump('midcut', smallPayload), [primary, replica]);
        expect(r.errors.join('\n')).toContain('connection reset by peer');
    });
});

describe('gpg 與大小把關', () => {
    it('公鑰不存在 → ok=false，硬碟（含暫存目錄）沒有明文', async () => {
        const { primary, replica } = mkDirs();
        const r = await run(dump('ok', smallPayload), [primary, replica], { publicKey: path.join(base, 'no-such.gpg') });
        expect(r.ok).toBe(false);
        expect(r.file).toBeNull();
        expect(ls(primary)).toEqual([]);
        expect(ls(replica)).toEqual([]);
        expect(hasPlaintext(primary)).toBe(false);
        expect(hasPlaintext(tmpWatch)).toBe(false);
    });

    it('加密檔小於 minBytes → ok=false 且不留檔', async () => {
        const { primary, replica } = mkDirs();
        const r = await run(dump('ok', smallPayload), [primary, replica], { minBytes: 1_000_000 });
        expect(r.ok).toBe(false);
        expect(r.file).toBeNull();
        expect(ls(primary)).toEqual([]);
        expect(ls(replica)).toEqual([]);
    });
});

describe('成功路徑', () => {
    it('1.2MB 二進位內容：私鑰解密後位元組完全一致、counts.json 正確、副本相同', async () => {
        const { primary, replica } = mkDirs();
        const r = await run(dump('ok', bigPayload), [primary, replica]);
        expect(r.errors).toEqual([]);
        expect(r.ok).toBe(true);
        expect(path.resolve(r.file as string)).toBe(path.resolve(primary, NEW_NAME));

        const counts = { 'public.users': 12, 'auth.users': 3, 'public.vtubers': 2878 };
        for (const dir of [primary, replica]) {
            expect(ls(dir)).toEqual([NEW_NAME, NEW_NAME.replace('.dump.gpg', '.counts.json')].sort());
            expect(JSON.parse(fs.readFileSync(path.join(dir, NEW_NAME.replace('.dump.gpg', '.counts.json')), 'utf8'))).toEqual(counts);
            expect(decrypt(path.join(dir, NEW_NAME)).equals(bigBytes)).toBe(true);
        }
        expect(fs.readFileSync(path.join(replica, NEW_NAME)).equals(fs.readFileSync(path.join(primary, NEW_NAME)))).toBe(true);
        expect(hasPlaintext(primary) || hasPlaintext(replica) || hasPlaintext(tmpWatch)).toBe(false);
    });

    it('副本資料夾不存在 → ok=false、errors 有說明，主檔保留且可解密、不自動建副本', async () => {
        const { d, primary } = mkDirs();
        const missing = path.join(d, 'no-such-replica');
        const r = await run(dump('ok', smallPayload), [primary, missing]);
        expect(r.ok).toBe(false);
        expect(r.errors.length).toBeGreaterThan(0);
        expect(r.file).toBeTruthy();
        expect(path.resolve(r.file as string)).toBe(path.resolve(primary, NEW_NAME));
        expect(fs.existsSync(missing)).toBe(false);
        expect(ls(primary)).toEqual([NEW_NAME, NEW_NAME.replace('.dump.gpg', '.counts.json')].sort());
        expect(decrypt(path.join(primary, NEW_NAME)).length).toBeGreaterThan(4000);
    });
});

describe('輪替', () => {
    it('已有 9 組舊檔＋其他檔：兩個資料夾都只留最新 8 組（含新檔），其他檔不動', async () => {
        const { primary, replica } = mkDirs();
        seedOld(primary, 9);
        seedOld(replica, 9);
        const r = await run(dump('ok', smallPayload), [primary, replica]); // 不給 keep → 預設 8
        expect(r.ok).toBe(true);

        const kept = [NEW_NAME];
        for (let i = 3; i <= 9; i++) kept.push(oldName(i));
        const expected = [...kept, ...kept.map((f) => f.replace('.dump.gpg', '.counts.json')), ...OTHERS].sort();
        expect(ls(primary)).toEqual(expected);
        expect(ls(replica)).toEqual(expected);
    });

    it.each([
        ['dump 失敗', (): [ReturnType<typeof dump>, Record<string, unknown>] => [dump('exit1', smallPayload), {}]],
        ['公鑰不存在', (): [ReturnType<typeof dump>, Record<string, unknown>] => [dump('ok', smallPayload), { publicKey: path.join(base, 'no-such.gpg') }]],
        ['檔案太小', (): [ReturnType<typeof dump>, Record<string, unknown>] => [dump('ok', smallPayload), { minBytes: 1_000_000 }]],
    ])('%s：8 組舊檔與其他檔全部原封不動', async (_name, mk) => {
        const { primary, replica } = mkDirs();
        seedOld(primary, 8);
        seedOld(replica, 8);
        const before = ls(primary);
        const [spec, extra] = mk();
        const r = await run(spec, [primary, replica], { ...extra, keep: 3 }); // keep 故意比現有少：失敗時絕不能因此刪檔
        expect(r.ok).toBe(false);
        expect(ls(primary)).toEqual(before);
        expect(ls(replica)).toEqual(before);
        expect(before.length).toBe(8 * 2 + OTHERS.length);
    });

    it('副本不存在時主資料夾照常輪替（寫入成功才輪替）', async () => {
        const { d, primary } = mkDirs();
        seedOld(primary, 8);
        const r = await run(dump('ok', smallPayload), [primary, path.join(d, 'nope')]);
        expect(r.ok).toBe(false);
        const dumps = ls(primary).filter((f) => f.endsWith('.dump.gpg') && f.startsWith('multi-stream-'));
        expect(dumps).toEqual([NEW_NAME, ...[2, 3, 4, 5, 6, 7, 8].map(oldName)].sort());
        expect(ls(primary)).not.toContain(oldName(1));
        expect(ls(primary)).not.toContain(oldName(1).replace('.dump.gpg', '.counts.json'));
    });
});

describe('密碼不外洩', () => {
    it('dump 把密碼印到 stderr 並失敗：errors 找不到密碼原文、有 ***', async () => {
        const { primary, replica } = mkDirs();
        const r = await run(dump('secret', smallPayload), [primary, replica]);
        expect(r.ok).toBe(false);
        const text = r.errors.join('\n');
        expect(text).not.toContain(SECRET);
        expect(text).toContain('***');
        expect(text).toContain('password authentication failed'); // 其餘訊息仍保留，才有除錯價值
    });
});

describe('assertBackupFile / restoreContainerArgs', () => {
    const good = () => {
        const dir = path.join(base, `ok${++seq}`);
        fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
        const file = path.join(dir, 'multi-stream-20261204-030509.dump.gpg');
        fs.writeFileSync(file, 'x');
        return { dir, file };
    };

    it.each([
        'https://example.com/multi-stream-20261204-030509.dump.gpg',
        's3://bucket/multi-stream-20261204-030509.dump.gpg',
        'ftp://host/multi-stream-20261204-030509.dump.gpg',
    ])('拒絕遠端位址 %s', (url) => {
        expect(() => assertBackupFile(url)).toThrow();
    });

    it('拒絕不存在的檔與檔名不符的檔', () => {
        const { dir, file } = good();
        expect(() => assertBackupFile(path.join(dir, 'multi-stream-19990101-000000.dump.gpg'))).toThrow();
        for (const name of ['backup.dump.gpg', 'multi-stream-1.sql', 'multi-stream-1.dump.gpg.txt', 'multi-stream-1.counts.json']) {
            fs.writeFileSync(path.join(dir, name), 'x');
            expect(() => assertBackupFile(path.join(dir, name)), name).toThrow();
        }
        expect(() => assertBackupFile(file)).not.toThrow();
    });

    it('合格檔回傳正規化後的絕對路徑', () => {
        const { dir, file } = good();
        const got = assertBackupFile(path.join(dir, 'sub', '..', 'multi-stream-20261204-030509.dump.gpg'));
        expect(path.isAbsolute(got)).toBe(true);
        expect(path.resolve(got)).toBe(path.resolve(file));
        expect(got).not.toContain('..');
    });

    it('還原容器無網路、不對外開埠', () => {
        const args: string[] = restoreContainerArgs('postgres:17', 'restore-test');
        expect(Array.isArray(args)).toBe(true);
        const i = args.indexOf('--network');
        expect(i).toBeGreaterThanOrEqual(0);
        expect(args[i + 1]).toBe('none');
        expect(args.filter((a) => a === '--network' || a.startsWith('--network='))).toHaveLength(1);
        expect(args.some((a) => a === '--publish' || a.startsWith('--publish=') || /^-p/.test(a))).toBe(false);
        expect(args).toContain('postgres:17');
    });
});

describe('compareCounts', () => {
    it('少一筆、多一筆、缺表都指出是哪張表；相同與多出來的表不列', () => {
        const expected = { 'public.users': 100, 'public.streams': 50, 'auth.users': 3, 'public.same': 7 };
        const actual = { 'public.users': 101, 'public.streams': 49, 'public.same': 7, 'extra.table': 9 };
        const diff = compareCounts(expected, actual);
        expect(diff).toHaveLength(3);
        expect(diff).toEqual(
            expect.arrayContaining([
                { table: 'public.streams', expected: 50, actual: 49 },
                { table: 'public.users', expected: 100, actual: 101 },
                { table: 'auth.users', expected: 3, actual: null },
            ]),
        );
    });

    it('0 筆是有效值：實際 0 不當成缺表，兩邊都 0 不算不符', () => {
        const diff = compareCounts({ 'public.emptied': 5, 'public.zero': 0 }, { 'public.emptied': 0, 'public.zero': 0 });
        expect(diff).toEqual([{ table: 'public.emptied', expected: 5, actual: 0 }]);
    });

    it('全部相符回傳空陣列', () => {
        expect(compareCounts({ 'a.b': 1 }, { 'a.b': 1, 'c.d': 2 })).toEqual([]);
    });
});
