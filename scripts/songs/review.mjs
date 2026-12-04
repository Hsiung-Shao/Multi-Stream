// 分類與寫入 SQL 的純函式。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const excludeExisting = (videos, existing) => videos.filter((v) => !existing.has(v.id));

const quote = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`;

/** 一個 DO 區塊：任一支失敗就整批不寫。標記避開內容，免得提前結束 */
export function buildInsertSql(items) {
    const body = items.map((i) => `  perform public.admin_save_song_video(null, ${quote(i.video)}, ${quote(i.segments)});`).join('\n');
    let tag = '$song_import$';
    for (let n = 1; body.includes(tag); n++) tag = `$song_import_${n}$`;
    return `do ${tag}\nbegin\n${body}\nend ${tag};`;
}

/** build.mjs 的結果 → 寫入項目；只留自動通過的歌，沒有歌的影片不寫 */
export const toItems = (result) =>
    result
        .filter((v) => v.status === 'ok' && v.vwhy.length === 0)
        .map((v) => ({
            video: { video_id: v.id, title: v.title, vtuber_id: v.vtuber, streamed_at: v.streamedAt, duration_seconds: v.duration, status: 'published' },
            segments: v.segs
                .filter((s) => s.why.length === 0)
                .map((s, i) => ({ start_seconds: s.start, end_seconds: s.end, title: s.title, original_artist: s.artist, position: i, version_note: s.note })),
        }))
        .filter((i) => i.segments.length > 0);

// 用法：node scripts/songs/review.mjs   讀 work/result.json，產出 work/import.sql（不連資料庫）
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const work = path.join(path.dirname(fileURLToPath(import.meta.url)), 'work');
    const items = toItems(JSON.parse(fs.readFileSync(path.join(work, 'result.json'), 'utf8')));
    fs.writeFileSync(path.join(work, 'import.sql'), buildInsertSql(items));
    console.log({ 影片: items.length, 歌: items.reduce((n, i) => n + i.segments.length, 0) });
}
