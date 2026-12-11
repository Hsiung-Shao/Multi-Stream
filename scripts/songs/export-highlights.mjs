#!/usr/bin/env node
/**
 * 產生 /songs 的「歌回排行」快照：讀正式站公開目錄（唯讀 GET，不碰資料庫），寫 src/data/songs-highlights.json。
 * 用法：node scripts/songs/export-highlights.mjs [目錄 JSON 檔或網址]
 * 更新方式跟原創報告一樣：手動跑、看 diff、commit。日期用台灣時間。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildSongHighlights } from './highlights-lib.mjs';

const source = process.argv[2] ?? 'https://multistreaming.org/api/songs/catalog';
const out = fileURLToPath(new URL('../../src/data/songs-highlights.json', import.meta.url));

const raw = /^https?:\/\//.test(source)
    ? await fetch(source).then((r) => { if (!r.ok) throw new Error(`catalog ${r.status}`); return r.json(); })
    : JSON.parse(await readFile(source, 'utf8'));

const data = buildSongHighlights(raw, { generatedAt: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date()) });
await writeFile(out, `${JSON.stringify(data, null, 2)}\n`);
console.log(`寫入 ${out}`);
console.log(data.totals);
