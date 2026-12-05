// 教學截圖擷取：可重跑、零新依賴（Node 內建 WebSocket 走 CDP ＋ 本機已有的 Chromium ＋ repo 已有的 sharp）。
//
// 用法：
//   node scripts/capture-tutorial.mjs                       # 全部畫面 × 五種語言
//   node scripts/capture-tutorial.mjs --lang=en,ja          # 只拍指定語言
//   node scripts/capture-tutorial.mjs --only=login-page     # 只拍指定畫面（逗號分隔）
//   node scripts/capture-tutorial.mjs --list                # 列出所有畫面
//   node scripts/capture-tutorial.mjs --probe=/zh-TW/login  # 偵錯：開一頁、截圖到暫存資料夾、列出被擋的請求
//   選項：--out=<暫存資料夾>（原始 PNG）、--dry（不寫進 public/）
//
// 輸出：繁中 → public/docs/tutorial/<name>.webp；其他語言 → public/docs/tutorial/<lang>/<name>.webp
//      （寬度上限 1600、webp quality 82），最後重新產生 src/components/Tutorial/tutorialImageManifest.ts。
//
// 怎麼做到不碰真實資料（細節見 capture-tutorial-lib.mjs、capture-tutorial-mocks.mjs 檔頭）：
//   - 自己挑空 port 啟動 vite dev server，結束時關掉；Chromium 用暫時的 user-data-dir
//   - CDP Fetch 攔截每一個請求：/api/*、Supabase（假網址 .invalid）、Twitch 播放器／聊天室都回假資料；
//     其他第三方（分析、廣告、同意管理）一律擋掉，因此不會出現同意視窗，也不會有任何請求送到正式後端
//   - 登入狀態用假 session（localStorage）＋假 /auth/v1/user 做出來，不開任何第三方登入頁
//   - Cookie 同意預設為「拒絕非必要」（cookie_consent=rejected）
//
// 每張圖產出後都要人工看過（寧可少幾張，也不要放錯畫面）。

import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { freePort, startVite, stopProcess, launchChromium, openPage, drawMarks, clearMarks, sleep } from './capture-tutorial-lib.mjs';
import { createRouter, fakeSession, FAKE_SESSION_KEY, DEMO_SLUG } from './capture-tutorial-mocks.mjs';
import { SHOTS } from './capture-tutorial-shots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'docs', 'tutorial');
const MANIFEST = path.join(ROOT, 'src', 'components', 'Tutorial', 'tutorialImageManifest.ts');
export const LANGS = ['zh-TW', 'en', 'zh-CN', 'ja', 'ko'];
/** 在地化版本的語言（繁中是根目錄的原版） */
export const LOCALIZED_LANGS = ['en', 'zh-CN', 'ja', 'ko'];
const MAX_WIDTH = 1600;
const QUALITY = 82;

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    return m ? [m[1], m[2] ?? true] : [a, true];
}));

const pkgVersion = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

/**
 * 每個分頁載入前執行：把 localStorage 設成「拍照用的乾淨狀態」。
 * 只在本機 dev server 的 origin 動作（iframe 裡的假第三方頁面不碰）。
 */
function initScript({ lang, signedIn, storage = {} }) {
    const seed = {
        app_version: pkgVersion,
        cookie_consent: 'rejected',
        canvas_tour_done: '1',
        canvas_tour_intro_done: '1',
        ...(lang === 'zh-TW' ? {} : { i18nextLng: lang }),
        ...(signedIn ? { [FAKE_SESSION_KEY]: JSON.stringify(fakeSession(lang)) } : {}),
        ...storage,
    };
    return `(() => {
        if (location.hostname !== '127.0.0.1') return;
        if (sessionStorage.getItem('__tut_seeded')) return;
        sessionStorage.setItem('__tut_seeded', '1');
        localStorage.clear();
        const seed = ${JSON.stringify(seed)};
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    })();`;
}

/** 語言 → 網址前綴（只有繁中有 /zh-TW；其他語言靠 localStorage 的 i18nextLng） */
export const langPath = (lang, p) => (lang === 'zh-TW' ? (p === '/' ? '/zh-TW' : `/zh-TW${p}`) : p);

async function toWebp(png, { crop, width } = {}) {
    let img = sharp(png);
    if (crop) img = img.extract({ left: Math.round(crop.x), top: Math.round(crop.y), width: Math.round(crop.w), height: Math.round(crop.h) });
    const meta = await sharp(png).metadata();
    const w = width ?? Math.min(MAX_WIDTH, crop ? Math.round(crop.w) : meta.width);
    return img.resize({ width: Math.min(w, MAX_WIDTH), withoutEnlargement: true }).webp({ quality: QUALITY }).toBuffer({ resolveWithObject: true });
}

function outPath(lang, name) {
    return lang === 'zh-TW' ? path.join(OUT_DIR, `${name}.webp`) : path.join(OUT_DIR, lang, `${name}.webp`);
}

/** 依 public/docs/tutorial/<lang>/ 的實際檔案重寫清單（寬高讀檔，單一事實來源是檔案本身） */
export async function writeManifest() {
    const entries = {};
    for (const lang of LOCALIZED_LANGS) {
        const dir = path.join(OUT_DIR, lang);
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir).filter((x) => x.endsWith('.webp')).sort()) {
            const meta = await sharp(path.join(dir, f)).metadata();
            (entries[f] ??= {})[lang] = [meta.width, meta.height];
        }
    }
    const lines = Object.keys(entries).sort().map((f) => {
        const langs = LOCALIZED_LANGS.filter((l) => entries[f][l]).map((l) => `'${l}': [${entries[f][l].join(', ')}]`).join(', ');
        return `    '${f}': { ${langs} },`;
    });
    const src = [
        '// 由 scripts/capture-tutorial.mjs 產生，請勿手改（重跑腳本會覆寫）。',
        '// 教學截圖的在地化版本：public/docs/tutorial/<lang>/<檔名> 實際存在的檔案與其寬高。',
        '// 不在清單裡的語言一律退回根目錄的繁中原圖；tests/components/tutorialImages.test.ts 會比對清單與實際檔案。',
        "import type { TutorialImageLang } from './tutorialImage';",
        '',
        'export const TUTORIAL_IMAGE_LOCALES: Readonly<Record<string, Partial<Record<TutorialImageLang, readonly [number, number]>>>> = {',
        ...lines,
        '};',
        '',
    ].join('\r\n');
    mkdirSync(path.dirname(MANIFEST), { recursive: true });
    writeFileSync(MANIFEST, src);
    console.log(`manifest：${Object.keys(entries).length} 個檔名`);
}

async function main() {
    if (args.list) {
        SHOTS.forEach((s) => console.log(`${s.name.padEnd(28)} ${s.langs ? s.langs.join(',') : 'all'}  ${s.desc ?? ''}`));
        return;
    }
    if (args.manifest) { await writeManifest(); return; }
    const scratch = args.out ? path.resolve(String(args.out)) : path.join(os.tmpdir(), 'capture-tutorial');
    mkdirSync(scratch, { recursive: true });
    const port = await freePort();
    console.log(`啟動 vite（port ${port}）…`);
    const vite = await startVite(ROOT, port);
    let browser;
    const failures = [];
    try {
        browser = await launchChromium(scratch);
        const log = (m) => console.log(`  · ${m}`);

        if (args.probe) {
            const lang = String(args.lang ?? 'zh-TW');
            const state = { lang, base: vite.base, log };
            const page = await openPage(browser.cdp, {
                width: Number(args.w ?? 1440), height: Number(args.h ?? 900), route: createRouter(state),
                initScript: initScript({ lang, signedIn: !!args.signedIn }), log,
            });
            await page.goto(vite.base + String(args.probe), { waitMs: Number(args.wait ?? 4000) });
            const png = await page.screenshot();
            const file = path.join(scratch, `probe-${lang}.png`);
            writeFileSync(file, png);
            console.log(`截圖：${file}`);
            console.log('被擋的請求：');
            [...new Set(page.blocked)].forEach((b) => console.log(`  ${b}`));
            await page.close();
            return;
        }

        const onlyNames = args.only ? String(args.only).split(',') : null;
        const langs = args.lang ? String(args.lang).split(',') : LANGS;
        const shots = SHOTS.filter((s) => !onlyNames || onlyNames.includes(s.name));
        for (const shot of shots) {
            for (const lang of langs) {
                if (shot.langs && !shot.langs.includes(lang)) continue;
                const state = { lang, base: vite.base, log, embedUsageSites: shot.embedUsageSites, cloudFavorites: shot.cloudFavorites };
                const viewport = shot.viewport ?? { width: 1440, height: 900 };
                const page = await openPage(browser.cdp, {
                    width: viewport.width, height: viewport.height, route: createRouter(state),
                    initScript: initScript({ lang, signedIn: !!shot.signedIn, storage: typeof shot.storage === 'function' ? shot.storage(lang) : shot.storage }),
                    log,
                });
                try {
                    const ctx = { page, lang, base: vite.base, url: (p) => vite.base + langPath(lang, p), drawMarks, clearMarks, sleep, slug: DEMO_SLUG };
                    const result = await shot.run(ctx);
                    const png = await page.screenshot(result?.clip);
                    writeFileSync(path.join(scratch, `${shot.name}.${lang}.png`), png);
                    const { data, info } = await toWebp(png, { crop: result?.crop, width: shot.width });
                    writeFileSync(path.join(scratch, `${shot.name}.${lang}.webp`), data);
                    if (!args.dry) {
                        const out = outPath(lang, shot.name);
                        mkdirSync(path.dirname(out), { recursive: true });
                        writeFileSync(out, data);
                    }
                    console.log(`✓ ${shot.name} [${lang}] ${info.width}×${info.height} ${Math.round(info.size / 1024)} KB`);
                } catch (e) {
                    failures.push(`${shot.name} [${lang}]: ${e.message}`);
                    console.log(`✗ ${shot.name} [${lang}] ${e.message}`);
                    try { writeFileSync(path.join(scratch, `FAILED-${shot.name}.${lang}.png`), await page.screenshot()); } catch { /* 頁面已壞 */ }
                } finally {
                    await page.close();
                }
            }
        }
        if (!args.dry) await writeManifest();
    } finally {
        await browser?.close();
        stopProcess(vite.child);
    }
    if (failures.length) {
        console.log(`\n${failures.length} 張失敗：`);
        failures.forEach((f) => console.log(`  ${f}`));
        process.exitCode = 1;
    }
}

main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
