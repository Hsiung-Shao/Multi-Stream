#!/usr/bin/env node
// MultiStream Hub 的驗證 harness（.claude/skills/verify/SKILL.md 的 Helpers 一節說明用法）。
//
// 做法：沿用 scripts/capture-tutorial-lib.mjs —— 自己挑空 port 啟動 vite dev server、
// 啟動本機 headless Chromium、用 CDP 攔截每一個請求。/api/* 與 Supabase 回假資料，
// 其餘非本機請求一律擋掉，所以不可能寫到正式 Supabase，也不會對正式站送出任何請求。
//
//   node .claude/skills/verify/verify.mjs doctor
//   node .claude/skills/verify/verify.mjs list
//   node .claude/skills/verify/verify.mjs run <journey...|all> [--lang=zh-TW] [--out=<dir>] [--timeout=<每條 journey 的毫秒上限>]   （journey 可用 lang 欄位固定語言，不受 --lang 影響）
//   node .claude/skills/verify/verify.mjs probe <route> [--lang=en] [--signedIn] [--wait=4000] [--eval="<js>"] [--timeout=<毫秒>]
//
// 不會卡死的保證：
//   - 動作進行中頁面跳出沒被預期的 prompt／alert／confirm：harness 立刻關掉它，該步驟失敗並寫出對話框的類型與內容
//     （會跳 prompt 的動作用 ctx.actTakingPrompt，那種對話框是預期的，不受影響）。
//   - 每條 journey 有整體逾時（預設 120 秒，journey 欄位 timeout 或 --timeout 可覆寫）：逾時記為失敗、照樣寫 report.json，再跑下一條。
//   - 收尾（含 Chromium 關不掉）都有上限；run／probe 結束後行程一定會結束，結束碼：全過 0、有失敗 1、名稱打錯 2。

// 證據寫到 .claude/verify-evidence/<run-id>/（已被 .gitignore 擋掉，清理時不會刪）。

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort, findChromium, startVite, stopProcess, launchChromium, openPage, sleep } from '../../../scripts/capture-tutorial-lib.mjs';
import { createRouter, fakeSession, FAKE_SESSION_KEY, DEMO_SLUG, DEMO_NAME, AUTH_SESSION_MODES } from '../../../scripts/capture-tutorial-mocks.mjs';
import { JOURNEYS } from './journeys.mjs';

const DEFAULT_JOURNEY_TIMEOUT_MS = 120_000;
/** 單一 CDP 收尾動作（截圖、關分頁、讀網址）的上限：頁面卡住時它們也會跟著卡 */
const IO_TIMEOUT_MS = 10_000;

/** 讓可能永遠不返回的 promise 在 ms 後以錯誤結束（原 promise 留在背景，不會變成 unhandled rejection） */
function withTimeout(promise, ms, label) {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} 逾時（${ms}ms）`)), ms); });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** 預期外的對話框 → 錯誤訊息（類型＋內容＋預填值） */
const describeDialog = (d) => `預期外的 JS 對話框（${d.type}）：「${d.message}」${d.defaultPrompt ? `，預填「${d.defaultPrompt}」` : ''}`;

/** 把輸出送完再結束行程：開著的 handle（vite 的 pipe、taskkill、WebSocket）不能讓行程掛住 */
function exitSoon() {
    const code = process.exitCode ?? 0;
    const done = () => process.exit(code);
    setTimeout(done, 3000).unref();
    process.stdout.write('', () => process.stderr.write('', done));
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const EVIDENCE_ROOT = path.join(ROOT, '.claude', 'verify-evidence');

const argv = process.argv.slice(2);
const command = argv[0];
const positional = argv.slice(1).filter((a) => !a.startsWith('--'));
const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/s.exec(a);
    return [m[1], m[2] ?? true];
}));

const pkgVersion = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const gitHead = () => {
    try { return execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return 'unknown'; }
};
const gitDirty = () => {
    try { return execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter(Boolean).length; } catch { return -1; }
};

/** 語言 → 網址前綴：只有繁中有 /zh-TW，其餘語言無前綴、靠 localStorage 的 i18nextLng */
const langPath = (lang, p) => (lang === 'zh-TW' ? (p === '/' ? '/zh-TW' : `/zh-TW${p}`) : p);

/** 每個分頁載入前執行一次：清空 localStorage 後放入乾淨的起始狀態（只在本機 origin 動作） */
function initScript({ lang, signedIn, storage = {} }) {
    const seed = {
        app_version: pkgVersion,
        cookie_consent: 'rejected',
        canvas_tour_done: '1',
        canvas_tour_intro_done: '1',
        // headless Chromium 的語言跟著作業系統（這台是 zh-TW）：英文也要明寫偏好，否則 / 會被導到 /zh-TW
        ...(lang === 'zh-TW' ? {} : { i18nextLng: lang }),
        ...(signedIn ? { [FAKE_SESSION_KEY]: JSON.stringify(fakeSession(lang)) } : {}),
        ...storage,
    };
    return `(() => {
        if (location.hostname !== '127.0.0.1') return;
        if (sessionStorage.getItem('__verify_seeded')) return;
        sessionStorage.setItem('__verify_seeded', '1');
        localStorage.clear();
        const seed = ${JSON.stringify(seed)};
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    })();`;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// ---------------------------------------------------------------------------
// doctor：唯讀，回答「這個 checkout 現在能不能跑驗證」
// ---------------------------------------------------------------------------
async function doctor() {
    const checks = [];
    const add = (name, ok, detail) => checks.push({ name, ok, detail });
    const major = Number(process.versions.node.split('.')[0]);
    add('node >= 22（內建 WebSocket）', major >= 22, process.versions.node);
    add('node_modules/vite', existsSync(path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')), '沒有就先 npm ci');
    let chrome = null;
    try { chrome = findChromium(); } catch (e) { chrome = null; }
    add('本機 Chromium／Chrome', !!chrome, chrome ?? '用環境變數 TUTORIAL_CHROME 指定 chrome.exe');
    add('harness 來源檔', ['capture-tutorial-lib.mjs', 'capture-tutorial-mocks.mjs', 'capture-tutorial-vite.mjs'].every((f) => existsSync(path.join(ROOT, 'scripts', f))), 'scripts/capture-tutorial-*.mjs');
    let port = null;
    try { port = await freePort(); } catch { /* 留 null */ }
    add('可取得空 port', !!port, String(port));
    console.log(`checkout  ${ROOT}`);
    console.log(`版本      v${pkgVersion} @ ${gitHead()}（未 commit 的檔案 ${gitDirty()} 個）`);
    console.log(`journeys  ${JOURNEYS.map((j) => j.id).join(', ')}`);
    for (const c of checks) console.log(`${c.ok ? 'OK  ' : 'FAIL'} ${c.name} — ${c.detail}`);
    const bad = checks.filter((c) => !c.ok);
    console.log(bad.length ? `DOCTOR FAIL（${bad.length} 項）` : 'DOCTOR OK');
    if (bad.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// 啟動／收尾：只關自己開的 vite 與 Chromium（每一步都有上限，卡住也會往下走）
// ---------------------------------------------------------------------------
async function withStack(outDir, fn) {
    mkdirSync(outDir, { recursive: true });
    const port = await freePort();
    console.log(`啟動 vite（127.0.0.1:${port}）…`);
    const vite = await startVite(ROOT, port);
    const stack = { vite, browser: null, browserPids: [] };
    const launch = async () => {
        let browser;
        // launchChromium 讀 DevToolsActivePort 時偶爾撞到 Chromium 還在寫（Windows EBUSY）：整個重開一次
        for (let attempt = 1; !browser; attempt++) {
            try { browser = await withTimeout(launchChromium(outDir), 60_000, 'Chromium 啟動'); } catch (e) {
                if (attempt >= 3 || e.code !== 'EBUSY') throw e;
                console.log(`Chromium 啟動撞到檔案鎖（${e.code}），重試 ${attempt}/2…`);
                await sleep(1000);
            }
        }
        stack.browser = browser;
        // 記下自己這個 Chromium 的 pid：之後 close() 卡住時只強制結束它，不碰別人的行程
        try {
            const info = await withTimeout(browser.cdp.send('SystemInfo.getProcessInfo'), IO_TIMEOUT_MS, '讀取 Chromium pid');
            stack.browserPids = info.processInfo.filter((p) => p.type === 'browser').map((p) => p.id);
        } catch { stack.browserPids = []; }
    };
    const shutdown = async () => {
        const b = stack.browser;
        stack.browser = null;
        if (!b) return;
        try {
            await withTimeout(b.close(), 20_000, 'Chromium 關閉');
        } catch (e) {
            console.log(`${e.message}，強制結束 Chromium（pid ${stack.browserPids.join(', ') || '未知'}）`);
            try { b.cdp.close(); } catch { /* 已關 */ }
            for (const pid of stack.browserPids) stopProcess({ pid, exitCode: null, kill: () => { try { process.kill(pid); } catch { /* 已不在 */ } } });
        }
    };
    /** 瀏覽器整個沒有回應時重開（vite 不動） */
    stack.restart = async () => { await shutdown(); await launch(); };
    try {
        await launch();
        return await fn(stack);
    } finally {
        await shutdown();
        stopProcess(vite.child);
        await sleep(300);
    }
}

/**
 * 開一個分頁。routeState 是假後端的狀態物件（一條 journey 的所有分頁共用同一個，journey 改它就等於改後端的行為）。
 * siblingOf：給另一個已開的分頁，就在同一個 browser context 開（同一個瀏覽器的第二個分頁）：不再清空、重種 localStorage
 */
async function newPage(browser, vite, { lang, signedIn, storage, viewport, clipboard, acceptLanguage, log, routeState = {}, siblingOf = null, newWindow = false }) {
    const state = Object.assign(routeState, { lang, base: vite.base, log });
    const errors = [];
    // openPage 為每個分頁建一個獨立的 browser context 卻沒回傳 id：用開頁前後的差集取得（權限是 per-context 的）
    const contextsBefore = new Set((await browser.cdp.send('Target.getBrowserContexts')).browserContextIds);
    const page = await openPage(browser.cdp, {
        width: viewport?.width ?? 1440, height: viewport?.height ?? 900, route: createRouter(state),
        // 第二個分頁不放起始狀態：localStorage 是第一個分頁已經種好、而且之後被頁面改過的
        initScript: siblingOf ? null : initScript({ lang, signedIn, storage }), log,
        browserContextId: siblingOf?.browserContextId, newWindow,
    });
    if (siblingOf) page.browserContextId = siblingOf.browserContextId;
    else {
        const created = (await browser.cdp.send('Target.getBrowserContexts')).browserContextIds.filter((id) => !contextsBefore.has(id));
        if (created.length !== 1) throw new Error(`無法判定分頁的 browser context（新增 ${created.length} 個）`);
        page.browserContextId = created[0];
    }
    browser.cdp.on('Runtime.exceptionThrown', (ev) => {
        errors.push(ev.exceptionDetails?.exception?.description ?? ev.exceptionDetails?.text ?? 'unknown exception');
    }, page.sessionId);
    page.errors = errors;
    // console 的文字輸出（mock 模式的 GA 事件會印在這裡）
    page.consoleLines = [];
    browser.cdp.on('Runtime.consoleAPICalled', (ev) => {
        page.consoleLines.push(ev.args.map((a) => (a.value !== undefined ? String(a.value) : a.preview ? JSON.stringify(Object.fromEntries(a.preview.properties.map((p) => [p.name, p.value]))) : a.description ?? '')).join(' '));
    }, page.sessionId);
    // 瀏覽器語言：headless Chromium 預設跟著作業系統，journey 要驗「偏好」與「瀏覽器語言」不同時用 acceptLanguage 指定
    if (acceptLanguage) {
        const { userAgent } = await browser.cdp.send('Browser.getVersion');
        await page.send('Emulation.setUserAgentOverride', { userAgent, acceptLanguage });
    }

    // 導覽卡住（Page.navigate 一直沒回）時別無限等：底層的 goto 自己只在 load 事件沒來時有 30 秒保底
    const rawGoto = page.goto.bind(page);
    page.goto = (url, opts) => withTimeout(rawGoto(url, opts), 60_000, `page.goto ${url.slice(0, 100)}`);

    // 剪貼簿權限：journey 宣告 'allow' 或 'deny'，沒宣告就維持瀏覽器預設
    if (clipboard === 'allow') {
        await browser.cdp.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], browserContextId: page.browserContextId });
        // headless 的分頁預設沒有焦點，navigator.clipboard 會因為「document 沒焦點」被拒：模擬焦點
        await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    } else if (clipboard === 'deny') {
        for (const name of ['clipboard-read', 'clipboard-write']) {
            await browser.cdp.send('Browser.setPermission', { permission: { name }, setting: 'denied', browserContextId: page.browserContextId });
        }
        await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    } else if (clipboard !== undefined) {
        throw new Error(`journey 的 clipboard 只能是 'allow' 或 'deny'：${clipboard}`);
    }

    // window.prompt／alert／confirm 開著時整個頁面的 JS 與輸入事件都被卡住（連 Runtime.evaluate 都不回）。分兩種：
    //  - 預期的（actTakingPrompt／waitForPrompt 執行期間，expectDialog > 0）：排進 page.dialogs，由它們取走並關閉。
    //  - 預期外的：這裡立刻關掉，讓頁面解除卡住，再通知正在跑的步驟（dialogWatchers）失敗；沒有步驟在跑就先存進 strayPending，
    //    下一個步驟開始時（或 journey 結束時）才失敗。strayLog 留全部紀錄寫進 report。
    page.dialogs = [];
    page.expectDialog = 0;
    page.dialogWatchers = new Set();
    page.strayPending = [];
    page.strayLog = [];
    browser.cdp.on('Page.javascriptDialogOpening', (ev) => {
        if (ev.type === 'beforeunload') {
            // 離開頁面的確認：使用者會按「離開」，不算預期外的 prompt
            page.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
            return;
        }
        if (page.expectDialog > 0) { page.dialogs.push(ev); return; }
        const stray = { type: ev.type, message: ev.message, defaultPrompt: ev.defaultPrompt ?? '' };
        page.strayLog.push(stray);
        page.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
        if (page.dialogWatchers.size) for (const w of [...page.dialogWatchers]) w(stray);
        else page.strayPending.push(stray);
    }, page.sessionId);
    return page;
}

/** 執行一個步驟的工作；期間若跳出預期外的對話框，立刻以失敗結束（不等工作自己返回，它在對話框關掉前不會返回） */
function guarded(pg, work) {
    return new Promise((resolve, reject) => {
        const fail = (d) => reject(new Error(describeDialog(d)));
        if (pg.strayPending.length) { fail(pg.strayPending.shift()); return; }
        pg.dialogWatchers.add(fail);
        Promise.resolve().then(work).then(resolve, reject).finally(() => pg.dialogWatchers.delete(fail));
    });
}

// ---------------------------------------------------------------------------
// run：跑 journey，逐步留下「動作 → 結果」的證據
// ---------------------------------------------------------------------------
async function runJourneys() {
    const wanted = positional.length === 0 || positional.includes('all') ? JOURNEYS.map((j) => j.id) : positional;
    const unknown = wanted.filter((id) => !JOURNEYS.some((j) => j.id === id));
    if (unknown.length) {
        console.error(`沒有這個 journey：${unknown.join(', ')}（用 list 看清單）`);
        process.exitCode = 2;
        return;
    }
    const lang = String(flags.lang ?? 'zh-TW');
    const timeoutOverride = flags.timeout === undefined ? null : Number(flags.timeout);
    if (timeoutOverride !== null && !(timeoutOverride > 0)) {
        console.error(`--timeout 要是正整數毫秒：${flags.timeout}`);
        process.exitCode = 2;
        return;
    }
    const outDir = flags.out ? path.resolve(String(flags.out)) : path.join(EVIDENCE_ROOT, stamp());
    const results = [];
    await withStack(outDir, async (stack) => {
        const { vite } = stack;
        for (const id of wanted) {
            const journey = JOURNEYS.find((j) => j.id === id);
            const timeoutMs = timeoutOverride ?? journey.timeout ?? DEFAULT_JOURNEY_TIMEOUT_MS;
            const dir = path.join(outDir, id);
            mkdirSync(dir, { recursive: true });
            const startedAt = Date.now();
            const steps = [];
            const logLines = [];
            const log = (m) => logLines.push(m);
            // journey 可用 lang 固定語言（例：驗「英文網址」必須是英文，不管 --lang 是什麼）
            const jlang = journey.lang ?? lang;
            // 假後端的狀態：這條 journey 的所有分頁（含 fresh／sibling）共用同一個物件，journey 經 ctx.server 改它；
            // journey.routeState 指定的 apiResponses／onApiRequest 也放在這裡
            const server = { ...(typeof journey.routeState === 'function' ? journey.routeState(jlang) : journey.routeState), authSession: journey.authSession ?? 'alive' };
            const pageOpts = { lang: jlang, signedIn: !!journey.signedIn, storage: typeof journey.storage === 'function' ? journey.storage(jlang) : journey.storage, viewport: journey.viewport, clipboard: journey.clipboard, acceptLanguage: journey.acceptLanguage, log, routeState: server };
            console.log(`▶ ${id} — ${journey.desc}`);
            let ok = true;
            let error = null;
            let timedOut = false;
            let aborted = false; // 逾時之後，還在背景跑的舊步驟不准再動畫面或寫報告
            let current = null; // 目前進行中的步驟說明（逾時訊息用）
            let lastDone = null; // 最近完成的步驟說明（逾時時沒有進行中的步驟，例如卡在 journey 自己的 sleep）
            const pages = [];
            let page = null;
            try {
                if (!AUTH_SESSION_MODES.includes(server.authSession)) throw new Error(`journey 的 authSession 只能是 ${AUTH_SESSION_MODES.join('、')}：${server.authSession}`);
                // 上一條把瀏覽器弄到沒回應時，這一條先重開瀏覽器
                try { await withTimeout(stack.browser.cdp.send('Browser.getVersion'), IO_TIMEOUT_MS, 'Chromium 健康檢查'); } catch (e) {
                    console.log(`    Chromium 沒有回應（${e.message}），重開`);
                    await stack.restart();
                }
                const open = () => withTimeout(newPage(stack.browser, vite, pageOpts), 30_000, '開啟分頁');
                try { page = await open(); } catch (e) {
                    console.log(`    開啟分頁失敗（${e.message}），重開 Chromium 再試一次`);
                    await stack.restart();
                    page = await open();
                }
                pages.push(page);
            } catch (e) {
                ok = false;
                error = `無法開始 journey：${e.message}`;
                console.log(`    ✗ ${error}`);
            }
            let n = 0;
            const live = () => { if (aborted) throw new Error('journey 已逾時結束，忽略後續動作'); };
            /** 把 act／expect／check／剪貼簿／prompt 綁到某個分頁；ctx.fresh() 會再開一個全新分頁並回傳綁在它身上的 ctx */
            const makeCtx = (pg) => {
                const shot = async (label) => {
                    if (aborted) return null;
                    const file = `${String(++n).padStart(2, '0')}-${slugify(label) || 'step'}.png`;
                    try {
                        // 同一個 browser context 有兩個以上分頁時（sibling），只有最前面的分頁是 visible，背景分頁截圖會卡住：拍之前先切到它
                        if (pg.sharesContext) await withTimeout(pg.send('Page.bringToFront'), IO_TIMEOUT_MS, '切到分頁');
                        writeFileSync(path.join(dir, file), await withTimeout(pg.screenshot(), IO_TIMEOUT_MS, '截圖'));
                    } catch { return null; }
                    return file;
                };
                const recordExpect = async (label, wait) => {
                    live();
                    current = label;
                    let value;
                    try {
                        value = await guarded(pg, wait);
                    } catch (e) {
                        live();
                        steps.push({ kind: 'expect', label, ok: false, error: e.message, screenshot: await shot(`FAILED-${label}`) });
                        throw new Error(`預期不成立：${label} — ${e.message}`);
                    }
                    live();
                    steps.push({ kind: 'expect', label, ok: true, observed: value, screenshot: await shot(label) });
                    current = null;
                    lastDone = label;
                    console.log(`    ✓ ${label}${value === true ? '' : ` → ${JSON.stringify(value).slice(0, 140)}`}`);
                    return value;
                };
                const readClipboard = () => pg.eval(() => navigator.clipboard.readText());
                const c = {
                    page: pg, lang: jlang, base: vite.base, sleep, DEMO_SLUG, DEMO_NAME,
                    /** 假後端的狀態（所有分頁共用）：目前只有 authSession（'alive'｜'kicked'｜'expired'），journey 可在途中改，下一個請求就照新的回 */
                    server,
                    url: (p) => vite.base + langPath(jlang, p),
                    /** 使用者動作：執行、截圖、記錄。期間跳出預期外的對話框會以失敗結束 */
                    async act(label, fn) {
                        live();
                        current = label;
                        try {
                            await guarded(pg, fn);
                        } catch (e) {
                            live();
                            steps.push({ kind: 'act', label, ok: false, error: e.message, screenshot: await shot(`FAILED-${label}`) });
                            throw new Error(`動作失敗：${label} — ${e.message}`);
                        }
                        live();
                        steps.push({ kind: 'act', label, screenshot: await shot(label) });
                        current = null;
                        lastDone = label;
                        console.log(`    · ${label}`);
                    },
                    /** 可觀察結果：等到頁面內的 predicate 回傳真值（回傳值會寫進報告） */
                    expect: (label, fn, { args = [], timeout = 20_000 } = {}) => recordExpect(label, () => withTimeout(pg.waitFor(fn, { args, timeout, label }), timeout + 5_000, `等待「${label}」`)),
                    /** 可觀察結果（Node 端版本）：反覆呼叫 fn 直到回傳真值，用在 predicate 做不到的事（讀剪貼簿、取走 prompt 對話框） */
                    check: (label, fn, { timeout = 20_000 } = {}) => recordExpect(label, async () => {
                        const deadline = Date.now() + timeout;
                        let last;
                        while (Date.now() < deadline) {
                            try { last = await withTimeout(Promise.resolve().then(fn), Math.max(1_000, deadline - Date.now()), '檢查函式'); if (last) return last; } catch (e) { last = e.message; }
                            await sleep(150);
                        }
                        throw new Error(`等待逾時：${label}（最後結果：${String(last).slice(0, 200)}）`);
                    }),
                    /** 讀剪貼簿（需要 journey 宣告 clipboard: 'allow'）；回傳文字 */
                    readClipboard,
                    /** 寫剪貼簿（需要 clipboard: 'allow'）：用來放哨兵值，之後確認它沒被動到 */
                    writeClipboard: (text) => pg.eval((t) => navigator.clipboard.writeText(t).then(() => true), text),
                    /**
                     * 等頁面跳出 window.prompt（或 alert／confirm），關掉它並回傳 { type, message, defaultPrompt }；逾時回傳 null。
                     * 只接得到「它在等的期間」（或 actTakingPrompt 執行期間）跳出的對話框；更早跳出的已被當成預期外的對話框關掉了。
                     */
                    async waitForPrompt({ timeout = 10_000 } = {}) {
                        live();
                        pg.expectDialog++;
                        try {
                            const deadline = Date.now() + timeout;
                            while (Date.now() < deadline) {
                                const ev = pg.dialogs.shift();
                                if (ev) {
                                    await pg.send('Page.handleJavaScriptDialog', { accept: false });
                                    return { type: ev.type, message: ev.message, defaultPrompt: ev.defaultPrompt ?? '' };
                                }
                                await sleep(100);
                            }
                            return null;
                        } finally { pg.expectDialog--; }
                    },
                    /**
                     * 會觸發 window.prompt 的使用者動作：prompt 開著時頁面 JS 與輸入事件都被卡住，所以 fn 不能 await 到結束。
                     * 這裡先讓 fn 跑、等 prompt 出現並關掉，再等 fn 收尾，最後截圖記錄（此時對話框已關）。回傳 prompt 內容，逾時丟錯。
                     */
                    async actTakingPrompt(label, fn, { timeout = 10_000 } = {}) {
                        live();
                        current = label;
                        pg.expectDialog++;
                        let dialog;
                        try {
                            const running = Promise.resolve().then(fn);
                            running.catch(() => {});
                            dialog = await c.waitForPrompt({ timeout });
                            if (!dialog) throw new Error(`動作「${label}」後 ${timeout}ms 內沒有跳出 prompt 對話框`);
                            await withTimeout(running, timeout, `動作「${label}」收尾`);
                            if (pg.dialogs.length) {
                                const extra = pg.dialogs.splice(0).map((d) => `${d.type}「${d.message}」`);
                                for (let i = 0; i < extra.length; i++) await pg.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
                                throw new Error(`動作「${label}」除了預期的 prompt，還多跳出：${extra.join('、')}`);
                            }
                        } finally { pg.expectDialog--; }
                        live();
                        steps.push({ kind: 'act', label, observedDialog: dialog, screenshot: await shot(label) });
                        current = null;
                        lastDone = label;
                        console.log(`    · ${label} → 對話框 ${dialog.type}`);
                        return dialog;
                    },
                    /** 再開一個全新的分頁（全新 browser context、同樣的起始狀態），回傳綁在它身上的 ctx */
                    async fresh() {
                        live();
                        const p2 = await withTimeout(newPage(stack.browser, vite, pageOpts), 30_000, '開啟分頁');
                        pages.push(p2);
                        return makeCtx(p2);
                    },
                    /**
                     * 在同一個 browser context 再開一個分頁（同一個瀏覽器的第二個分頁：共用 localStorage、BroadcastChannel、Web Locks、同一個假後端），回傳綁在它身上的 ctx。
                     * newWindow：開成另一個視窗，兩邊同時是 visible（預設是同一個視窗的分頁，只有最前面的是 visible）
                     */
                    async sibling({ newWindow = false } = {}) {
                        live();
                        const p2 = await withTimeout(newPage(stack.browser, vite, { ...pageOpts, siblingOf: pg, newWindow }), 30_000, '開啟分頁');
                        pg.sharesContext = p2.sharesContext = true;
                        pages.push(p2);
                        return makeCtx(p2);
                    },
                };
                return c;
            };

            if (ok) {
                const ctx = makeCtx(page);
                let timer;
                const running = Promise.resolve().then(() => journey.run(ctx));
                running.catch(() => {}); // 逾時後它可能在背景才失敗：不能變成 unhandled rejection
                const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`journey 整體逾時（${timeoutMs}ms）${current ? `；最後進行中的步驟：${current}` : lastDone ? `；沒有進行中的步驟，最後完成的是：${lastDone}` : ''}`), { timedOut: true })), timeoutMs); });
                try {
                    await Promise.race([running, deadline]);
                    const stray = pages.flatMap((p) => p.strayPending);
                    if (stray.length) throw new Error(`journey 跑完時還有沒處理的對話框：${stray.map(describeDialog).join('；')}`);
                } catch (e) {
                    ok = false;
                    error = e.message;
                    timedOut = !!e.timedOut;
                    if (timedOut) {
                        // 先拍下卡住的畫面；finally 才封鎖背景步驟
                        steps.push({ kind: 'timeout', ok: false, error, screenshot: await (async () => {
                            const file = `${String(++n).padStart(2, '0')}-TIMEOUT.png`;
                            try { writeFileSync(path.join(dir, file), await withTimeout(page.screenshot(), IO_TIMEOUT_MS, '截圖')); return file; } catch { return null; }
                        })() });
                    }
                    console.log(`    ✗ ${e.message}`);
                } finally { clearTimeout(timer); aborted = true; }
            }
            let finalUrl = null;
            let title = null;
            if (page) {
                try { finalUrl = await withTimeout(page.eval(() => location.href), IO_TIMEOUT_MS, '讀網址'); title = await withTimeout(page.eval(() => document.title), IO_TIMEOUT_MS, '讀標題'); } catch { /* 頁面已壞或卡住 */ }
            }
            const seconds = Math.round((Date.now() - startedAt) / 100) / 10;
            const report = {
                journey: id, feature: journey.feature, desc: journey.desc, ok, error, timedOut, timeoutMs, seconds, lang: jlang,
                version: pkgVersion, commit: gitHead(), dirtyFiles: gitDirty(), base: vite.base,
                finalUrl, title, steps, pageErrors: pages.flatMap((p) => p.errors), blockedRequests: [...new Set(pages.flatMap((p) => p.blocked))],
                unexpectedDialogs: pages.flatMap((p) => p.strayLog), harnessLog: logLines,
                finishedAt: new Date().toISOString(),
            };
            writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
            await Promise.allSettled(pages.map((p) => withTimeout(p.close(), IO_TIMEOUT_MS, '關閉分頁')));
            results.push({ id, ok, error, timedOut, seconds });
            console.log(`${ok ? 'PASS' : 'FAIL'} ${id}（${seconds}s）`);
        }
    });
    writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ commit: gitHead(), version: pkgVersion, lang, results }, null, 2));
    const failed = results.filter((r) => !r.ok);
    console.log(`\n證據：${outDir}`);
    console.log(failed.length ? `VERIFY FAIL（${failed.length}/${results.length}）：${failed.map((f) => f.id).join(', ')}` : `VERIFY PASS（${results.length}/${results.length}）`);
    if (failed.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// probe：開一頁看現況（寫新 journey 前找選擇器用）
// ---------------------------------------------------------------------------
async function probe() {
    // Git Bash 會把開頭的 / 改寫成 Windows 路徑：route 不帶開頭斜線（canvas、schedule/mira-demo；首頁用 home）
    const raw = positional[0];
    const route = raw === undefined ? null : (raw === 'home' ? '/' : '/' + raw.replace(/^[/]+/, ''));
    if (!route) { console.error('用法：probe <route|home> [--lang=] [--signedIn] [--wait=ms] [--eval="<js>"] [--timeout=ms]'); process.exitCode = 2; return; }
    const lang = String(flags.lang ?? 'zh-TW');
    const outDir = flags.out ? path.resolve(String(flags.out)) : path.join(EVIDENCE_ROOT, `probe-${stamp()}`);
    const timeoutMs = flags.timeout === undefined ? 90_000 : Number(flags.timeout);
    await withStack(outDir, async (stack) => {
        const { vite } = stack;
        const page = await withTimeout(newPage(stack.browser, vite, { lang, signedIn: !!flags.signedIn, log: (m) => console.log(`  · ${m}`) }), 30_000, '開啟分頁');
        try {
            await withTimeout((async () => {
                await page.goto(vite.base + langPath(lang, route), { waitMs: Number(flags.wait ?? 4000) });
                console.log(`url    ${await page.eval(() => location.href)}`);
                console.log(`title  ${await page.eval(() => document.title)}`);
                if (flags.eval) console.log(`eval   ${JSON.stringify(await page.eval(String(flags.eval)), null, 2)}`);
                writeFileSync(path.join(outDir, 'probe.png'), await page.screenshot());
                writeFileSync(path.join(outDir, 'probe.txt'), await page.eval(() => document.body.innerText));
            })(), timeoutMs, 'probe');
        } catch (e) {
            console.log(`probe 失敗：${e.message}`);
            process.exitCode = 1;
        }
        console.log(`截圖   ${path.join(outDir, 'probe.png')}`);
        console.log(`文字   ${path.join(outDir, 'probe.txt')}`);
        if (page.strayLog.length) console.log(`頁面跳出的對話框（已自動關閉）：\n  ${page.strayLog.map(describeDialog).join('\n  ')}`);
        if (page.errors.length) console.log(`頁面例外：\n  ${page.errors.join('\n  ')}`);
        console.log(`被擋的請求（${new Set(page.blocked).size}）：`);
        [...new Set(page.blocked)].slice(0, 30).forEach((b) => console.log(`  ${b}`));
        await withTimeout(page.close(), IO_TIMEOUT_MS, '關閉分頁').catch(() => {});
    });
}

const commands = {
    doctor,
    run: runJourneys,
    probe,
    list: async () => JOURNEYS.forEach((j) => console.log(`${j.id.padEnd(22)} ${j.feature.padEnd(22)} ${j.desc}`)),
};

if (!commands[command]) {
    console.error('用法：verify.mjs <doctor|list|run|probe> …（見 .claude/skills/verify/SKILL.md）');
    process.exitCode = 2;
    exitSoon();
} else {
    // 收尾完成後一定結束行程（vite、Chromium 的 handle 不能讓它掛住）；出錯一律結束碼 1
    commands[command]().catch((e) => { console.error(e); process.exitCode = 1; }).finally(exitSoon);
}
