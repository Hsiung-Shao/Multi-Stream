// 翻譯字串裡寫成 \\n 會在畫面上印出「\n」兩個字，而不是換行
import { expect, it } from 'vitest';

const modules = import.meta.glob('../../src/i18n/locales/*/*.ts', { eager: true }) as Record<string, Record<string, unknown>>;

const literals = (value: unknown, path: string): string[] => {
    if (typeof value === 'string') return /\\[nt]/.test(value) ? [path] : [];
    if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => literals(v, `${path} > ${k}`));
    return [];
};

it('五種語言的翻譯都沒有字面的跳脫字元', () => {
    expect(Object.keys(modules).length).toBeGreaterThan(20);
    expect(Object.entries(modules).flatMap(([file, m]) => literals(m, file))).toEqual([]);
});
