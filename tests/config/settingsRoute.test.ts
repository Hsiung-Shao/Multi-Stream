// 設定頁路由：網址對照、不預渲染、noindex（只依介面規格撰寫）
import { describe, it, expect } from 'vitest';
import { pathToPage, pageToPath } from '../../src/config/routes';
import { PRERENDER_ROUTES } from '../../src/entry-server';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { ROUTE_META } from '../../functions/lib/seo-meta.js';

// 'settings' 尚未進 PageType 時避免型別擋住，執行期才是要驗的
const toPage = (p: string) => pathToPage(p) as string;
const toPath = (...a: unknown[]) => (pageToPath as (...x: unknown[]) => string | null)(...a);

describe('設定頁路由', () => {
    it('S1 /settings 與 /zh-TW/settings 都對到 settings 頁', () => {
        expect(toPage('/settings')).toBe('settings');
        expect(toPage('/zh-TW/settings')).toBe('settings');
    });

    it('S1 settings 頁轉回網址：英文 /settings、繁中 /zh-TW/settings', () => {
        expect(toPath('settings')).toBe('/settings');
        expect(toPath('settings', 'zh-TW')).toBe('/zh-TW/settings');
    });

    it('S2 /settings 不在預渲染清單（使用者專屬頁不烘成靜態檔）', () => {
        expect(PRERENDER_ROUTES).not.toContain('/settings');
    });

    it('S2 /settings 的 edge meta 標 noindex（個人設定頁不給搜尋引擎收）', () => {
        expect(ROUTE_META['/settings']).toBeTruthy();
        expect(ROUTE_META['/settings'].noindex).toBe(true);
    });
});

describe('登入頁路由', () => {
    it('網址對照、不預渲染、noindex', () => {
        expect(toPage('/login')).toBe('login');
        expect(toPath('login', 'zh-TW')).toBe('/zh-TW/login');
        expect(PRERENDER_ROUTES).not.toContain('/login');
        expect(ROUTE_META['/login'].noindex).toBe(true);
    });
});
