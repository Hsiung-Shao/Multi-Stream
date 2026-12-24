import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const publicDir = resolve(__dirname, '../../public');

describe('Cloudflare Pages 的 404.html', () => {
    // Pages 找不到檔案時往上層找最近的 404.html：找到就回 404＋no-store，找不到就回 200＋首頁 HTML。
    // - 少了 assets/404.html：換版途中的 JS 會被存成首頁 HTML 一年（頁面全黑，重新整理也不會好）
    // - 多了根目錄的 404.html：SPA fallback 會整個關掉
    it('只有 assets/404.html 這一個', () => {
        const found = readdirSync(publicDir, { recursive: true, encoding: 'utf8' })
            .map((f) => f.replace(/\\/g, '/'))
            .filter((f) => /(^|\/)404\.html$/.test(f));
        expect(found).toEqual(['assets/404.html']);
    });
});
