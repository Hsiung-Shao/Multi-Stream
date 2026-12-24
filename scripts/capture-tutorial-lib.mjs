// 教學截圖擷取（scripts/capture-tutorial.mjs）的底層：零新依賴。
// - 啟動本機 vite dev server（自選空 port，用完關掉）
// - 啟動本機已有的 Chromium（headless、暫時 user-data-dir），以 Node 內建 WebSocket 走 CDP
// - CDP Fetch 攔截「每一個」請求：本機 dev server 照常；/api/*、假 Supabase、Twitch 播放器／聊天室回假資料；
//   其餘一律擋掉（不連第三方、不對任何正式後端送出請求，寫入更不可能送出）
//
// 安全約束（改這支前必讀）：
//   1. 腳本本身不讀 .env*／.dev.vars（vite 仍會照常載入 .env* 的 VITE_*，但請求出不去）；假 Supabase 網址用 .invalid 網域
//      CDP Fetch 攔不到 WebSocket（合併 Twitch 聊天室會連 irc-ws）：Chromium 另以 --host-resolver-rules 讓非本機網域一律解析失敗
//   2. 非本機請求只有「攔截後就地回應」或「擋掉」兩種結果，從不 continueRequest
//   3. 畫面上的帳號、頻道、聊天全是假資料（FAKE_* 常數）

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export { sleep };

// ---------------------------------------------------------------------------
// 共用小工具
// ---------------------------------------------------------------------------

/** 找一個空的 TCP port（listen 0 再關掉） */
export function freePort() {
    return new Promise((resolve, reject) => {
        const srv = createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
    });
}

/** 本機 Chromium：優先 ms-playwright 已下載的版本，其次系統 Chrome；都沒有就丟錯（不下載任何東西） */
export function findChromium() {
    const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
    const candidates = [
        process.env.TUTORIAL_CHROME,
        path.join(local, 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe'),
        path.join(local, 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe'),
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ].filter(Boolean);
    const hit = candidates.find((p) => existsSync(p));
    if (!hit) throw new Error('找不到本機 Chromium／Chrome；可用環境變數 TUTORIAL_CHROME 指定 chrome.exe 路徑');
    return hit;
}

// ---------------------------------------------------------------------------
// vite dev server
// ---------------------------------------------------------------------------

export async function startVite(root, port) {
    const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
    if (!existsSync(viteBin)) throw new Error('node_modules 裡沒有 vite，先 npm ci');
    // BROWSER=none：vite.config 的 server.open=true 會開使用者的瀏覽器，這裡關掉
    // 設定檔關掉 HMR：拍攝途中別人改到原始碼也不會整頁重載（見 capture-tutorial-vite.mjs）
    const config = path.join(root, 'scripts', 'capture-tutorial-vite.mjs');
    const child = spawn(process.execPath, [viteBin, '--config', config, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
        cwd: root,
        env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    const base = `http://127.0.0.1:${port}`;
    // 上限不是等待時間：lock 檔更新後第一次要重新最佳化依賴，機器忙時可超過一分鐘（2026-12-11 量到 126 秒）
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`vite 提早結束：\n${log}`);
        try {
            const res = await fetch(base + '/', { signal: AbortSignal.timeout(2000) });
            if (res.ok) return { child, base, log: () => log };
        } catch { /* 還沒起來 */ }
        await sleep(400);
    }
    child.kill();
    throw new Error(`vite 180 秒內沒起來：\n${log}`);
}

export function stopProcess(child) {
    if (!child || child.exitCode !== null) return;
    if (process.platform === 'win32') {
        // vite 會再開子程序（esbuild）：整棵樹一起關
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
        child.kill('SIGTERM');
    }
}

// ---------------------------------------------------------------------------
// Chromium + CDP
// ---------------------------------------------------------------------------

export async function launchChromium(scratchDir) {
    const exe = findChromium();
    const userDataDir = mkdtempSync(path.join(scratchDir ?? os.tmpdir(), 'chrome-profile-'));
    const args = [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost',
        '--disable-component-update',
        '--disable-sync',
        '--disable-default-apps',
        '--disable-domain-reliability',
        '--metrics-recording-only',
        '--hide-scrollbars',
        '--mute-audio',
        '--force-color-profile=srgb',
        // 所有 iframe 留在同一個 renderer：頁面層級的 Fetch 攔截才看得到 iframe 的請求
        '--disable-site-isolation-trials',
        '--disable-features=IsolateOrigins,site-per-process,Translate,MediaRouter,OptimizationHints',
        'about:blank',
    ];
    const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    const portFile = path.join(userDataDir, 'DevToolsActivePort');
    const deadline = Date.now() + 30_000;
    while (!existsSync(portFile)) {
        if (child.exitCode !== null) throw new Error(`Chromium 提早結束：${err}`);
        if (Date.now() > deadline) throw new Error('Chromium 30 秒內沒開好 DevTools port');
        await sleep(100);
    }
    let lines = [];
    while (lines.length < 2) {
        lines = readFileSync(portFile, 'utf8').split(/\r?\n/).filter(Boolean);
        if (lines.length < 2) await sleep(50);
    }
    const wsUrl = `ws://127.0.0.1:${lines[0]}${lines[1]}`;
    const cdp = await CDP.connect(wsUrl);
    return {
        cdp,
        async close() {
            try { await cdp.send('Browser.close'); } catch { /* 已關 */ }
            cdp.close();
            await sleep(500);
            stopProcess(child);
            await sleep(300);
            try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* Windows 檔案鎖：留給系統清 */ }
        },
    };
}

export class CDP {
    static connect(url) {
        return new Promise((resolve, reject) => {
            const ws = new WebSocket(url);
            ws.addEventListener('open', () => resolve(new CDP(ws)));
            ws.addEventListener('error', (e) => reject(new Error(`CDP 連線失敗：${e.message ?? e.type}`)));
        });
    }

    constructor(ws) {
        this.ws = ws;
        this.nextId = 1;
        this.pending = new Map();
        this.listeners = new Map();
        ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
            if (msg.id !== undefined) {
                const p = this.pending.get(msg.id);
                if (!p) return;
                this.pending.delete(msg.id);
                if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
                else p.resolve(msg.result);
                return;
            }
            const key = `${msg.sessionId ?? ''}|${msg.method}`;
            (this.listeners.get(key) ?? []).forEach((fn) => fn(msg.params));
        });
    }

    send(method, params = {}, sessionId) {
        const id = this.nextId++;
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject, method });
            this.ws.send(JSON.stringify(payload));
        });
    }

    on(method, fn, sessionId) {
        const key = `${sessionId ?? ''}|${method}`;
        if (!this.listeners.has(key)) this.listeners.set(key, []);
        this.listeners.get(key).push(fn);
    }

    off(sessionId) {
        for (const key of [...this.listeners.keys()]) if (key.startsWith(`${sessionId}|`)) this.listeners.delete(key);
    }

    close() {
        try { this.ws.close(); } catch { /* 已關 */ }
    }
}

// ---------------------------------------------------------------------------
// 分頁：攔截、等待、操作、截圖
// ---------------------------------------------------------------------------

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

/**
 * 開一個新分頁並掛上攔截。
 * route(req) 回傳：
 *   { continue: true }（只允許本機 dev server）
 *   { status, headers?, body }（就地回應，不連外）
 *   null（擋掉）
 */
export async function openPage(cdp, { width, height, dpr = 1, route, initScript, log, browserContextId: sharedContextId, newWindow = false }) {
    // 每個分頁一個獨立的 browser context（類似無痕）：localStorage／IndexedDB 不會從上一張圖帶過來。
    // 給 browserContextId 就沿用既有的（同一個瀏覽器的第二個分頁：共用 localStorage、BroadcastChannel、Web Locks），關閉時不連 context 一起丟掉
    const ownsContext = !sharedContextId;
    const browserContextId = sharedContextId ?? (await cdp.send('Target.createBrowserContext', { disposeOnDetach: true })).browserContextId;
    // newWindow：開成另一個視窗而不是同一個視窗的分頁，兩邊同時是 visible（兩個視窗並排）
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId, ...(newWindow && { newWindow: true }) });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => cdp.send(m, p, sessionId);
    const blocked = [];
    cdp.on('Fetch.requestPaused', async (ev) => {
        const { requestId, request } = ev;
        let decision;
        try {
            decision = await route(request, ev);
        } catch (e) {
            decision = null;
            log?.(`route 例外 ${request.url}: ${e.message}`);
        }
        try {
            if (decision?.continue) {
                await s('Fetch.continueRequest', { requestId });
            } else if (decision && typeof decision.status === 'number') {
                const headers = Object.entries(decision.headers ?? {}).map(([name, value]) => ({ name, value: String(value) }));
                const body = decision.body === undefined ? '' : (Buffer.isBuffer(decision.body) ? decision.body.toString('base64') : b64(decision.body));
                await s('Fetch.fulfillRequest', { requestId, responseCode: decision.status, responseHeaders: headers, body });
            } else {
                blocked.push(`${request.method} ${request.url.slice(0, 160)}`);
                await s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
            }
        } catch (e) {
            log?.(`攔截回應失敗 ${request.url}: ${e.message}`);
        }
    }, sessionId);
    await s('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await s('Page.enable');
    await s('Runtime.enable');
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
    if (initScript) await s('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    // 動畫一律跑完（截圖不會停在半透明）：不關動畫，改為等待；但把 prefers-reduced-motion 打開讓站上動畫縮短
    await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] });

    const page = {
        sessionId,
        blocked,
        send: s,
        async goto(url, { waitMs = 0 } = {}) {
            const loaded = new Promise((resolve) => {
                const done = () => resolve();
                cdp.on('Page.loadEventFired', done, sessionId);
                setTimeout(done, 30_000);
            });
            await s('Page.navigate', { url });
            await loaded;
            if (waitMs) await sleep(waitMs);
        },
        async eval(fnOrExpr, ...args) {
            const expression = typeof fnOrExpr === 'function'
                ? `(${fnOrExpr.toString()})(...${JSON.stringify(args)})`
                : fnOrExpr;
            const res = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
            if (res.exceptionDetails) {
                throw new Error(`頁面執行錯誤：${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
            }
            return res.result.value;
        },
        /** 等到 predicate（在頁面內執行的函式）回傳真值 */
        async waitFor(fn, { timeout = 20_000, args = [], label } = {}) {
            const deadline = Date.now() + timeout;
            let last;
            while (Date.now() < deadline) {
                try {
                    // DOM 節點不能 returnByValue：在頁面內先轉成 true
                    last = await page.eval(`(async () => { const v = await (${fn.toString()})(...${JSON.stringify(args)}); return (typeof Node !== 'undefined' && v instanceof Node) ? true : v; })()`);
                    if (last) return last;
                } catch (e) { last = e.message; }
                await sleep(150);
            }
            throw new Error(`等待逾時：${label ?? fn.toString().slice(0, 120)}（最後結果：${String(last).slice(0, 200)}）`);
        },
        async mouseMove(x, y) {
            await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
        },
        async click(x, y) {
            await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
            await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
            await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
        },
        async key(key, { code, keyCode, modifiers = 0, text } = {}) {
            const base = { key, code: code ?? key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers };
            await s('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) });
            await s('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
        },
        async type(text) {
            await s('Input.insertText', { text });
        },
        /** 元素中心點（在頁面內以 selector 或 function 找元素） */
        async center(finder) {
            const r = await page.eval(`(() => {
                const el = ${typeof finder === 'function' ? `(${finder.toString()})()` : `document.querySelector(${JSON.stringify(finder)})`};
                if (!el) return null;
                // 中心點在視窗外就先捲到看得見（真人也會先捲動；文字較長的語言會把按鈕推到畫面外）
                let b = el.getBoundingClientRect();
                const cy = b.top + b.height / 2;
                if (b.height && (cy < 0 || cy > innerHeight)) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); b = el.getBoundingClientRect(); }
                return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
            })()`);
            if (!r) throw new Error(`找不到元素：${typeof finder === 'string' ? finder : finder.toString().slice(0, 120)}`);
            return r;
        },
        async clickEl(finder) {
            const c = await page.center(finder);
            await page.click(c.x, c.y);
            return c;
        },
        async screenshot(clip) {
            const params = { format: 'png', captureBeyondViewport: false };
            if (clip) params.clip = { ...clip, scale: 1 };
            const { data } = await s('Page.captureScreenshot', params);
            return Buffer.from(data, 'base64');
        },
        async close() {
            cdp.off(sessionId);
            await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
            if (ownsContext) await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
        },
    };
    return page;
}

// ---------------------------------------------------------------------------
// 標示（重現原圖的紅框／綠框／紅圈）
// ---------------------------------------------------------------------------

/**
 * 在頁面上疊一層標示（pointer-events:none、z-index 最高）。
 * marks：[{ rect:{x,y,w,h}, color:'#e11d48', pad:6, shape:'box'|'circle', width:3 }]
 */
export async function drawMarks(page, marks) {
    await page.eval((list) => {
        document.getElementById('__tut_marks')?.remove();
        const root = document.createElement('div');
        root.id = '__tut_marks';
        root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
        for (const m of list) {
            const pad = m.pad ?? 6;
            const d = document.createElement('div');
            const w = m.width ?? 3;
            d.style.cssText = `position:absolute;left:${m.rect.x - pad}px;top:${m.rect.y - pad}px;width:${m.rect.w + pad * 2}px;height:${m.rect.h + pad * 2}px;`
                + `border:${w}px solid ${m.color ?? '#e11d48'};border-radius:${m.shape === 'circle' ? '50%' : (m.radius ?? 6) + 'px'};box-sizing:border-box;`;
            root.appendChild(d);
        }
        document.body.appendChild(root);
    }, marks);
}

export async function clearMarks(page) {
    await page.eval(() => { document.getElementById('__tut_marks')?.remove(); });
}
