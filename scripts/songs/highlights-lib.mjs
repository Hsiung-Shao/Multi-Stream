/**
 * 歌回清單排行快照的統計（純函式）：輸入 /api/songs/catalog 的原始 JSON，輸出 src/data/songs-highlights.json 的內容。
 * 目錄格式見 functions/api/songs/catalog.js：影片陣列＋尾端歌曲字典 { songs: [[id, 歌名, 原唱|null]] }；
 * 片段 [code, start, end, 歌名, 原唱, 本站播放, song_id, 版本備註, [[vtuber_id|null, 名字]]]。
 *
 * 口徑：
 * - 「唱過」＝該片段所在影片的實況主，加上片段標記的合唱者（有 vtuber_id 的才算，避免同名不同人）。
 * - 歌曲以 song_id 歸併（同一首歌的不同寫法已由社群對到同一個 id）；沒有對到 id 的片段只算進總數，不進排行。
 * - 排行同分時依演唱次數、再依歌名排序，結果穩定（同一份目錄重跑結果一樣）。
 */

export const TOP_SONGS = 30;
export const TOP_SINGERS = 10;

/** @param {unknown} raw @param {{ generatedAt: string }} opts */
export function buildSongHighlights(raw, { generatedAt }) {
    if (!Array.isArray(raw) || raw.length === 0) throw new Error('catalog: not a non-empty array');
    const dictRow = raw[raw.length - 1];
    if (!dictRow || !Array.isArray(dictRow.songs)) throw new Error('catalog: missing song dictionary');
    /** @type {Map<number, { title: string, artist: string | null }>} */
    const dict = new Map();
    for (const row of dictRow.songs) {
        if (!Array.isArray(row)) continue;
        const [id, title, artist] = row;
        if (Number.isSafeInteger(id) && id > 0 && typeof title === 'string' && title.trim() && !dict.has(id)) {
            dict.set(id, { title: title.trim(), artist: typeof artist === 'string' && artist.trim() ? artist.trim() : null });
        }
    }

    let streams = 0;
    let singles = 0;
    let segments = 0;
    const vtubers = new Set();
    /** @type {Map<number, { singers: Set<string>, performances: number }>} */
    const bySong = new Map();
    /** @type {Map<string, { name: string, songs: number, videos: Set<string> }>} */
    const bySinger = new Map();

    for (const video of raw) {
        if (!video || typeof video.v !== 'string' || !Array.isArray(video.s)) continue;
        if (video.k === 'single') singles++; else streams++;
        const host = video.vt && typeof video.vt.i === 'string' && video.vt.i ? { id: video.vt.i, name: String(video.vt.n ?? '').trim() } : null;
        for (const seg of video.s) {
            if (!Array.isArray(seg) || typeof seg[0] !== 'string') continue;
            segments++;
            /** @type {Map<string, string>} */
            const singers = new Map();
            if (host) singers.set(host.id, host.name);
            if (Array.isArray(seg[8])) {
                for (const p of seg[8]) {
                    if (Array.isArray(p) && typeof p[0] === 'string' && p[0] && typeof p[1] === 'string' && p[1].trim()) singers.set(p[0], p[1].trim());
                }
            }
            for (const [id, name] of singers) {
                vtubers.add(id);
                const s = bySinger.get(id) ?? { name, songs: 0, videos: new Set() };
                if (!s.name && name) s.name = name;
                s.songs++;
                s.videos.add(video.v);
                bySinger.set(id, s);
            }
            const songId = seg[6];
            if (Number.isSafeInteger(songId) && dict.has(songId)) {
                const e = bySong.get(songId) ?? { singers: new Set(), performances: 0 };
                e.performances++;
                for (const id of singers.keys()) e.singers.add(id);
                bySong.set(songId, e);
            }
        }
    }

    const topSongs = [...bySong]
        .map(([id, e]) => ({ ...dict.get(id), singers: e.singers.size, performances: e.performances }))
        .sort((a, b) => b.singers - a.singers || b.performances - a.performances || a.title.localeCompare(b.title))
        .slice(0, TOP_SONGS);
    const topSingers = [...bySinger.values()]
        .filter((s) => s.name)
        .map((s) => ({ name: s.name, songs: s.songs, videos: s.videos.size }))
        .sort((a, b) => b.songs - a.songs || b.videos - a.videos || a.name.localeCompare(b.name))
        .slice(0, TOP_SINGERS);

    return {
        generatedAt,
        totals: { streams, singles, segments, songs: bySong.size, vtubers: vtubers.size },
        topSongs,
        topSingers,
    };
}
