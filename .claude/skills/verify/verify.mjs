#!/usr/bin/env node
// MultiStream Hub 的驗證 harness（.claude/skills/verify/SKILL.md 的 Helpers 一節說明用法）。
//
// 做法：沿用 scripts/capture-tutorial-lib.mjs —— 自己挑空 port 啟動 vite dev server、
// 啟動本機 headless Chromium、用 CDP 攔截每一個請求。/api/* 與 Supabase 回假資料，
// 其餘非本機請求一律擋掉，所以不可能寫到正式 Supabase，也不會對正式站送出任何請求。
//
//   node .claude/skills/verify/verify.mjs doctor
//   node .claude/skills/verify/verify.mjs list
//   node .claude/skills/verify/verify.mjs run <journey...|all> [--lang=zh-TW] [--out=<dir>]   （journey 可用 lang 欄位固定語言，不受 --lang 影響）
//   node .claude/skills/verify/verify.mjs probe <route> [--lang=en] [--signedIn] [--wait=4000] [--eval="<js>"]
//
// 證據寫到 .claude/verify-evidence/<run-id>/（已被 .gitignore 擋掉，清理時不會刪）。

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freePort, findChromium, startVite, stopProcess, launchChromium, openPage, sleep } from '../../../scripts/capture-tutorial-lib.mjs';
import { createRouter, fakeSession, FAKE_SESSION_KEY, DEMO_SLUG, DEMO_NAME } from '../../../scripts/capture-tutorial-mocks.mjs';
import { JOURNEYS } from './journeys.mjs';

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
// 啟動／收尾：只關自己開的 vite 與 Chromium
// ---------------------------------------------------------------------------
async function withStack(outDir, fn) {
    mkdirSync(outDir, { recursive: true });
    const port = await freePort();
    console.log(`啟動 vite（127.0.0.1:${port}）…`);
    const vite = await startVite(ROOT, port);
    let browser;
    try {
        // launchChromium 讀 DevToolsActivePort 時偶爾撞到 Chromium 還在寫（Windows EBUSY）：整個重開一次
        for (let attempt = 1; !browser; attempt++) {
            try { browser = await launchChromium(outDir); } catch (e) {
                if (attempt >= 3 || e.code !== 'EBUSY') throw e;
                console.log(`Chromium 啟動撞到檔案鎖（${e.code}），重試 ${attempt}/2…`);
                await sleep(1000);
            }
        }
        return await fn({ vite, browser });
    } finally {
        await browser?.close();
        stopProcess(vite.child);
    }
}

async function newPage(browser, vite, { lang, signedIn, storage, viewport, clipboard, log, routeState = {} }) {
    const state = { lang, base: vite.base, log, ...routeState };
    const errors = [];
    // openPage 為每個分頁建一個獨立的 browser context 卻沒回傳 id：用開頁前後的差集取得（權限是 per-context 的）
    const contextsBefore = new Set((await browser.cdp.send('Target.getBrowserContexts')).browserContextIds);
    const page = await openPage(browser.cdp, {
        width: viewport?.width ?? 1440, height: viewport?.height ?? 900, route: createRouter(state),
        initScript: initScript({ lang, signedIn, storage }), log,
    });
    const created = (await browser.cdp.send('Target.getBrowserContexts')).browserContextIds.filter((id) => !contextsBefore.has(id));
    if (created.length !== 1) throw new Error(`無法判定分頁的 browser context（新增 ${created.length} 個）`);
    page.browserContextId = created[0];
    browser.cdp.on('Runtime.exceptionThrown', (ev) => {
        errors.push(ev.exceptionDetails?.exception?.description ?? ev.exceptionDetails?.text ?? 'unknown exception');
    }, page.sessionId);
    page.errors = errors;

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

    // window.prompt／alert／confirm 會卡住整個頁面的 JS：先排進佇列，由 ctx.waitForPrompt 取走並關閉
    page.dialogs = [];
    browser.cdp.on('Page.javascriptDialogOpening', (ev) => { page.dialogs.push(ev); }, page.sessionId);
    return page;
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
    const outDir = flags.out ? path.resolve(String(flags.out)) : path.join(EVIDENCE_ROOT, stamp());
    const results = [];
    await withStack(outDir, async ({ vite, browser }) => {
        for (const id of wanted) {
            const journey = JOURNEYS.find((j) => j.id === id);
            const dir = path.join(outDir, id);
            mkdirSync(dir, { recursive: true });
            const steps = [];
            const logLines = [];
            const log = (m) => logLines.push(m);
            // journey 可用 lang 固定語言（例：驗「英文網址」必須是英文，不管 --lang 是什麼）
            const jlang = journey.lang ?? lang;
            const pageOpts = { lang: jlang, signedIn: !!journey.signedIn, storage: typeof journey.storage === 'function' ? journey.storage(jlang) : journey.storage, viewport: journey.viewport, clipboard: journey.clipboard, log };
            const page = await newPage(browser, vite, pageOpts);
            const extraPages = [];
            let n = 0;
            /** 把 act／expect／check／剪貼簿／prompt 綁到某個分頁；ctx.fresh() 會再開一個全新分頁並回傳綁在它身上的 ctx */
            const makeCtx = (pg) => {
                const shot = async (label) => {
                    const file = `${String(++n).padStart(2, '0')}-${slugify(label) || 'step'}.png`;
                    try { writeFileSync(path.join(dir, file), await pg.screenshot()); } catch { return null; }
                    return file;
                };
                const recordExpect = async (label, wait) => {
                    let value;
                    try {
                        value = await wait();
                    } catch (e) {
                        steps.push({ kind: 'expect', label, ok: false, error: e.message, screenshot: await shot(`FAILED-${label}`) });
                        throw new Error(`預期不成立：${label} — ${e.message}`);
                    }
                    steps.push({ kind: 'expect', label, ok: true, observed: value, screenshot: await shot(label) });
                    console.log(`    ✓ ${label}${value === true ? '' : ` → ${JSON.stringify(value).slice(0, 140)}`}`);
                    return value;
                };
                const readClipboard = () => pg.eval(() => navigator.clipboard.readText());
                const c = {
                    page: pg, lang: jlang, base: vite.base, sleep, DEMO_SLUG, DEMO_NAME,
                    url: (p) => vite.base + langPath(jlang, p),
                    /** 使用者動作：執行、截圖、記錄 */
                    async act(label, fn) {
                        await fn();
                        steps.push({ kind: 'act', label, screenshot: await shot(label) });
                        console.log(`    · ${label}`);
                    },
                    /** 可觀察結果：等到頁面內的 predicate 回傳真值（回傳值會寫進報告） */
                    expect: (label, fn, { args = [], timeout = 20_000 } = {}) => recordExpect(label, () => pg.waitFor(fn, { args, timeout, label })),
                    /** 可觀察結果（Node 端版本）：反覆呼叫 fn 直到回傳真值，用在 predicate 做不到的事（讀剪貼簿、取走 prompt 對話框） */
                    check: (label, fn, { timeout = 20_000 } = {}) => recordExpect(label, async () => {
                        const deadline = Date.now() + timeout;
                        let last;
                        while (Date.now() < deadline) {
                            try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
                            await sleep(150);
                        }
                        throw new Error(`等待逾時：${label}（最後結果：${String(last).slice(0, 200)}）`);
                    }),
                    /** 讀剪貼簿（需要 journey 宣告 clipboard: 'allow'）；回傳文字 */
                    readClipboard,
                    /** 寫剪貼簿（需要 clipboard: 'allow'）：用來放哨兵值，之後確認它沒被動到 */
                    writeClipboard: (text) => pg.eval((t) => navigator.clipboard.writeText(t).then(() => true), text),
                    /** 等頁面跳出 window.prompt（或 alert／confirm），關掉它並回傳 { type, message, defaultPrompt }；逾時回傳 null */
                    async waitForPrompt({ timeout = 10_000 } = {}) {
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
                    },
                    /**
                     * 會觸發 window.prompt 的使用者動作：prompt 開著時頁面 JS 與輸入事件都被卡住，所以 fn 不能 await 到結束。
                     * 這裡先讓 fn 跑、等 prompt 出現並關掉，再等 fn 收尾，最後截圖記錄（此時對話框已關）。回傳 prompt 內容，逾時丟錯。
                     */
                    async actTakingPrompt(label, fn, { timeout = 10_000 } = {}) {
                        const running = Promise.resolve().then(fn);
                        running.catch(() => {});
                        const dialog = await c.waitForPrompt({ timeout });
                        if (!dialog) throw new Error(`動作「${label}」後 ${timeout}ms 內沒有跳出 prompt 對話框`);
                        await running;
                        steps.push({ kind: 'act', label, observedDialog: dialog, screenshot: await shot(label) });
                        console.log(`    · ${label} → 對話框 ${dialog.type}`);
                        return dialog;
                    },
                    /** 再開一個全新的分頁（全新 browser context、同樣的起始狀態），回傳綁在它身上的 ctx */
                    async fresh() {
                        const p2 = await newPage(browser, vite, pageOpts);
                        extraPages.push(p2);
                        return makeCtx(p2);
                    },
                };
                return c;
            };
            const ctx = makeCtx(page);
            console.log(`▶ ${id} — ${journey.desc}`);
            let ok = true;
            let error = null;
            try {
                await journey.run(ctx);
            } catch (e) {
                ok = false;
                error = e.message;
                console.log(`    ✗ ${e.message}`);
            }
            let finalUrl = null;
            let title = null;
            try { finalUrl = await page.eval(() => location.href); title = await page.eval(() => document.title); } catch { /* 頁面已壞 */ }
            const report = {
                journey: id, feature: journey.feature, desc: journey.desc, ok, error, lang: jlang,
                version: pkgVersion, commit: gitHead(), dirtyFiles: gitDirty(), base: vite.base,
                finalUrl, title, steps, pageErrors: [page, ...extraPages].flatMap((p) => p.errors), blockedRequests: [...new Set([page, ...extraPages].flatMap((p) => p.blocked))], harnessLog: logLines,
                finishedAt: new Date().toISOString(),
            };
            writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
            for (const p of [page, ...extraPages]) await p.close();
            results.push({ id, ok, error });
            console.log(`${ok ? 'PASS' : 'FAIL'} ${id}`);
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
    if (!route) { console.error('用法：probe <route|home> [--lang=] [--signedIn] [--wait=ms] [--eval="<js>"]'); process.exitCode = 2; return; }
    const lang = String(flags.lang ?? 'zh-TW');
    const outDir = flags.out ? path.resolve(String(flags.out)) : path.join(EVIDENCE_ROOT, `probe-${stamp()}`);
    await withStack(outDir, async ({ vite, browser }) => {
        const page = await newPage(browser, vite, { lang, signedIn: !!flags.signedIn, log: (m) => console.log(`  · ${m}`) });
        await page.goto(vite.base + langPath(lang, route), { waitMs: Number(flags.wait ?? 4000) });
        console.log(`url    ${await page.eval(() => location.href)}`);
        console.log(`title  ${await page.eval(() => document.title)}`);
        if (flags.eval) console.log(`eval   ${JSON.stringify(await page.eval(String(flags.eval)), null, 2)}`);
        writeFileSync(path.join(outDir, 'probe.png'), await page.screenshot());
        writeFileSync(path.join(outDir, 'probe.txt'), await page.eval(() => document.body.innerText));
        console.log(`截圖   ${path.join(outDir, 'probe.png')}`);
        console.log(`文字   ${path.join(outDir, 'probe.txt')}`);
        if (page.errors.length) console.log(`頁面例外：\n  ${page.errors.join('\n  ')}`);
        console.log(`被擋的請求（${new Set(page.blocked).size}）：`);
        [...new Set(page.blocked)].slice(0, 30).forEach((b) => console.log(`  ${b}`));
        await page.close();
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
} else {
    commands[command]().catch((e) => { console.error(e); process.exitCode = 1; });
}
