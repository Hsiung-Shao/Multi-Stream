// 用歌名＋原唱查歌曲長度：YouTube 搜尋（yt-dlp，不下載）與 iTunes 日本區。原始候選全存檔，判斷規則離線套用。
// 用法：node scripts/songs/lengths.mjs <查詢清單.json>   清單＝[{ title, artist }]
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { classifyError } from './collect.mjs';

const run = promisify(execFile);
const CACHE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'work', 'lengths.jsonl');
const DELAY_MS = 3200; // iTunes 約每分鐘 20 次
const MAX_STREAK = 5;
const BAD_RE = /live|現場|演唱會|ライブ|伴奏|inst|off vocal|karaoke|カラオケ|ktv|\d ?hour|小時|合輯|medley|short|reaction|教學|tutorial|nightcore|speed|slowed|remix|piano|guitar cover|drum/i;
const MIN = 60;
const MAX = 480;

export const norm = (s) =>
    (s ?? '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, '');
export const songKey = (title, artist) => `${norm(title)}|${norm(artist)}`;

const median = (xs) => {
    const a = [...xs].sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length === 0 ? null : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/**
 * 原始候選 → 兩個獨立的長度估計（互相不看對方）。
 * yt：標題含歌名的影片（不含現場、伴奏等）片長中位數，至少 2 支。
 * itunes：曲名吻合的優先，否則第一筆；再取「有歌手相符」的優先。
 */
export function pickLengths(title, artist, { yt = [], it = [] }) {
    const t = norm(title);
    const a = norm(artist);
    const inRange = (d) => d >= MIN && d <= MAX;
    const ytHits = yt.filter((x) => inRange(x.d) && !BAD_RE.test(x.t.replace(title, '')) && norm(x.t).includes(t));
    const itOk = it.filter((x) => inRange(x.d) && !BAD_RE.test(x.t.replace(title, '')));
    const sameTitle = itOk.filter((x) => norm(x.t).includes(t));
    const sameArtist = sameTitle.filter((x) => a && (norm(x.a).includes(a) || a.includes(norm(x.a))));
    const itPick = sameArtist[0] ?? sameTitle[0] ?? (a ? itOk[0] : undefined);
    return {
        yt: ytHits.length >= 2 ? Math.round(median(ytHits.map((x) => x.d))) : null,
        itunes: itPick ? itPick.d : null,
        titleConfirmed: sameTitle.length > 0 && ytHits.length >= 2,
    };
}

export function loadCache() {
    const m = new Map();
    if (fs.existsSync(CACHE)) for (const l of fs.readFileSync(CACHE, 'utf8').split('\n')) if (l) ((x) => m.set(x.key, x))(JSON.parse(l));
    return m;
}

async function youtube(q) {
    const { stdout } = await run('yt-dlp', ['--flat-playlist', '-q', '--no-warnings', '--extractor-args', 'youtube:lang=zh-TW', '--print', '%(.{duration,title,channel})j', `ytsearch10:${q}`], {
        encoding: 'utf8',
        timeout: 60000,
        maxBuffer: 1 << 24,
    });
    return stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.duration).map((x) => ({ d: x.duration, t: x.title ?? '', c: x.channel }));
}

async function itunes(q) {
    const u = `https://itunes.apple.com/search?${new URLSearchParams({ term: q, country: 'JP', lang: 'ja_jp', entity: 'song', limit: '8' })}`;
    const res = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`itunes ${res.status}`);
    return (await res.json()).results.map((x) => ({ d: Math.round((x.trackTimeMillis ?? 0) / 1000), t: x.trackName ?? '', a: x.artistName ?? '' }));
}

async function main(file) {
    const cache = loadCache();
    const todo = new Map();
    for (const s of JSON.parse(fs.readFileSync(file, 'utf8'))) {
        const key = songKey(s.title, s.artist);
        if (!cache.has(key) && norm(s.title)) todo.set(key, s);
    }
    console.log('待查', todo.size);
    let streak = 0;
    for (const [key, s] of todo) {
        const t0 = Date.now();
        const q = [s.title, s.artist].filter(Boolean).join(' ');
        try {
            const [yt, it] = await Promise.all([youtube(q), itunes(q)]);
            fs.appendFileSync(CACHE, `${JSON.stringify({ key, title: s.title, artist: s.artist, yt, it })}\n`);
            streak = 0;
        } catch (e) {
            // 失敗不寫快取，重跑會再查
            console.log('失敗', q, String(e.message).slice(0, 120));
            if (classifyError(String(e.stderr ?? e.message)) === 'blocked') throw new Error('被限流，停止');
            if (++streak >= MAX_STREAK) throw new Error('連續失敗，停止');
            await new Promise((r) => setTimeout(r, 20000));
        }
        await new Promise((r) => setTimeout(r, Math.max(0, DELAY_MS - (Date.now() - t0))));
    }
    console.log('完成');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2]);
