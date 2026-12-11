// 資料報告系列（出道趨勢、訂閱成長、索引頁）：路由、快照自洽、edge meta、預渲染、sitemap 一次鎖住。
import { describe, it, expect, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PAGE_PATHS, pathToPage, pageToPath } from '../../src/config/routes';
import { REPORTS } from '../../src/config/reports';
import debut from '../../src/data/reports/debut-trends-2026-11.json';
import growth from '../../src/data/reports/subscriber-growth-2026-11.json';
import { render } from '../../src/entry-server';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { ROUTE_META } from '../../functions/lib/seo-meta.js';

const DEBUT = '/reports/taiwan-vtuber-debut-trends';
const GROWTH = '/reports/taiwan-vtuber-subscriber-growth';
const STREAM_HOURS = '/reports/taiwan-vtuber-streaming-hours';
const INDEX = '/reports';
const rootDir = resolve(__dirname, '../..');
const SITE = 'https://multistreaming.org';
const sum = (a: number[]) => a.reduce((s, n) => s + n, 0);
const h1Of = (html: string) => (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '').replace(/<[^>]+>/g, '').trim();

type Meta = { title: string; description: string };
const meta = ROUTE_META as Record<string, { type?: string; noindex?: boolean; 'zh-TW': Meta; en: Meta }>;

describe('出道趨勢報告', () => {
    it('D1 出道報告網址雙向互轉（英文與 /zh-TW）', () => {
        expect((PAGE_PATHS as Record<string, string>).reportDebutTrends).toBe(DEBUT);
        expect(pathToPage(DEBUT)).toBe('reportDebutTrends');
        expect(pathToPage(`/zh-TW${DEBUT}`)).toBe('reportDebutTrends');
        expect(pageToPath('reportDebutTrends' as never, 'en')).toBe(DEBUT);
        expect(pageToPath('reportDebutTrends' as never, 'zh-TW')).toBe(`/zh-TW${DEBUT}`);
    });

    it('D2 出道快照自洽：各分佈加總與上限皆對得上', () => {
        expect(sum(debut.byYear.map((r) => r.debuts))).toBe(debut.withDebutDate);
        expect(debut.byMonth).toHaveLength(12);
        expect(debut.byDow).toHaveLength(7);
        expect(sum(debut.byDow)).toBe(debut.withDebutDate);
        for (const r of debut.byYear) {
            expect(r.corporate).toBeLessThanOrEqual(r.debuts);
            expect(r.graduated).toBeLessThanOrEqual(r.debuts);
            expect(r.live30).toBeLessThanOrEqual(r.debuts);
        }
        expect(sum(Object.values(debut.platforms))).toBe(debut.totalVtubers);
        expect(sum(Object.values(debut.activity))).toBe(debut.totalVtubers);
    });
});

describe('訂閱成長報告', () => {
    it('G1 成長報告網址雙向互轉（英文與 /zh-TW）', () => {
        expect((PAGE_PATHS as Record<string, string>).reportSubscriberGrowth).toBe(GROWTH);
        expect(pathToPage(GROWTH)).toBe('reportSubscriberGrowth');
        expect(pathToPage(`/zh-TW${GROWTH}`)).toBe('reportSubscriberGrowth');
        expect(pageToPath('reportSubscriberGrowth' as never, 'en')).toBe(GROWTH);
        expect(pageToPath('reportSubscriberGrowth' as never, 'zh-TW')).toBe(`/zh-TW${GROWTH}`);
    });

    it('G2 成長快照自洽：每組 up+flat+down＝channels，且各切法加總回 all', () => {
        type G = { channels: number; up: number; flat: number; down: number };
        const closed = (g: G) => g.up + g.flat + g.down;
        const all = growth.all as G;
        const tw = growth.byPlatform.twitch as G;
        const yt = growth.byPlatform.youtube as G;
        const groups: G[] = [
            all, tw, yt,
            ...growth.byTier.twitch, ...growth.byTier.youtube,
            ...growth.byActivity,
            growth.bySegment.corporate, growth.bySegment.independent,
        ];
        for (const g of groups) expect(closed(g)).toBe(g.channels);

        expect(tw.channels + yt.channels).toBe(all.channels);
        expect(growth.byTier.twitch).toHaveLength(4);
        expect(growth.byTier.youtube).toHaveLength(4);
        expect(sum(growth.byTier.twitch.map((g) => g.channels))).toBe(tw.channels);
        expect(sum(growth.byTier.youtube.map((g) => g.channels))).toBe(yt.channels);
        expect(growth.byActivity).toHaveLength(4);
        expect(sum(growth.byActivity.map((g) => g.channels))).toBe(all.channels);
        expect(growth.bySegment.corporate.channels + growth.bySegment.independent.channels).toBe(all.channels);
    });
});

describe('報告系列：edge meta', () => {
    it('X1 三篇報告與索引頁都是可索引、兩語標題含 VTuber', () => {
        for (const route of [STREAM_HOURS, DEBUT, GROWTH]) {
            const m = meta[route];
            expect(m, route).toBeDefined();
            expect(m?.type, route).toBe('article');
            expect(m?.noindex, route).not.toBe(true);
            expect(m?.en.title, route).toMatch(/VTuber/);
            expect(m?.['zh-TW'].title, route).toMatch(/VTuber/);
        }
        expect(meta[INDEX]).toBeDefined();
        expect(meta[INDEX]?.noindex).not.toBe(true);
    });
});

describe('報告系列：預渲染', () => {
    it('X2 兩篇新報告兩語都有獨立 h1、真實數字千分位與表格', async () => {
        const home = h1Of(await render('/', 'en'));
        const cases = [
            { route: DEBUT, total: debut.withDebutDate.toLocaleString('en-US') },
            { route: GROWTH, total: growth.all.channels.toLocaleString('en-US') },
        ];
        for (const { route, total } of cases) {
            for (const lang of ['en', 'zh-TW'] as const) {
                const html = await render(route, lang);
                const h1 = h1Of(html);
                expect(h1, `${route} ${lang} h1`).not.toBe('');
                expect(h1, `${route} ${lang} h1 不得同首頁`).not.toBe(home);
                expect(html, `${route} ${lang} 總數`).toContain(total);
                expect(html, `${route} ${lang} 表格`).toContain('<table');
            }
        }
    }, 60_000);

    it('X3 索引頁兩語都列出全部報告連結', async () => {
        expect(REPORTS.length).toBeGreaterThanOrEqual(3);
        const pages = (REPORTS as Array<{ page: string }>).map((r) => r.page);
        for (const p of ['reportStreamHours', 'reportDebutTrends', 'reportSubscriberGrowth']) {
            expect(pages).toContain(p);
        }
        for (const lang of ['en', 'zh-TW'] as const) {
            const html = await render(INDEX, lang);
            for (const r of REPORTS as Array<{ page: string }>) {
                const href = pageToPath(r.page as never, lang);
                expect(html, `${lang} 缺 ${href}`).toContain(`href="${href}"`);
            }
        }
    }, 60_000);
});

describe('報告系列：sitemap', () => {
    let xml = '';
    beforeAll(() => {
        execSync('node scripts/generate-sitemap.js', { cwd: rootDir, stdio: 'ignore' });
        xml = readFileSync(resolve(rootDir, 'sitemap.xml'), 'utf8');
    }, 60_000);

    it('X4 索引頁與三篇報告的英文與 /zh-TW 共 8 筆網址都在 sitemap', () => {
        const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
        for (const route of [INDEX, STREAM_HOURS, DEBUT, GROWTH]) {
            expect(locs).toContain(`${SITE}${route}`);
            expect(locs).toContain(`${SITE}/zh-TW${route}`);
        }
    });
});
