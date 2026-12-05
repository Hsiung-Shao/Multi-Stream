// 清單分頁的切片與頁碼格
import { describe, it, expect } from 'vitest';
import { pageSlots, paginate } from '../../../src/features/songs/lib/pagination';

const items = Array.from({ length: 65 }, (_, i) => i);

describe('paginate', () => {
    it('依頁碼切片並回報總頁數', () => {
        expect(paginate(items, 1, 30)).toEqual({ page: 1, pageCount: 3, items: items.slice(0, 30) });
        expect(paginate(items, 3, 30)).toEqual({ page: 3, pageCount: 3, items: [60, 61, 62, 63, 64] });
    });

    it('超出範圍的頁碼夾回有效值；空清單算 1 頁', () => {
        expect(paginate(items, 99, 30).page).toBe(3);
        expect(paginate(items, 0, 30).page).toBe(1);
        expect(paginate(items, Number.NaN, 30).page).toBe(1);
        expect(paginate([], 2, 30)).toEqual({ page: 1, pageCount: 1, items: [] });
    });
});

describe('pageSlots', () => {
    it('7 頁以內全列', () => {
        expect(pageSlots(1, 1)).toEqual([1]);
        expect(pageSlots(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    it('超過 7 頁固定 7 格，目前頁一定在裡面', () => {
        expect(pageSlots(1, 30)).toEqual([1, 2, 3, 4, 5, null, 30]);
        expect(pageSlots(15, 30)).toEqual([1, null, 14, 15, 16, null, 30]);
        expect(pageSlots(30, 30)).toEqual([1, null, 26, 27, 28, 29, 30]);
        for (let page = 1; page <= 30; page += 1) {
            expect(pageSlots(page, 30)).toHaveLength(7);
            expect(pageSlots(page, 30)).toContain(page);
        }
    });
});
