#!/usr/bin/env node
// MultiStream Hub 的驗證 harness（.claude/skills/verify/SKILL.md 的 Helpers 一節說明用法）。
//
// 做法：沿用 scripts/capture-tutorial-lib.mjs —— 自己挑空 port 啟動 vite dev server、
// 啟動本機 headless Chromium、用 CDP 攔截每一個請求。/api/* 與 Supabase 回假資料，
// 其餘非本機請求一律擋掉，所以不可能寫到正式 Supabase，也不會對正式站送出任何請求。
//
//   node .claude/skills/verify/verify.mjs doctor
//   node .claude/skills/verify/verify.mjs list
//   node .claude/skills/verify/verify.mjs run <journey...|all> [--lang=zh-TW] [--out=<dir>]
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
        browser = await launchChromium(outDir);
        return await fn({ vite, browser });
    } finally {
        await browser?.close();
        stopProcess(vite.child);
    }
}

async function newPage(browser, vite, { lang, signedIn, storage, viewport, log, routeState = {} }) {
    const state = { lang, base: vite.base, log, ...routeState };
    const errors = [];
    const page = await openPage(browser.cdp, {
        width: viewport?.width ?? 1440, height: viewport?.height ?? 900, route: createRouter(state),
        initScript: initScript({ lang, signedIn, storage }), log,
    });
    browser.cdp.on('Runtime.exceptionThrown', (ev) => {
        errors.push(ev.exceptionDetails?.exception?.description ?? ev.exceptionDetails?.text ?? 'unknown exception');
    }, page.sessionId);
    page.errors = errors;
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
            const page = await newPage(browser, vite, { lang, signedIn: !!journey.signedIn, storage: typeof journey.storage === 'function' ? journey.storage(lang) : journey.storage, viewport: journey.viewport, log });
            let n = 0;
            const shot = async (label) => {
                const file = `${String(++n).padStart(2, '0')}-${slugify(label) || 'step'}.png`;
                try { writeFileSync(path.join(dir, file), await page.screenshot()); } catch { return null; }
                return file;
            };
            const ctx = {
                page, lang, base: vite.base, sleep, DEMO_SLUG, DEMO_NAME,
                url: (p) => vite.base + langPath(lang, p),
                /** 使用者動作：執行、截圖、記錄 */
                async act(label, fn) {
                    await fn();
                    steps.push({ kind: 'act', label, screenshot: await shot(label) });
                    console.log(`    · ${label}`);
                },
                /** 可觀察結果：等到頁面內的 predicate 回傳真值（回傳值會寫進報告） */
                async expect(label, fn, { args = [], timeout = 20_000 } = {}) {
                    let value;
                    try {
                        value = await page.waitFor(fn, { args, timeout, label });
                    } catch (e) {
                        steps.push({ kind: 'expect', label, ok: false, error: e.message, screenshot: await shot(`FAILED-${label}`) });
                        throw new Error(`預期不成立：${label} — ${e.message}`);
                    }
                    steps.push({ kind: 'expect', label, ok: true, observed: value, screenshot: await shot(label) });
                    console.log(`    ✓ ${label}${value === true ? '' : ` → ${JSON.stringify(value).slice(0, 140)}`}`);
                    return value;
                },
            };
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
                journey: id, feature: journey.feature, desc: journey.desc, ok, error, lang,
                version: pkgVersion, commit: gitHead(), dirtyFiles: gitDirty(), base: vite.base,
                finalUrl, title, steps, pageErrors: page.errors, blockedRequests: [...new Set(page.blocked)], harnessLog: logLines,
                finishedAt: new Date().toISOString(),
            };
            writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
            await page.close();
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
