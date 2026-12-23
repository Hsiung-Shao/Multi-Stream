// 模型輸出 → 可寫入的場次：純函式，vitest 直接測。
// 時間一律以台北時間解讀（台灣沒有日光節約，固定 +8）。

import { createHash } from 'node:crypto';

export const TAIPEI_OFFSET_MS = 8 * 3600e3;
/** 整體信心低於此值就再讀一次圖。信心分數沒有鑑別力（0.75～0.79 命中 51%、0.95 以上 38%），只用來挑誰要重讀，不決定對錯 */
export const VISION_AUTO_MIN_CONFIDENCE = 0.75;
/** 有任何一列信心低於此值就再讀一次圖 */
export const ENTRY_MIN_CONFIDENCE = 0.6;
/** 每日最多送模型的圖片數（Haiku 4.5 約 US$0.004／張） */
export const VISION_DAILY_CAP = 300;
/** 每個頻道每輪最多送幾張 */
export const VISION_PER_CHANNEL_CAP = 2;
/** 發文超過這麼多天的貼文不看 */
export const COMMUNITY_POST_MAX_AGE_DAYS = 10;
/** 排定時間過了這麼久還沒開台就不寫（與 Edge Function expireOverdue 的寬限一致） */
export const EXPIRE_GRACE_MS = 3 * 3600e3;
/** 列的日期要落在發文日 −1 ～ +10 天；圖上明寫月日（月行程）時放寬到 +31 天，推算出來的日期離太遠多半是算錯週 */
export const ENTRY_WINDOW_DAYS = { before: 1, after: 10, afterPrinted: 31 };
const WEEKDAYS = '日一二三四五六';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * 截斷第三方文字：依 Unicode 字元切，不會把 emoji 切成半個。
 * String.slice 會留下單獨的 surrogate，PostgREST 回 HTTP 400、整篇寫不進去（2026-11-27～12-05 連續發生）；原文自帶的也一併去掉。
 */
export function sliceText(text, max) {
  return Array.from(String(text ?? '').toWellFormed().replace(/\uFFFD/g, '')).slice(0, max).join('');
}

/** ms → 台北日期 YYYY-MM-DD */
export function taipeiDate(ms) {
  return new Date(ms + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 台北日期＋時間 → UTC ISO；格式不對回 null */
export function taipeiToIso(date, time) {
  if (!DATE_RE.test(date) || !TIME_RE.test(time)) return null;
  const ms = Date.parse(`${date}T${time}:00+08:00`);
  if (!Number.isFinite(ms)) return null;
  // Date.parse 會接受 2026-02-30 之類的日期並進位，反查一次擋掉
  if (taipeiDate(ms) !== date) return null;
  return new Date(ms).toISOString();
}

/** 日期差（天，台北曆日） */
function dayDiff(a, b) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400e3);
}

/** 圖上的星期和日期是否矛盾；跨日換算（25:00、30:00 算隔天，00:30 JST 算前一天）差一天不算矛盾 */
function weekdayMismatch(printed, date, time) {
  const p = typeof printed === 'string' && printed ? WEEKDAYS.indexOf(printed) : -1;
  if (p === -1) return false;
  const offset = (p - new Date(`${date}T00:00:00Z`).getUTCDay() + 7) % 7;
  return !(offset === 0 || (offset === 6 && time !== '' && time < '12:00') || (offset === 1 && time >= '23:00'));
}

/**
 * 檢查模型回的每一列。
 * @param {{ dates_printed?: boolean, entries?: Array<{date?:string,time?:string|null,title?:string,platform?:string,is_rest?:boolean,confidence?:number,weekday?:string|null}> }} parsed
 * @param {{ postDate: number, now: number }} ctx postDate＝推算的發文時間（ms）
 * @returns {{ accepted: Array<{date,time,timeTbd,title,platform,confidence,scheduledStart}>, rejected: Array<{entry, reason}>, restDates: string[] }}
 *   restDates＝今天起標成休息的日子：新週表改成休息時，舊週表那天的場次要撤掉
 */
export function validateScheduleEntries(parsed, { postDate, now }) {
  const accepted = [];
  const rejected = [];
  const postDay = taipeiDate(postDate);
  const today = taipeiDate(now);
  const seen = new Set();
  const restDates = new Set();
  const maxAfter = parsed?.dates_printed === true ? ENTRY_WINDOW_DAYS.afterPrinted : ENTRY_WINDOW_DAYS.after;
  const tbdCandidates = []; // 沒時間的列：第二趟才決定（同一天有具體時間的列就丟掉）
  for (const raw of parsed?.entries ?? []) {
    const e = raw ?? {};
    const reject = (reason) => rejected.push({ entry: e, reason });
    const date = typeof e.date === 'string' ? e.date.trim() : '';
    if (e.is_rest) {
      if (weekdayMismatch(e.weekday, date, '')) {
        reject('weekday_mismatch');
        continue;
      }
      reject('rest');
      if (taipeiToIso(date, '00:00') && date >= today && dayDiff(date, postDay) <= maxAfter) restDates.add(date);
      continue;
    }
    const time = typeof e.time === 'string' ? e.time.trim() : '';
    if (!DATE_RE.test(date)) {
      reject('no_date');
      continue;
    }
    // 早於今天（台北）的日期一律不收，不論有沒有時間
    if (date < today) {
      reject('past_day');
      continue;
    }
    const isTbd = time === '';
    if (!isTbd && !TIME_RE.test(time)) {
      reject('no_time');
      continue;
    }
    const d = dayDiff(date, postDay);
    if (d < -ENTRY_WINDOW_DAYS.before || d > maxAfter) {
      reject('date_out_of_window');
      continue;
    }
    const iso = taipeiToIso(date, isTbd ? '00:00' : time);
    if (!iso) {
      reject('bad_datetime');
      continue;
    }
    // 圖上印的星期和讀出的日期對不上：日期或週次算錯了
    if (weekdayMismatch(e.weekday, date, time)) {
      reject('weekday_mismatch');
      continue;
    }
    if (!isTbd && Date.parse(iso) < now - EXPIRE_GRACE_MS) {
      reject('past');
      continue;
    }
    const title = typeof e.title === 'string' ? e.title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const row = {
      date,
      time: isTbd ? null : time,
      timeTbd: isTbd,
      title: sliceText(title, 120),
      platform: e.platform === 'twitch' || e.platform === 'youtube' ? e.platform : 'unknown',
      confidence: typeof e.confidence === 'number' ? Math.max(0, Math.min(1, e.confidence)) : 0,
      scheduledStart: iso,
    };
    if (isTbd) {
      tbdCandidates.push({ entry: e, row });
      continue;
    }
    const key = `${date} ${time}`;
    if (seen.has(key)) {
      reject('duplicate');
      continue;
    }
    seen.add(key);
    accepted.push(row);
  }
  const datedDays = new Set(accepted.map((r) => r.date));
  for (const { entry, row } of tbdCandidates) {
    if (datedDays.has(row.date)) {
      rejected.push({ entry, reason: 'duplicate' });
      continue;
    }
    datedDays.add(row.date);
    accepted.push(row);
  }
  accepted.sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
  return { accepted, rejected, restDates: [...restDates].filter((d) => !datedDays.has(d)).sort() };
}

/**
 * 決定怎麼處理：'publish'（上架）、'reread'（看不準，要第二次讀圖）、'none'（不是週表或沒有可用的列）。
 * 全部不進人工審核（openspec/changes/autopublish-schedule-posts）；大量沒寫時間不算看不準，照收成時間未定。
 */
export function decide(parsed, { accepted, rejected, restDates }) {
  if (!parsed || parsed.is_schedule !== true) return 'none';
  const suspicious = rejected.filter((r) => !['rest', 'past', 'past_day'].includes(r.reason)).length;
  const overall = typeof parsed.confidence === 'number' ? parsed.confidence : 0;
  if (accepted.length === 0) {
    if (rejected.some((r) => r.reason === 'weekday_mismatch')) return 'reread';
    // 全部休息：沒有場次要寫，但要撤掉舊週表的場次
    return restDates.length > 0 && overall >= VISION_AUTO_MIN_CONFIDENCE ? 'publish' : 'none';
  }
  const minEntry = Math.min(...accepted.map((e) => e.confidence));
  return overall >= VISION_AUTO_MIN_CONFIDENCE && minEntry >= ENTRY_MIN_CONFIDENCE && suspicious <= accepted.length ? 'publish' : 'reread';
}

/** 約一成的週表抽查重讀，用來持續量錯誤率；依貼文編號雜湊決定，同一篇每次結果相同 */
export function isAuditSample(postId) {
  return createHash('sha256').update(postId).digest()[0] < 26;
}

/** 這篇要不要第二次讀圖：'low'（看不準，沒有第二次結果就不能上架）、'audit'（抽查）、null */
export function rereadKind(parsed, v, postId) {
  const action = decide(parsed, v);
  if (action === 'reread') return 'low';
  return action === 'publish' && v.accepted.length > 0 && isAuditSample(postId) ? 'audit' : null;
}

/**
 * 兩次讀圖逐日比對，只留兩次都同意的。
 * @param {ReturnType<typeof validateScheduleEntries>} a 第一次
 * @param {ReturnType<typeof validateScheduleEntries>} b 第二次
 * @param {boolean} secondIsSchedule 第二次是否認為這是週表
 * @returns {{ accepted: any[], restDates: string[], unsureDates: string[], days: number, mismatch: number, skip: string | null }}
 *   unsureDates＝兩次對「有沒有開台」看法不同的日子：不寫新的，也不撤舊的
 */
export function reconcile(a, b, secondIsSchedule) {
  const byDate = (rows) => Map.groupBy(rows, (e) => e.date);
  const da = byDate(a.accepted);
  const db = byDate(b.accepted);
  const dates = [...new Set([...da.keys(), ...db.keys()])].sort();
  const accepted = [];
  const unsureDates = [];
  let mismatch = 0;
  const agree = (x, y) => ({ ...x, platform: x.platform === y.platform ? x.platform : 'unknown' });
  for (const date of dates) {
    const ra = da.get(date);
    const rb = db.get(date);
    if (!ra || !rb) {
      mismatch++;
      unsureDates.push(date);
      continue;
    }
    const same = ra.flatMap((x) => {
      const y = rb.find((r) => r.time === x.time);
      return y ? [agree(x, y)] : [];
    });
    accepted.push(...same);
    if (same.length !== ra.length || same.length !== rb.length) mismatch++;
    // 兩次都還有一場對不起時間的：留一場時間未定。只有一邊多出來的場次不寫
    const restA = ra.find((x) => !same.some((r) => r.time === x.time));
    const restB = rb.find((x) => !same.some((r) => r.time === x.time));
    if (restA && restB) accepted.push({ ...agree(restA, restB), time: null, timeTbd: true, scheduledStart: taipeiToIso(date, '00:00') });
  }
  const restDates = a.restDates.filter((d) => b.restDates.includes(d));
  const skip = !secondIsSchedule ? 'reread_not_schedule' : mismatch * 2 > dates.length ? 'reread_mismatch' : null;
  return { accepted: skip ? [] : accepted, restDates: skip ? [] : restDates, unsureDates, days: dates.length, mismatch, skip };
}

/**
 * 一篇貼文的兩次讀圖 → 要寫什麼。
 * kind：none（不是週表或沒有可用的列）、publish、skip（看不準，reason 說明）、wait（還缺第二次結果，留到下一輪）
 */
export function resolvePost(c, first, secondResult, now) {
  const ctx = { postDate: c.postDate, now };
  const v = validateScheduleEntries(first, ctx);
  if (decide(first, v) === 'none') return { kind: 'none', v };
  const reread = rereadKind(first, v, c.postId);
  // 星期對不上的日子不寫新的，也不撤舊的
  const settled = new Set([...v.accepted.map((e) => e.date), ...v.restDates]);
  const misdated = v.rejected.filter((r) => r.reason === 'weekday_mismatch' && !settled.has(r.entry.date)).map((r) => r.entry.date);
  const firstOnly = { kind: 'publish', v, unsureDates: misdated };
  if (!reread) return firstOnly;
  if (!secondResult) {
    if (reread === 'audit') return firstOnly;
    return c.awaitingSecond ? { kind: 'skip', v, reason: 'no_second_read' } : { kind: 'wait', v };
  }
  const r = reconcile(v, validateScheduleEntries(secondResult, ctx), secondResult.is_schedule === true);
  const audit = reread === 'audit' ? { days: r.days, mismatch: r.mismatch } : null;
  if (r.skip) return { kind: 'skip', v, reason: r.skip, audit };
  if (!r.accepted.length && !r.restDates.length) return { kind: 'skip', v, reason: 'reread_nothing_agreed', audit };
  return { kind: 'publish', v: { ...v, accepted: r.accepted, restDates: r.restDates }, unsureDates: [...misdated, ...r.unsureDates], audit };
}

/** 寫入 streams 的 external_id（postId 可能是 YouTube 的 Ugkx…，或 X 的 x:<tweetId>） */
export const postExternalId = (postId, n) => `post:${postId}:${n}`;

/**
 * 要上架的列 → schedule_post_publish 的 p_rows。
 * 看不出平台，或圖上標 Twitch 但沒有登錄 Twitch 頻道（連不過去）→ platform_tbd；佔位值固定用 YouTube 頻道（名冊每個人都有），
 * 不能改用別的平台：唯一鍵是 (platform, external_id)，佔位值會變的話同一場會寫出兩列。
 * @param {{ channelId: string, postId: string, postDate: number }} c 候選貼文
 * @param {Array<{ e: { scheduledStart: string, title?: string, platform?: string, timeTbd?: boolean }, n: number }>} items 要寫的列與它在週表裡的序號（external_id 用）
 * @param {string | null | undefined} twitchChannelId
 */
export function buildStreamRows(c, items, twitchChannelId) {
  return items.map(({ e, n }) => {
    const twitch = e.platform === 'twitch' && twitchChannelId ? twitchChannelId : null;
    return {
      channel_id: twitch ?? c.channelId,
      platform: twitch ? 'twitch' : 'youtube',
      external_id: postExternalId(c.postId, n),
      scheduled_start: e.scheduledStart,
      title: e.title || null,
      time_tbd: e.timeTbd === true,
      platform_tbd: !twitch && e.platform !== 'youtube',
      // 發文時間：時間未定列只由這之後才開始的場次兌現（schedule_merge_apply；讀圖一天兩輪，寫入時間會晚於發文）
      announced_at: new Date(c.postDate).toISOString(),
    };
  });
}

/** external_id → 貼文鍵（post:x:123:2 → x:123；post:Ugkx…:1 → Ugkx…）；不是社群場次回 null */
export function postKeyFromExternalId(externalId) {
  return String(externalId ?? '').match(/^post:(.+):\d+$/)?.[1] ?? null;
}

/**
 * 新週表取代舊週表，依「發文時間」而不是處理順序（同一份週表 YouTube 與 X 都貼、兩邊在不同輪處理）：
 *   - existing：這位 VTuber 日期重疊、community_post、scheduled 的舊列 [{ external_id }]
 *   - publishedAt：貼文鍵 → 發文時間（ms），查不到的視為較舊
 *   - 已有別篇「較新」的貼文涵蓋同一段日期 → superseded（這篇不寫、什麼都不取消）
 *   - 否則取消別篇的列（這篇自己的列由 upsert 覆蓋）
 *   - 視為同一版本的舊列通常不動，但這篇較新、又把那天標成休息時要撤
 * @returns {{ superseded: boolean, cancel: string[], skipDates: Set<string> }} cancel＝要改 canceled 的 external_id
 */
export function supersede(existing, publishedAt, thisKey, thisPublishedAt, { nearMs = NEAR_POST_MS, restDates = [] } = {}) {
  const others = existing.filter((r) => postKeyFromExternalId(r.external_id) !== thisKey);
  const near = [];
  const cancel = [];
  let newer = false;
  for (const r of others) {
    const key = postKeyFromExternalId(r.external_id);
    const t = publishedAt.get(key);
    // YouTube 貼文只有相對時間（「2 天前」），推回的時間誤差可達一天：只要有一邊是 YouTube、差距在 nearMs 內，
    // 就當成同一版本（多半是同一份週表兩邊各貼一次），不取代、只補對方沒有的日期（2026-10-08 515 的 10/08 被整篇略過）
    const approximate = !String(key).startsWith('x:') || !String(thisKey).startsWith('x:');
    if (typeof t === 'number' && approximate && Math.abs(t - thisPublishedAt) <= nearMs) {
      const rest = r.scheduled_start && restDates.includes(taipeiDate(Date.parse(r.scheduled_start)));
      if (rest && t < thisPublishedAt) cancel.push(r.external_id);
      else near.push(r);
    }
    else if (typeof t === 'number' && t > thisPublishedAt) newer = true;
    else cancel.push(r.external_id);
  }
  if (newer) return { superseded: true, cancel: [], skipDates: new Set() };
  const skipDates = new Set(near.map((r) => (r.scheduled_start ? taipeiDate(Date.parse(r.scheduled_start)) : null)).filter(Boolean));
  return { superseded: false, cancel, skipDates };
}

/** 兩篇貼文發文時間差在這之內、且有一邊是 YouTube（時間是推估）→ 視為同一版本 */
export const NEAR_POST_MS = 36 * 3600e3;
