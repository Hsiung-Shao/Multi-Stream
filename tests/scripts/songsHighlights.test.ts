import { describe, expect, it } from 'vitest';
// @ts-expect-error 腳本是 .mjs，沒有型別宣告
import { buildSongHighlights } from '../../scripts/songs/highlights-lib.mjs';
import data from '../../src/data/songs-highlights.json';

type Seg = [string, number, number, string, string | null, number, number | null, string | null, [string | null, string][]];
const seg = (code: string, songId: number | null, performers: [string | null, string][] = []): Seg =>
    [code, 0, 10, 't', null, 0, songId, null, performers];

const catalog = [
    { v: 'aaaaaaaaaaa', k: 'stream', vt: { i: 'A', n: '甲' }, s: [seg('a1', 1), seg('a2', 1), seg('a3', 2, [['B', '乙'], [null, '路人']])] },
    { v: 'bbbbbbbbbbb', k: 'stream', vt: { i: 'B', n: '乙' }, s: [seg('b1', 1), seg('b2', 99)] },
    { v: 'ccccccccccc', k: 'single', vt: { i: 'C', n: '丙' }, s: [seg('c1', 2)] },
    { songs: [[1, '歌一', '原唱一'], [2, '歌二', null]] },
];

describe('buildSongHighlights', () => {
    const out = buildSongHighlights(catalog, { generatedAt: '2026-12-11' });

    it('總數：歌回／單曲分開算，片段全算，實況主含有 id 的合唱者', () => {
        expect(out.totals).toEqual({ streams: 2, singles: 1, segments: 6, songs: 2, vtubers: 3 });
    });

    it('歌曲排行：同一人唱多次只算一人，合唱者算進演唱人數；沒對到字典的 song_id 不進排行', () => {
        expect(out.topSongs).toEqual([
            { title: '歌二', artist: null, singers: 3, performances: 2 },
            { title: '歌一', artist: '原唱一', singers: 2, performances: 3 },
        ]);
    });

    it('實況主排行：依片段數，同數時影片多的在前', () => {
        expect(out.topSingers.map((s: { name: string }) => s.name)).toEqual(['乙', '甲', '丙']);
        expect(out.topSingers[0]).toEqual({ name: '乙', songs: 3, videos: 2 });
    });

    it('不是目錄格式時直接報錯，不寫出空資料', () => {
        expect(() => buildSongHighlights({}, { generatedAt: 'x' })).toThrow();
        expect(() => buildSongHighlights([{ v: 'x' }], { generatedAt: 'x' })).toThrow();
    });
});

describe('src/data/songs-highlights.json', () => {
    it('格式與排行長度', () => {
        expect(data.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(data.topSongs.length).toBeGreaterThan(0);
        expect(data.topSongs.length).toBeLessThanOrEqual(30);
        expect(data.topSingers.length).toBeLessThanOrEqual(10);
        for (const s of data.topSongs) expect(s.singers).toBeGreaterThan(0);
    });
});
