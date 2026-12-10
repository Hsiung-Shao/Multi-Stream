#!/usr/bin/env node
/**
 * 產生 /schedule 的「週表概況」快照：讀正式站公開 snapshot（唯讀 GET，不碰資料庫），寫 src/data/schedule-overview.json。
 * 用法：node scripts/schedule-overview/export-overview.mjs [snapshot JSON 檔或網址]
 * 更新方式跟原創報告一樣：手動跑、看 diff、commit。日期用台灣時間。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildScheduleOverview } from './overview-lib.mjs';

const source = process.argv[2] ?? 'https://multistreaming.org/api/schedule/snapshot';
const out = fileURLToPath(new URL('../../src/data/schedule-overview.json', import.meta.url));

const raw = /^https?:\/\//.test(source)
    ? await fetch(source).then((r) => { if (!r.ok) throw new Error(`snapshot ${r.status}`); return r.json(); })
    : JSON.parse(await readFile(source, 'utf8'));

const data = buildScheduleOverview(raw, { generatedAt: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date()) });
await writeFile(out, `${JSON.stringify(data, null, 2)}\n`);
console.log(`寫入 ${out}`);
console.log(data);
