// 量測用靜態伺服器：只能讀 ROOT 內的檔案、只聽本機、只認本機 Host
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-static-'));
const root = path.join(dir, 'build');
let child: ChildProcess;
let port = 0;

const freePort = () =>
    new Promise<number>((resolve) => {
        const s = net.createServer().listen(0, '127.0.0.1', () => {
            const p = (s.address() as net.AddressInfo).port;
            s.close(() => resolve(p));
        });
    });

// 用 http.request 原樣送路徑（fetch 會先把 .. 正規化掉）
const get = (p: string, host = `localhost:${port}`) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
        http.get({ host: '127.0.0.1', port, path: p, headers: { host } }, (res) => {
            let body = '';
            res.on('data', (c) => (body += c));
            res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        }).on('error', reject);
    });

beforeAll(async () => {
    fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(root, '_prerender', 'en'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'build-secret'));
    fs.writeFileSync(path.join(root, 'index.html'), 'INDEX');
    fs.writeFileSync(path.join(root, '_prerender', 'en', 'faq.html'), 'FAQ');
    fs.writeFileSync(path.join(root, 'assets', 'a.js'), 'JS');
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'SECRET');
    fs.writeFileSync(path.join(dir, 'secret.html'), 'SECRET');
    fs.writeFileSync(path.join(dir, 'build-secret', 's.txt'), 'SECRET');
    port = await freePort();
    child = spawn(process.execPath, [path.resolve('scripts/perf-static-server.cjs'), root, String(port)]);
    await new Promise<void>((resolve) => child.stdout?.once('data', () => resolve()));
});
afterAll(() => {
    child?.kill();
    fs.rmSync(dir, { recursive: true, force: true });
});

describe('perf-static-server', () => {
    it.each(['/..%2fsecret.txt', '/..%5csecret.txt', '/..%2fbuild-secret%2fs.txt', '/assets%2f..%2f..%2fsecret.txt', '/..%2f..%2f..%2fsecret'])(
        '讀 ROOT 外的 %s 回 403',
        async (p) => {
            const r = await get(p);
            expect(r.body).not.toContain('SECRET');
            expect(r.status).toBe(403);
        },
    );

    it('壞掉的百分號編碼回 400 且伺服器不當掉', async () => {
        expect((await get('/%')).status).toBe(400);
        expect((await get('/')).status).toBe(200);
    });

    it('Host 不是本機就回 403', async () => {
        expect((await get('/', `evil.example:${port}`)).status).toBe(403);
    });

    it('從區網 IP 連不進來', async () => {
        const lan = Object.values(os.networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address;
        if (!lan) throw new Error('這台機器沒有區網 IP，無法驗證');
        const ok = await new Promise<boolean>((resolve) => {
            const s = net.connect({ host: lan, port, timeout: 2000 }, () => (s.destroy(), resolve(true)));
            s.on('error', () => resolve(false));
            s.on('timeout', () => (s.destroy(), resolve(false)));
        });
        expect(ok).toBe(false);
    });

    it('正常檔案、預渲染頁、SPA fallback 照常', async () => {
        expect((await get('/assets/a.js')).body).toBe('JS');
        expect((await get('/faq')).body).toBe('FAQ');
        expect((await get('/canvas')).body).toBe('INDEX');
        expect((await get('/', `127.0.0.1:${port}`)).body).toBe('INDEX');
    });
});
