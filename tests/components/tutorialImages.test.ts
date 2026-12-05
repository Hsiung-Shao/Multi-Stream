// 教學截圖：在地化清單與實際檔案一致（不會引用到 404）、文章裡寫的寬高與原圖一致（防 CLS）、語言對應與退回規則
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { TUTORIAL_IMAGE_LOCALES } from '../../src/components/Tutorial/tutorialImageManifest';
import { TUTORIAL_IMAGE_LANGS, resolveTutorialImage, tutorialImageLang } from '../../src/components/Tutorial/tutorialImage';

const ROOT = path.resolve(__dirname, '../..');
const DIR = path.join(ROOT, 'public', 'docs', 'tutorial');

/** 讀 WebP 檔頭的寬高（VP8／VP8L／VP8X），不靠原生套件 */
function webpSize(file: string): [number, number] {
    const b = readFileSync(file);
    expect(b.toString('ascii', 0, 4)).toBe('RIFF');
    expect(b.toString('ascii', 8, 12)).toBe('WEBP');
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (chunk === 'VP8L') {
        const bits = b.readUInt32LE(21);
        return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
    }
    throw new Error(`unknown webp chunk ${chunk} in ${file}`);
}

describe('在地化截圖清單', () => {
    it('清單裡每個檔案都存在，寬高與檔案一致，而且根目錄有繁中原圖可退回', () => {
        for (const [file, langs] of Object.entries(TUTORIAL_IMAGE_LOCALES)) {
            expect(existsSync(path.join(DIR, file)), `繁中原圖 ${file}`).toBe(true);
            for (const [lang, size] of Object.entries(langs)) {
                const p = path.join(DIR, lang, file);
                expect(existsSync(p), p).toBe(true);
                expect(webpSize(p), p).toEqual([...size!]);
            }
        }
    });

    it('語言資料夾裡的每個檔案都在清單裡（漏登記＝永遠用不到）', () => {
        for (const lang of TUTORIAL_IMAGE_LANGS) {
            const dir = path.join(DIR, lang);
            if (!existsSync(dir)) continue;
            for (const f of readdirSync(dir)) {
                expect(TUTORIAL_IMAGE_LOCALES[f]?.[lang], `${lang}/${f} 不在 tutorialImageManifest`).toBeTruthy();
            }
        }
    });

    it('public/docs/tutorial 底下只有四個語言資料夾', () => {
        const dirs = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
        expect(dirs.every((d) => (TUTORIAL_IMAGE_LANGS as readonly string[]).includes(d))).toBe(true);
    });
});

describe('InstructionsPage 的 img() 寬高', () => {
    it('每張圖寫的寬高都等於繁中原圖的實際像素', () => {
        const src = readFileSync(path.join(ROOT, 'src', 'components', 'Pages', 'InstructionsPage.tsx'), 'utf8');
        const calls = [...src.matchAll(/img\('([\w.-]+\.webp)',\s*(\d+),\s*(\d+)/g)];
        expect(calls.length).toBeGreaterThan(40);
        for (const [, file, w, h] of calls) {
            const p = path.join(DIR, file);
            expect(existsSync(p), p).toBe(true);
            expect(webpSize(p), file).toEqual([Number(w), Number(h)]);
        }
    });
});

describe('tutorialImageLang', () => {
    it('繁中用原圖；其他四種語言各自對應；其他語言跟著介面退回英文', () => {
        expect(tutorialImageLang('zh-TW')).toBeNull();
        expect(tutorialImageLang(undefined)).toBeNull();
        expect(tutorialImageLang('en')).toBe('en');
        expect(tutorialImageLang('zh-CN')).toBe('zh-CN');
        expect(tutorialImageLang('ja')).toBe('ja');
        expect(tutorialImageLang('ja-JP')).toBe('ja');
        expect(tutorialImageLang('ko-KR')).toBe('ko');
        expect(tutorialImageLang('en-US')).toBe('en');
        expect(tutorialImageLang('zh-HK')).toBe('en');
        expect(tutorialImageLang('fr')).toBe('en');
    });
});

describe('resolveTutorialImage', () => {
    const file = Object.keys(TUTORIAL_IMAGE_LOCALES)[0];

    it('有在地化版本：換成 /docs/tutorial/<lang>/ 並用該檔的寬高', () => {
        const lang = TUTORIAL_IMAGE_LANGS.find((l) => TUTORIAL_IMAGE_LOCALES[file]?.[l])!;
        const [w, h] = TUTORIAL_IMAGE_LOCALES[file][lang]!;
        expect(resolveTutorialImage(file, 1, 1, lang)).toEqual({ src: `/docs/tutorial/${lang}/${file}`, w, h });
    });

    it('沒有在地化版本或繁中：用根目錄原圖與傳入的寬高', () => {
        expect(resolveTutorialImage(file, 10, 20, null)).toEqual({ src: `/docs/tutorial/${file}`, w: 10, h: 20 });
        expect(resolveTutorialImage('not-localized.webp', 10, 20, 'ja')).toEqual({ src: '/docs/tutorial/not-localized.webp', w: 10, h: 20 });
    });
});
