// 關於頁功能格（2026-12）：換成房間模式、合併聊天室、帳號同步、週表與歌回；開發者頁不再說「資料只留在瀏覽器」
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import zhTW from '../../src/i18n/locales/zh-TW/about';
import zhCN from '../../src/i18n/locales/zh-CN/about';
import en from '../../src/i18n/locales/en/about';
import ja from '../../src/i18n/locales/ja/about';
import ko from '../../src/i18n/locales/ko/about';

const LOCALES = { 'zh-TW': zhTW, 'zh-CN': zhCN, en, ja, ko } as Record<string, Record<string, string>>;
const page = fs.readFileSync(path.resolve(__dirname, '../../src/components/AboutPage.tsx'), 'utf8');
const used = [...page.matchAll(/about:(feature\d+)\.title/g)].map((m) => m[1]);

describe('關於頁功能格', () => {
    it('畫面用到的 feature key 五語都有標題與說明', () => {
        expect(used).toEqual(expect.arrayContaining(['feature14', 'feature15', 'feature16', 'feature17']));
        for (const [lng, dict] of Object.entries(LOCALES)) {
            for (const f of used) {
                expect(dict[`${f}.title`]?.trim(), `${lng} ${f}.title`).toBeTruthy();
                expect(dict[`${f}.description`]?.trim(), `${lng} ${f}.description`).toBeTruthy();
            }
        }
    });

    it('五語 key 集合一致', () => {
        const base = Object.keys(zhTW).sort();
        for (const [lng, dict] of Object.entries(LOCALES)) expect(Object.keys(dict).sort(), lng).toEqual(base);
    });

    it('開發者頁的「資料只留在瀏覽器」限定在不登入時', () => {
        expect(zhTW['creator.why']).toContain('不登入時，資料只留在你的瀏覽器');
        expect(en['creator.why']).not.toMatch(/account-less/);
    });
});
