// scripts/songs：歌單解析、挑選真歌單、結束時間決策、審核用 SQL 產生。只看規格寫，純函式不 mock。
// T 編號對應規格表 T1~T14
import { describe, expect, it } from 'vitest';
import { cleanRow, fixOrder, fixOrderByEvidence, orderVerdict, parseSetlist, pickSetlist, resolveEnd } from '../../scripts/songs/setlist.mjs';
import { classifyError } from '../../scripts/songs/collect.mjs';
import { buildInsertSql, excludeExisting, toItems } from '../../scripts/songs/review.mjs';

const rowsOf = (text: string) => parseSetlist(text).rows;
const mk = (o: Record<string, unknown> = {}) => ({ start: 100, end: null, title: '歌', artist: '某人', partial: false, ...o });
const CTX = { next: null, duration: 100000 };

describe('parseSetlist', () => {
  it('T1 一般歌單：秒數、歌名、原唱正確，沒寫結束則 end=null', () => {
    const [r] = rowsOf('13:15 失落沙洲 / 徐佳瑩');
    expect(r).toMatchObject({ start: 795, end: null, title: '失落沙洲', artist: '徐佳瑩', partial: false });
  });

  it('T1 變體：時:分:秒、多行各自成列', () => {
    const rows = rowsOf('1:02:03 海闊天空 / Beyond\n04:30 晴天 / 周杰倫');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ start: 3723, title: '海闊天空', artist: 'Beyond' });
    expect(rows[1]).toMatchObject({ start: 270, title: '晴天', artist: '周杰倫' });
  });

  it('T2 時間在下一行且為區間：起訖歸給上一行歌名', () => {
    const rows = rowsOf('01. コネクト  /  ClariS\n       └  00:18:49 ~ 00:23:20');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ start: 1129, end: 1400, title: 'コネクト', artist: 'ClariS' });
  });

  it('T2 數學粗體編號＋「->」前綴的下一行時間', () => {
    const rows = rowsOf('𝟏.  ベテルギウス / 優里\n-> 18:04 ');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ start: 1084, end: null, title: 'ベテルギウス', artist: '優里' });
  });

  it('T2 歌名行後只有一個時間：屬於上一行，多首時不錯位', () => {
    const rows = rowsOf('1.愛情轉移 / 陳奕迅\n11:50\n2.十年 / 陳奕迅\n15:20');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ start: 710, title: '愛情轉移', artist: '陳奕迅' });
    expect(rows[1]).toMatchObject({ start: 920, title: '十年', artist: '陳奕迅' });
  });

  it('T3 ［歌名］起-訖 格式', () => {
    const [r] = rowsOf('［稻香］34:33-38:03');
    expect(r).toMatchObject({ start: 2073, end: 2283, title: '稻香' });
  });

  it('T3 變體：另一組括號歌名與區間', () => {
    const [r] = rowsOf('［夜曲］5:10-9:02');
    expect(r).toMatchObject({ start: 310, end: 542, title: '夜曲' });
  });

  it('T4 行首裝飾符號不進歌名，「 - 」分隔原唱', () => {
    const [r] = rowsOf('▶ 00:14:57 ⊹⊱ 我是真的愛上你 - 王傑');
    expect(r).toMatchObject({ start: 897, title: '我是真的愛上你', artist: '王傑' });
  });

  it('T4 製表符號前綴與數學粗體編號', () => {
    expect(rowsOf('╟ 2:03:31 炎 / LiSA')[0]).toMatchObject({ start: 7411, title: '炎', artist: 'LiSA' });
    expect(rowsOf('𝟎𝟏. 5:05 Reizy / 澪Rei')[0]).toMatchObject({ start: 305, title: 'Reizy', artist: '澪Rei' });
  });

  it('T4 變體：其他裝飾符號', () => {
    expect(rowsOf('★ 3:21 ひまわりの約束 / 秦基博')[0]).toMatchObject({ start: 201, title: 'ひまわりの約束', artist: '秦基博' });
  });

  it('T5 開始／廣告／start 等標記行不當成歌', () => {
    expect(rowsOf('4:44 開始\n42:00 廣告時間\n2:37 start')).toHaveLength(0);
    const rows = rowsOf('4:44 開始\n10:00 夜曲 / 周杰倫\n42:00 廣告時間\n2:37 start');
    expect(rows.map((r: { title: string }) => r.title)).toEqual(['夜曲']);
  });

  it('T5 變體：休息、大寫 Start 標記行', () => {
    expect(rowsOf('1:12:30 休息時間\n3:05 Start')).toHaveLength(0);
  });

  it('T5 歌名真的含 start 字樣要保留', () => {
    expect(rowsOf('10:00 Start Again / 某歌手')[0]).toMatchObject({ start: 600, title: 'Start Again', artist: '某歌手' });
    expect(rowsOf('25:10 Start Over / Yui')[0]).toMatchObject({ start: 1510, title: 'Start Over', artist: 'Yui' });
  });

  it('T12 「｜一段」標 partial 且歌名乾淨', () => {
    const [r] = rowsOf('29:00 Faint｜一段');
    expect(r).toMatchObject({ start: 1740, title: 'Faint', partial: true });
    expect(r.title).not.toContain('一段');
  });

  it('T12 變體：（片段）註記帶原唱，歌名與原唱都不含註記', () => {
    const [r] = rowsOf('40:10 紅蓮華 / LiSA（片段）');
    expect(r).toMatchObject({ start: 2410, title: '紅蓮華', artist: 'LiSA', partial: true });
    expect(r.title).not.toContain('片段');
    expect(r.artist).not.toContain('片段');
  });

  it('T12 歌名本身含「半」字不誤判為 partial', () => {
    expect(rowsOf('15:00 半島鐵盒 / 周杰倫')[0]).toMatchObject({ title: '半島鐵盒', partial: false });
  });
});

describe('pickSetlist', () => {
  const setlist = { author: '歌單作者', text: '歌單\n05:10 夜曲 / 周杰倫\n12:30 晴天 / 周杰倫\n20:45 稻香 / 周杰倫' };
  const chat = { author: '精華作者', text: ['13:37 好大', '15:37 好大*2', '17:38 可愛', '23:47 笑死', '30:00 喝水', '35:12 草', '41:05 好聽'].join('\n') };

  it.each([
    ['歌單在前', [setlist, chat]],
    ['聊天精華在前', [chat, setlist]],
  ])('T6 歌單與列數更多的聊天精華並存：選歌單且 confident（%s）', (_n, comments) => {
    const r = pickSetlist(comments, 7200);
    expect(r.author).toBe('歌單作者');
    expect(r.rows.map((x: { title: string }) => x.title)).toEqual(['夜曲', '晴天', '稻香']);
    expect(r.confident).toBe(true);
  });

  it('T6 變體：歌單只有兩首、聊天精華更長仍選歌單', () => {
    const two = { author: '甲', text: '10:00 Lemon / 米津玄師\n20:00 馬 / 某人' };
    const r = pickSetlist([chat, two], 7200);
    expect(r.author).toBe('甲');
    expect(r.rows).toHaveLength(2);
    expect(r.confident).toBe(true);
  });

  it('T7 只有聊天精華：confident=false', () => {
    expect(pickSetlist([chat], 7200).confident).toBe(false);
  });

  it('T7 變體：兩份不同的聊天精華也不可信', () => {
    const chat2 = { author: '乙', text: '3:10 笑死\n9:45 好可愛\n14:00 草\n19:20 wwww\n25:00 好聽' };
    expect(pickSetlist([chat, chat2], 7200).confident).toBe(false);
  });

  it('T7 沒有留言：不可信', () => {
    expect(pickSetlist([], 7200).confident).toBe(false);
  });
});

describe('resolveEnd', () => {
  it('T8 留言有寫結束：用它，basis=comment，即使其他長度存在', () => {
    const r = resolveEnd(mk({ start: 100, end: 300 }), { next: 500, duration: 3000, catalog: 200, yt: 272, itunes: 270 });
    expect(r).toMatchObject({ end: 300, basis: 'comment', confident: true });
  });

  it('T8 變體：只有 catalog 也不蓋掉留言結束', () => {
    const r = resolveEnd(mk({ start: 1000, end: 1180 }), { next: 1500, duration: 5000, catalog: 400 });
    expect(r).toMatchObject({ end: 1180, basis: 'comment' });
  });

  it('T8 無留言結束時 catalog 優先於 lookup：end=start+catalog', () => {
    const r = resolveEnd(mk({ start: 100 }), { next: 1000, duration: 5000, catalog: 240, yt: 272, itunes: 270 });
    expect(r).toMatchObject({ end: 340, basis: 'catalog', confident: true });
  });

  it('T9 yt272／itunes270 差距內：用平均，basis=lookup', () => {
    const r = resolveEnd(mk({ start: 600 }), { next: 2000, duration: 7200, yt: 272, itunes: 270 });
    expect(r.basis).toBe('lookup');
    expect(r.confident).toBe(true);
    expect(Math.abs(r.end - (600 + 271))).toBeLessThanOrEqual(1);
  });

  it('T9 變體：差距剛好 15 秒仍可信，平均 207.5', () => {
    const r = resolveEnd(mk({ start: 600 }), { next: 2000, duration: 7200, yt: 200, itunes: 215 });
    expect(r.basis).toBe('lookup');
    expect(Math.abs(r.end - (600 + 207.5))).toBeLessThanOrEqual(1);
  });

  it('T9 變體：差距 16 秒不可信', () => {
    const r = resolveEnd(mk({ start: 600 }), { next: 2000, duration: 7200, yt: 200, itunes: 216 });
    expect(r).toMatchObject({ basis: 'estimate', confident: false });
  });

  it('T9 yt299／itunes240 差距過大：estimate 且不可信，長度不超過 270 秒', () => {
    const r = resolveEnd(mk({ start: 600 }), { next: 2000, duration: 7200, yt: 299, itunes: 240 });
    expect(r).toMatchObject({ basis: 'estimate', confident: false });
    expect(r.end).toBeGreaterThan(600);
    expect(r.end - 600).toBeLessThanOrEqual(270);
  });

  it.each([
    ['只有 yt', { yt: 272 }],
    ['只有 itunes', { itunes: 270 }],
    ['另一個為 null', { yt: 272, itunes: null }],
  ])('T9 只有其中一個值：不可信（%s）', (_n, extra) => {
    const r = resolveEnd(mk({ start: 600 }), { next: 2000, duration: 7200, ...extra });
    expect(r).toMatchObject({ basis: 'estimate', confident: false });
    expect(r.end - 600).toBeLessThanOrEqual(270);
  });

  it('T10 catalog 長度超過下一首：截到 next，basis 仍為 catalog', () => {
    const r = resolveEnd(mk({ start: 100 }), { next: 350, duration: 5000, catalog: 300 });
    expect(r).toMatchObject({ end: 350, basis: 'catalog' });
  });

  it('T10 lookup 與 comment 同樣被 next 截短且 basis 不變', () => {
    expect(resolveEnd(mk({ start: 100 }), { next: 200, duration: 5000, yt: 272, itunes: 270 })).toMatchObject({ end: 200, basis: 'lookup' });
    expect(resolveEnd(mk({ start: 100, end: 500 }), { next: 450, duration: 5000 })).toMatchObject({ end: 450, basis: 'comment' });
  });

  it('T10 estimate 也不超過 next', () => {
    const r = resolveEnd(mk({ start: 100 }), { next: 130, duration: 5000 });
    expect(r).toMatchObject({ end: 130, basis: 'estimate', confident: false });
  });

  it('T11 最後一首 catalog 超過片尾：截到 duration', () => {
    const r = resolveEnd(mk({ start: 900 }), { next: null, duration: 1000, catalog: 300 });
    expect(r).toMatchObject({ end: 1000, basis: 'catalog' });
  });

  it('T11 最後一首 estimate 不超過片尾', () => {
    const r = resolveEnd(mk({ start: 2980 }), { next: null, duration: 3000 });
    expect(r.end).toBeLessThanOrEqual(3000);
    expect(r.end).toBeGreaterThan(2980);
    expect(r).toMatchObject({ basis: 'estimate', confident: false });
  });

  it('T11 最後一首 comment 結束超過片尾：截到 duration', () => {
    const r = resolveEnd(mk({ start: 900, end: 1200 }), { next: null, duration: 1000 });
    expect(r).toMatchObject({ end: 1000, basis: 'comment' });
  });

  it('T12 partial 且沒寫結束：不套完整長度，estimate 且不可信', () => {
    const row = mk({ start: 1740, title: 'Faint', partial: true });
    for (const ctx of [{ catalog: 240 }, { yt: 272, itunes: 270 }]) {
      const r = resolveEnd(row, { ...CTX, next: 3000, ...ctx });
      expect(r).toMatchObject({ basis: 'estimate', confident: false });
      expect(r.end - 1740).toBeLessThanOrEqual(270);
    }
  });

  it('T12 partial 但文字有寫結束：仍用 comment', () => {
    const r = resolveEnd(mk({ start: 1740, end: 1800, partial: true }), { ...CTX, next: 3000, catalog: 240 });
    expect(r).toMatchObject({ end: 1800, basis: 'comment' });
  });
});

describe('excludeExisting', () => {
  it('T13 濾掉已存在的影片，保留順序與其他欄位', () => {
    const videos = [{ id: 'a', t: 1 }, { id: 'b', t: 2 }, { id: 'c', t: 3 }];
    expect(excludeExisting(videos, new Set(['b']))).toEqual([{ id: 'a', t: 1 }, { id: 'c', t: 3 }]);
  });

  it('T13 變體：空集合全留、全部已存在回空、集合含無關 id', () => {
    const videos = [{ id: 'x' }, { id: 'y' }];
    expect(excludeExisting(videos, new Set())).toEqual(videos);
    expect(excludeExisting(videos, new Set(['x', 'y']))).toEqual([]);
    expect(excludeExisting(videos, new Set(['zzz']))).toEqual(videos);
  });
});

describe('buildInsertSql', () => {
  const video = {
    video_id: 'abc123XYZ_-', title: "【歌回】Tonight's \"stream\" \\ 好聽", vtuber_id: '00000000-0000-0000-0000-000000000001',
    streamed_at: '2026-11-01T12:00:00Z', duration_seconds: 3600, status: 'published', clip_channel_name: "O'Neil 頻道", clip_channel_url: 'https://www.youtube.com/@x',
  };
  const seg = (o: Record<string, unknown>) => ({ start_seconds: 0, end_seconds: 200, title: '歌', original_artist: '某人', position: 1, ...o });

  /** 取出所有 '<json>'::jsonb 字面量，把 '' 還原成 ' 後 parse */
  const literals = (sql: string): unknown[] =>
    [...sql.matchAll(/'((?:[^']|'')*)'::jsonb/g)].map((m) => JSON.parse(m[1].replace(/''/g, "'")));
  /** 取出 do 區塊的 dollar-quote 標記，例如 $tag$ */
  const tagOf = (sql: string) => /^\s*do\s+(\$[A-Za-z0-9_]*\$)\s+begin/i.exec(sql)?.[1] ?? '';

  it("T14 歌名 I'm still alive 單引號跳脫成 ''，還原後 JSON 等於輸入", () => {
    const item = { video, segments: [seg({ title: "I'm still alive", original_artist: "Guns N' Roses", version_note: 'live', performers: ['甲', "O'Neil"] })] };
    const sql = buildInsertSql([item]);
    expect(sql).toContain("I''m still alive");
    expect(sql).not.toMatch(/[^']I'm still alive/);
    const parsed = literals(sql);
    expect(parsed).toHaveLength(2);
    expect(parsed).toContainEqual(item.video);
    expect(parsed).toContainEqual(item.segments);
  });

  it('T14 結構：單一 do 區塊，每個 item 一個 perform admin_save_song_video', () => {
    const items = [
      { video, segments: [seg({ title: 'A' })] },
      { video: { ...video, video_id: 'second_id__' }, segments: [seg({ title: 'B', position: 1 }), seg({ title: 'C', position: 2 })] },
    ];
    const sql = buildInsertSql(items);
    const tag = tagOf(sql);
    expect(tag).not.toBe('');
    expect(sql.trimEnd().endsWith(`end ${tag};`)).toBe(true);
    expect(sql.match(/perform public\.admin_save_song_video\(null,/g)).toHaveLength(2);
    expect(literals(sql)).toHaveLength(4);
  });

  it.each([
    ['$do$', 'x $do$ ; drop table songs; $do$ y'],
    ['多種標記', 'a $$ b $do$ c $body$ d $tag$ e $f$ g'],
  ])('T14 內容含 dollar-quote 標記不會提前結束區塊（%s）', (_n, evil) => {
    const item = { video: { ...video, title: evil }, segments: [seg({ title: evil, original_artist: evil })] };
    const sql = buildInsertSql([item]);
    const tag = tagOf(sql);
    expect(tag).not.toBe('');
    // 標記只能出現在開頭與結尾各一次，內容裡若出現就會提前結束
    expect(sql.split(tag).length - 1).toBe(2);
    const parsed = literals(sql);
    expect(parsed).toContainEqual(item.video);
    expect(parsed).toContainEqual(item.segments);
  });
});

describe('cleanRow（實測看到的雜訊）', () => {
  const clean = (text: string) => cleanRow(rowsOf(text)[0]);

  it('T15 整首用【】包住：括號與後面的備註都拿掉', () => {
    expect(clean('10:00 【IRIS OUT / 米津玄師】中途被書櫃Gank')).toMatchObject({ title: 'IRIS OUT', artist: '米津玄師' });
  });

  it('T15 原唱後面的語言標記與感想拿掉', () => {
    expect(clean('10:00 heavenly days / 新垣結衣 / JS / JP')).toMatchObject({ title: 'heavenly days', artist: '新垣結衣' });
    expect(clean('10:00 ハルジオン / YOASOBI   (翻了不知道幾圈')).toMatchObject({ title: 'ハルジオン', artist: 'YOASOBI' });
    expect(clean('10:00 Serenade / なとり（natori）')).toMatchObject({ title: 'Serenade', artist: 'なとり' });
  });

  it('T15 清唱記到版本備註', () => {
    expect(clean('10:00 霜雪千年（清唱） / 洛天依')).toMatchObject({ title: '霜雪千年', artist: '洛天依', versionNote: '清唱' });
    expect(clean('10:00 春秋配 / 吳彤（清唱）')).toMatchObject({ title: '春秋配', artist: '吳彤', versionNote: '清唱' });
  });

  it('T15 歌名後括號裡是「歌手 / 作品」', () => {
    expect(clean('43:47 五天幾年 (林凡 / 犀利人妻)')).toMatchObject({ title: '五天幾年', artist: '林凡' });
  });

  it('T15 歌名本身有連字號時以斜線分原唱', () => {
    expect(clean('10:00 螺旋 - RASEN - Acoustic Ver. / 9Lana')).toMatchObject({ artist: '9Lana' });
    expect(clean('10:00 Time goes by / Every Little Thing')).toMatchObject({ title: 'Time goes by', artist: 'Every Little Thing' });
  });

  it('T15 全部是括號時不會變成空歌名', () => {
    expect(clean("10:00 (I Can't Get No) Satisfaction / The Rolling Stones").title).toContain('Satisfaction');
  });
});

describe('fixOrder', () => {
  const r = (title: string, artist: string | null) => ({ start: 0, end: null, title, artist, partial: false });
  const artists = new Set(['ado', 'vaundy', '莫文蔚']);

  it('T16 多數左邊是已知歌手：整份對調', () => {
    const out = fixOrder([r('Ado', 'Elf'), r('Vaundy', '恋風邪にのせて'), r('小眾歌手', '某首歌')], artists);
    expect(out.map((x) => [x.title, x.artist])).toEqual([['Elf', 'Ado'], ['恋風邪にのせて', 'Vaundy'], ['某首歌', '小眾歌手']]);
  });

  it('T16 正常順序與沒有線索時不動', () => {
    const ok = [r('Elf', 'Ado'), r('慢慢喜歡你', '莫文蔚')];
    expect(fixOrder(ok, artists)).toEqual(ok);
    const unknown = [r('甲', '乙'), r('丙', '丁')];
    expect(fixOrder(unknown, artists)).toEqual(unknown);
  });

  it('T16 左欄同一歌手重複、右欄不重複也算相反', () => {
    const out = fixOrder([r('蘇打綠', '頻率'), r('蘇打綠', '無眠'), r('蘇打綠', '小宇宙')], new Set());
    expect(out[0]).toMatchObject({ title: '頻率', artist: '蘇打綠' });
  });
});

describe('orderVerdict / fixOrderByEvidence（用 iTunes 歌手判斷順序）', () => {
  const r = (title: string, artist: string | null) => ({ start: 0, end: null, title, artist, partial: false });
  const it1 = (t: string, a: string) => [{ d: 200, t, a }];

  it('T17 歌名與歌手都對得上：正 1、反 -1、查無 0', () => {
    expect(orderVerdict(r('恋', '星野源'), it1('恋', '星野 源'))).toBe(1);
    expect(orderVerdict(r('星野源', '恋'), it1('恋', '星野 源'))).toBe(-1);
    expect(orderVerdict(r('星野源', '恋'), it1('別首歌', '別人'))).toBe(0);
    expect(orderVerdict(r('恋', '星野源'), undefined)).toBe(0);
    expect(orderVerdict(r('恋', null), it1('恋', '星野 源'))).toBe(0);
  });

  it('T17 反的較多時整份對調，沒查到的也跟著', () => {
    const rows = [r('A歌手', 'A歌'), r('B歌手', 'B歌'), r('冷門歌手', '冷門歌')];
    const out = fixOrderByEvidence(rows, (x) => (x.title.startsWith('冷門') ? 0 : -1));
    expect(out.map((x) => x.title)).toEqual(['A歌', 'B歌', '冷門歌']);
  });

  it('T17 正的較多時只對調有反向證據的那一列', () => {
    const rows = [r('A歌', 'A歌手'), r('B歌', 'B歌手'), r('C歌手', 'C歌'), r('D歌', 'D歌手')];
    const out = fixOrderByEvidence(rows, (x) => (x.title === 'C歌手' ? -1 : x.title === 'D歌' ? 0 : 1));
    expect(out.map((x) => x.title)).toEqual(['A歌', 'B歌', 'C歌', 'D歌']);
  });
});

describe('cleanRow（表情符號）', () => {
  it('T18 歌名與歌手尾端的表情符號拿掉', () => {
    const row = cleanRow({ start: 0, end: null, title: '一輪花🎹', artist: 'tuki.🎹‍', partial: false });
    expect([row.title, row.artist]).toEqual(['一輪花', 'tuki.']);
    expect(cleanRow({ start: 0, end: null, title: 'tuki.', artist: '一輪花🎹 (彈奏)🎹', partial: false }).artist).toBe('一輪花');
  });
});

describe('resolveEnd（抽查發現的情況）', () => {
  it('T19 比完整歌曲短 20 秒以上（下一首太早）：列為拿不準', () => {
    expect(resolveEnd(mk(), { ...CTX, next: 200, yt: 240, itunes: 240 })).toMatchObject({ end: 200, confident: false });
    expect(resolveEnd(mk(), { ...CTX, next: 325, yt: 240, itunes: 240 })).toMatchObject({ end: 325, confident: true });
  });

  it('T19 iTunes 曲名對不上時，兩邊要差 5 秒內才可信', () => {
    expect(resolveEnd(mk(), { ...CTX, yt: 210, itunes: 221, titleConfirmed: false }).confident).toBe(false);
    expect(resolveEnd(mk(), { ...CTX, yt: 247, itunes: 250, titleConfirmed: false }).confident).toBe(true);
    expect(resolveEnd(mk(), { ...CTX, yt: 210, itunes: 221, titleConfirmed: true }).confident).toBe(true);
  });

  it('T19 歌手前的（安可2）拿掉', () => {
    expect(cleanRow(mk({ title: '小時候', artist: '(安可2)蘇打綠' })).artist).toBe('蘇打綠');
  });
});

describe('審查發現的問題', () => {
  const clean = (text: string) => cleanRow(rowsOf(text)[0]);

  it.each(['夜來香 / 鄧麗君 (清唱一小段', 'tuki./晚餐歌🎶(部分)', 'A / 某 (唱到一半'])('T21 只唱一段：%s', (t) => {
    expect(rowsOf(`1:00 ${t}`)[0].partial).toBe(true);
  });

  it('T21 團名開頭的＝、≠ 保留', () => {
    expect(clean('34:24 恋、はじめました。 / ＝LOVE（イコールラブ）').artist).toBe('＝LOVE');
    expect(clean('34:24 某歌 / ≠ME').artist).toBe('≠ME');
  });

  it('T21 括號寫明原唱時採用原唱，原曲不算', () => {
    expect(clean('1:00 小さな恋のうた / 新垣結衣 (原唱：MONGOL800)').artist).toBe('MONGOL800');
    expect(clean('1:00 太陽與地球｜盧廣仲（原：黃俊榮）').artist).toBe('黃俊榮');
    expect(clean('1:00 A / 某（原曲：テルーの唄 / 手嶌葵）').artist).toBe('某');
  });

  it.each(['~', '|'])('T22 一長串 %s 不會卡住', (c) => {
    const t0 = performance.now();
    parseSetlist(`10:00 好聽${c.repeat(22)}啊 / 某`);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('T22 中文的影片移除訊息算看不到', () => {
    expect(classifyError('ERROR: [youtube] x: 這部影片已遭移除')).toBe('gone');
    expect(classifyError('ERROR: [youtube] x: 無法播放這部影片')).toBe('gone');
  });

  it('T21 限流訊息要停，不能當成影片看不到', () => {
    const limited = "ERROR: [youtube] x: Video unavailable. This content isn't available, try again later. The current session has been rate-limited by YouTube";
    expect(classifyError(limited)).toBe('blocked');
    expect(classifyError('HTTP Error 503: Service Unavailable')).toBe('retry');
    expect(classifyError('無法連線，因為目標電腦拒絕連線')).toBe('retry');
    expect(classifyError('ERROR: [youtube] x: Private video. Sign in')).toBe('gone');
    expect(classifyError('ERROR: [youtube] x: Join this channel to get access to members-only content')).toBe('gone');
    expect(classifyError('ERROR: [youtube] x: Video unavailable. This video has been removed by the uploader')).toBe('gone');
  });

  it('T21 內容含 SQL 標記時換一個標記', () => {
    const sql = buildInsertSql([{ video: { t: '$song_import$' }, segments: [] }]);
    expect(sql.startsWith('do $song_import_1$')).toBe(true);
  });
});

describe('toItems', () => {
  const seg = (title: string, why: string[] = []) => ({ start: 10, end: 200, title, artist: '某人', note: null, why });
  const video = (o: Record<string, unknown>) => ({ id: 'v', title: 't', vtuber: null, streamedAt: 's', duration: 999, status: 'ok', vwhy: [], segs: [seg('甲')], ...o });

  it('T20 只寫自動通過的歌，順序重新編號', () => {
    const [item] = toItems([video({ segs: [seg('甲', ['太短']), seg('乙'), seg('丙')] })]);
    expect(item.segments.map((s) => [s.title, s.position])).toEqual([['乙', 0], ['丙', 1]]);
  });

  it('T20 略過、影片有問題、沒有可寫的歌都不寫', () => {
    expect(toItems([video({ status: 'skipped' }), video({ vwhy: ['不能嵌入播放'] }), video({ segs: [seg('甲', ['太短'])] })])).toEqual([]);
  });
});
