// 歌回蒐集第 2～3 步：留言 → 歌單 → 每首的結束時間 → 分成 auto（自動通過）／review（拿不準）。
// 用法：node scripts/songs/build.mjs   產出 work/queries.json（待查長度）、work/result.json、work/summary 於畫面
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { artistKey, cleanRow, fixOrder, fixOrderByEvidence, orderVerdict, pickSetlist, resolveEnd } from './setlist.mjs';
import { loadCache, norm, pickLengths, songKey } from './lengths.mjs';
import { excludeExisting } from './review.mjs';
import { loadRoster } from './collect.mjs';

const WORK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'work');
const read = (f) => JSON.parse(fs.readFileSync(path.join(WORK, f), 'utf8'));
const write = (f, v) => fs.writeFileSync(path.join(WORK, f), JSON.stringify(v, null, 1));
const MIN_SECONDS = 60;
const MAX_SECONDS = 480;
/** 離下一首太近，多半是重唱或聊天補充 */
const MIN_GAP = 45;
const MIN_MIXED = 5;
const JUNK_RE = /^(雜|雜談|重來|again|再唱一段|講歌詞|片頭|片尾|即興|大吉)$|開始|開門|降落|廣告|公告|感謝|留言|笑死|可愛$|募資|介紹$/i;

const roster = new Map(loadRoster().map((v) => [v.yt, v]));
const catalog = read('catalog.json').filter((x) => x.v);
const catalogLength = new Map();
const knownTitles = new Set();
for (const v of catalog)
    for (const [, s, e, title, artist] of v.s) {
        knownTitles.add(norm(title));
        // 同曲長度只信單曲影片以外的片段（單曲含片頭片尾）；目前歌回太少，留給之後擴充
        if (v.k !== 'single' && artist) catalogLength.set(songKey(title, artist), e - s);
    }

const files = fs.readdirSync(path.join(WORK, 'comments')).map((f) => read(`comments/${f}`)).filter((j) => !j.unavailable);
const videos = excludeExisting(files, new Set(read('existing.json'))).map((j) => {
    const picked = pickSetlist([{ text: j.description ?? '', author: '說明欄' }, ...j.comments], j.duration);
    return { j, picked, rows: picked.rows.map(cleanRow).sort((a, b) => a.start - b.start) };
});

// 歌手名單：至少出現在兩份歌單的右欄，且右欄次數多於左欄
const counts = new Map();
for (const { rows } of videos) {
    const bump = (k, i) => k && counts.set(k, counts.get(k) ?? [0, 0]) && counts.get(k)[i]++;
    for (const k of new Set(rows.map((r) => artistKey(r.artist)))) bump(k, 1);
    for (const k of new Set(rows.filter((r) => r.artist).map((r) => artistKey(r.title)))) bump(k, 0);
}
const artists = new Set([...counts].filter(([, [l, r]]) => r >= 2 && r > l).map(([k]) => k));
// 對調前後的歌名歌手算同一筆查詢
const cache = loadCache();
const lookup = (r) => cache.get(songKey(r.title, r.artist)) ?? cache.get(songKey(r.artist, r.title));
for (const v of videos) v.rows = fixOrderByEvidence(fixOrder(v.rows, artists), (r) => orderVerdict(r, lookup(r)?.it));

for (const v of videos) if (v.picked.confident) for (const r of v.rows) if (r.artist) knownTitles.add(norm(r.title));

const queries = new Map();
const result = [];
for (const { j, picked, rows } of videos) {
    const known = rows.filter((r) => knownTitles.has(norm(r.title))).length;
    // 沒有歌手的歌單：過半歌名在別處出現過才當歌單
    const usable = picked.confident || (rows.length >= 3 && known >= rows.length * 0.5);
    // 歌和聊天寫在同一則：全部列拿不準，給人看
    const mixed = !usable && rows.filter((r) => r.artist).length >= MIN_MIXED;
    if (!usable && !mixed) {
        result.push({ id: j.id, title: j.title, channel: j.channel, vtuber: roster.get(j.channel_id)?.id ?? null, rows: rows.length, status: 'skipped' });
        continue;
    }
    const songs = rows
        .filter((r) => !/^雜談?$/.test(r.artist ?? ''))
        .filter((r) => r.artist || (!mixed && knownTitles.has(norm(r.title)) && !JUNK_RE.test(r.title)))
        // 同一秒重複
        .filter((r, i, a) => i === 0 || r.start !== a[i - 1].start);
    const segs = songs.map((r, i) => {
        const key = songKey(r.title, r.artist);
        if (r.end === null && !r.partial && !mixed && !lookup(r)) queries.set(key, { title: r.title, artist: r.artist });
        const hit = lookup(r);
        const len = hit ? pickLengths(r.title, r.artist, hit) : {};
        const next = songs[i + 1]?.start ?? null;
        const end = resolveEnd(r, { next, duration: j.duration, catalog: catalogLength.get(key) ?? null, yt: len.yt, itunes: len.itunes, titleConfirmed: len.titleConfirmed });
        const why = [];
        if (!end.confident) why.push(r.partial ? '只唱一段，沒寫結束' : end.basis !== 'estimate' ? '比完整歌曲短，可能只唱一段' : hit ? '查不到一致的歌曲長度' : '還沒查長度');
        if (end.end - r.start < MIN_SECONDS) why.push('太短');
        if (end.end - r.start > MAX_SECONDS) why.push('太長');
        if (next !== null && next - r.start < MIN_GAP) why.push('離下一首太近');
        if (JUNK_RE.test(r.title)) why.push('可能不是歌');
        if (r.title.length > 60 || (r.artist ?? '').length > 60) why.push('歌名太長');
        if (mixed) why.push('歌單混了聊天內容');
        if (artistKey(r.title) === artistKey(r.artist)) why.push('歌名和歌手一樣');
        if (!r.artist && !picked.confident) why.push('歌單沒寫歌手');
        return { start: r.start, end: end.end, title: r.title, artist: r.artist, note: r.versionNote, basis: end.basis, why };
    });
    const owner = roster.get(j.channel_id);
    const vwhy = [];
    if (!owner) vwhy.push('頻道不在名單');
    if (j.availability !== 'public') vwhy.push(`影片不是公開（${j.availability}）`);
    if (j.playable_in_embed === false) vwhy.push('不能嵌入播放');
    if (j.age_limit) vwhy.push('年齡限制');
    result.push({
        id: j.id, title: j.title, channel: j.channel, vtuber: owner?.id ?? null, vtuberName: owner?.name, agency: owner?.agency,
        streamedAt: new Date((j.release_timestamp ?? j.timestamp) * 1000).toISOString(), duration: j.duration,
        source: picked.author, status: 'ok', vwhy, segs,
    });
}
write('queries.json', [...queries.values()]);
write('result.json', result);

const ok = result.filter((r) => r.status === 'ok');
const all = ok.flatMap((v) => v.segs.map((s) => ({ ...s, v })));
const auto = all.filter((s) => s.why.length === 0 && s.v.vwhy.length === 0);
const tally = {};
for (const s of all) for (const w of s.why) tally[w] = (tally[w] ?? 0) + 1;
console.log({ 影片: result.length, 有歌單: ok.length, 略過: result.length - ok.length, 歌: all.length, 自動通過: auto.length, 待查長度: queries.size });
console.log(tally, '影片問題', ok.filter((v) => v.vwhy.length).map((v) => `${v.id} ${v.vwhy}`));
const basis = {};
for (const s of all) basis[s.basis] = (basis[s.basis] ?? 0) + 1;
console.log(basis);
