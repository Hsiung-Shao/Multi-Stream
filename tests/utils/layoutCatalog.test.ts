// 動態島「布局清單」的預排版型：幾何不變量
import { describe, it, expect } from 'vitest';
import { LAYOUT_CATALOG, catalogPreset, orientationOf, presetsFor } from '../../src/utils/layoutCatalog';
import { MIN_CHAT_COLS, MIN_CHAT_ROWS, MIN_STREAM_CELLS } from '../../src/components/Canvas/sizeLimits';
import zhTW from '../../src/i18n/locales/zh-TW/common';
import en from '../../src/i18n/locales/en/common';

describe('layoutCatalog', () => {
    it('id 不重複', () => {
        expect(new Set(LAYOUT_CATALOG.map(p => p.id)).size).toBe(LAYOUT_CATALOG.length);
    });

    it.each(LAYOUT_CATALOG.map(p => [p.id, p] as const))('%s：填滿畫布、不重疊、尺寸不低於下限', (_id, p) => {
        const grid = Array.from({ length: 24 }, () => Array(24).fill(0));
        for (const r of [...p.streams, ...p.chats]) {
            expect([r.x, r.y, r.w, r.h].every(Number.isInteger)).toBe(true);
            expect(r.x + r.w).toBeLessThanOrEqual(24);
            expect(r.y + r.h).toBeLessThanOrEqual(24);
            for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid[y][x]++;
        }
        expect(grid.flat().every(n => n === 1)).toBe(true);
        expect(p.streams).toHaveLength(p.count);
        expect(p.streams.every(r => r.w >= MIN_STREAM_CELLS && r.h >= MIN_STREAM_CELLS)).toBe(true);
        expect(p.chats.every(r => r.w >= MIN_CHAT_COLS && r.h >= MIN_CHAT_ROWS)).toBe(true);
        expect(p.chats).toHaveLength({ v: 0, s: 1, m: 2, e: p.count }[p.mode]);
    });

    it('兩種螢幕方向都涵蓋：僅串流 1～6 與 7+、共用 2～6、每路各一個 1～6', () => {
        for (const o of ['L', 'P'] as const) {
            for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16]) expect(presetsFor(o, 'v', n).length, `${o}v${n}`).toBeGreaterThan(0);
            for (const n of [1, 2, 3, 4, 5, 6]) expect(presetsFor(o, 'e', n).length, `${o}e${n}`).toBeGreaterThan(0);
            for (const n of [2, 3, 4, 5, 6]) {
                expect(presetsFor(o, 's', n).length, `${o}s${n}`).toBeGreaterThan(0);
                expect(presetsFor(o, 'm', n).length).toBe(presetsFor(o, 's', n).length);
            }
        }
    });

    // 實測（1366×768）：原生聊天室少於 10 列看不到訊息，少於 4 欄工具列放不下
    it('橫式每路一聊的聊天格至少 10 列、4 欄', () => {
        for (const p of LAYOUT_CATALOG.filter(q => q.orientation === 'L' && q.mode === 'e')) {
            expect(p.chats.every(c => c.h >= 10 && c.w >= 4), p.id).toBe(true);
        }
    });

    // 實測（1080×1920）：180px 的原生聊天室頻道名稱看不到、一次只看得到一兩則訊息
    it('直式每路一聊的聊天格至少 6 欄', () => {
        for (const p of LAYOUT_CATALOG.filter(q => q.orientation === 'P' && q.mode === 'e')) {
            expect(p.chats.every(c => c.w >= 6), p.id).toBe(true);
        }
    });

    it('每個版型名稱在 en 與 zh-TW 都有翻譯', () => {
        for (const p of LAYOUT_CATALOG) {
            const key = `layout.preset_${p.nameKey}`;
            expect((en as Record<string, string>)[key], key).toBeTruthy();
            expect((zhTW as Record<string, string>)[key], key).toBeTruthy();
        }
    });

    it('catalogPreset／orientationOf', () => {
        expect(catalogPreset('LS3a')?.count).toBe(3);
        expect(catalogPreset('nope')).toBeUndefined();
        expect(orientationOf(16 / 9)).toBe('L');
        expect(orientationOf(1)).toBe('L');
        expect(orientationOf(9 / 16)).toBe('P');
    });
});
