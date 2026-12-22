// 個人週表頁 /schedule/<slug> 的 edge 端解析（catch-all functions/[[path]].js 與嵌入小工具共用）。
//
// 與 src/config/schedulePerson.ts 同一套規則（slug 字元集＝資料庫 CHECK vtubers_slug_format），
// 文案與 src/i18n/locales/{zh-TW,en}/schedule.ts 的 person.seo.* 同步；tests/functions/schedulePersonEdge.test.ts 鎖住兩邊。
// functions 無法 import src/ 的 TS，所以這裡是複本。
import { withLang } from './locale.js';
import { hasSharedCache, invalidateShared, readShared, writeShared } from './d1-cache.js';
export const SCHEDULE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const PERSON_PATH_RE = /^\/schedule\/([^/]+)$/;
/** DB 查詢逾時：超過就當暫時錯誤回 SPA 殼，不讓 HTML 首位元組跟著卡住 */
export const PERSON_QUERY_TIMEOUT_MS = 2000;
/**
 * anonRpc 的逾時（個人頁相關 RPC 與名錄 RPC 共用）：相關區塊可有可無，不讓 HTML 首位元組多等太久；
 * 名錄 RPC 在資料庫內約 11 ms、回 240 KB，2.5 秒足夠（逾時會進 30 秒負快取，期間爬蟲拿到空殼）
 */
export const RPC_TIMEOUT_MS = 2500;
/** 查詢結果（含查無此人）在 edge 快取的秒數：擋住重複請求與隨機 slug 掃描放大成 DB 負載 */
export const PERSON_CACHE_TTL_S = 300;
// v4：streams 不再依 indexable 為 null（嵌入小工具要用）；舊格式的快取不會被讀到，最多 300 秒後自然過期
const CACHE_ORIGIN = 'https://multistreaming.org/__edge-cache/schedule-person/v4/';
/** 與頁面一致的時間範圍（src/features/schedule/personSource.ts、filters.ts；migration refresh_schedule_indexable 也用同一組） */
export const PERSON_RECENT_DAYS = 90;
export const PERSON_UPCOMING_DAYS = 7;
export const UPCOMING_GRACE_MS = 15 * 60 * 1000;
/** body 內文最多列幾場（接下來／最近各自） */
export const PERSON_BODY_LIST_LIMIT = 10;
/** 直播中＋排程最多取幾列（與頁面 personSource.ts 的 ACTIVE_LIMIT 一致） */
export const PERSON_ACTIVE_LIMIT = 100;
/** 可索引但場次資料拿不到時的快取秒數：短一點，別讓暫時失敗的薄內容掛 5 分鐘 */
export const PERSON_DEGRADED_CACHE_TTL_S = 30;
const DAY_MS = 86_400_000;
// D1 全球共用快取（lib/d1-cache.js）：存查詢回來的原始列，讀出時用當下時間重新整理。personQuery 的欄位改了要升版號
export const PERSON_SHARED_ROW_KEY = 'person-row/v2/';
export const PERSON_SHARED_RELATED_KEY = 'person-related/v1/';
/** 沒有直播、近期沒有排程的人可以放多久 */
export const PERSON_SHARED_IDLE_TTL_MS = 6 * 3_600_000;
/** 直播中、或排程時間剛過還沒更新狀態的人 */
export const PERSON_SHARED_ACTIVE_TTL_MS = 15 * 60_000;
/** 下一場快開始時的下限 */
const PERSON_SHARED_MIN_TTL_MS = 5 * 60_000;
/** 排程時間過了多久內仍視為「可能隨時開台」 */
const PERSON_SHARED_LATE_MS = 3 * 3_600_000;
export const PERSON_SHARED_RELATED_TTL_MS = DAY_MS;
/** Supabase 查不到時，D1 的舊資料最多舊到多久還能頂著用 */
export const PERSON_STALE_MAX_MS = DAY_MS;
const PERSON_RELATED_STALE_MAX_MS = 7 * DAY_MS;
const YT_CHANNEL_RE = /^UC[A-Za-z0-9_-]{22}$/;
const TWITCH_LOGIN_RE = /^[A-Za-z0-9_]{3,25}$/;
// platform_tbd 需要 migration 20261222022217 先套到目標庫（欄位不存在 PostgREST 回 400，個人頁會退回 SPA 殼）
const STREAM_COLS = 'title,status,platform,external_id,scheduled_start,time_tbd,platform_tbd,actual_start,actual_end,vod_id,vod_status';

/**
 * 預設查詢：anon key 走 PostgREST（vtubers 與 streams 本來就公開可讀，不需要 service_role）＋逾時。
 * 回傳 { ok, data }，失敗或逾時 ok=false。
 */
export async function anonSelect(env, path) {
    if (!env || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return { ok: false, data: null };
    try {
        const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
            headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(PERSON_QUERY_TIMEOUT_MS),
        });
        if (!res.ok) return { ok: false, data: null };
        return { ok: true, data: await res.json() };
    } catch {
        return { ok: false, data: null };
    }
}

/**
 * 一支查詢拿齊本人資料與內文要的場次（嵌入三個 streams 別名：直播中／排程、近 90 天結束、近 90 天結束的總數），
 * 查無此人、不可索引的頁也只花這一支 subrequest。場次條件與頁面 personSource.ts 相同（週表框、被合併的列不列）；
 * active 上限與頁面 ACTIVE_LIMIT 一致，最近只取內文要列的 10 筆，總數另外 count。
 */
export function personQuery(slug, now) {
    const since = encodeURIComponent(new Date(now - PERSON_RECENT_DAYS * DAY_MS).toISOString());
    const visible = (alias) => `&${alias}.is_schedule_frame=eq.false&${alias}.merged_with=is.null`;
    const ended = (alias) => `${visible(alias)}&${alias}.status=eq.ended&${alias}.actual_end=gte.${since}`;
    return `vtubers?select=name,img_url,schedule_indexable,youtube_channel_id,twitch_channel_id,`
        + `active:streams(${STREAM_COLS}),recent:streams(${STREAM_COLS}),recent_count:streams(count)`
        + `&slug=eq.${encodeURIComponent(slug)}&limit=1`
        + `${visible('active')}&active.status=in.(scheduled,live)&active.order=scheduled_start.asc.nullsfirst&active.limit=${PERSON_ACTIVE_LIMIT}`
        + `${ended('recent')}&recent.order=actual_end.desc&recent.limit=${PERSON_BODY_LIST_LIMIT}`
        + ended('recent_count');
}

/**
 * 從 personQuery 的那一列整理出內文要的場次：{ live, upcoming, recent, recentTotal, upcomingTotal }；
 * 嵌入資料形狀不對（理論上不會）回 null，呼叫端只輸出基本資訊。
 */
export function personStreamsFromRow(row, now) {
    if (!Array.isArray(row?.active) || !Array.isArray(row?.recent)) return null;
    const until = now + PERSON_UPCOMING_DAYS * DAY_MS;
    const live = [];
    const upcoming = [];
    for (const s of row.active) {
        if (!s || typeof s !== 'object') continue;
        if (s.status === 'live') live.push(pickStream(s));
        else if (s.status === 'scheduled') {
            const t = Date.parse(s.scheduled_start);
            // 時間未定場次（scheduled_start 存台北當天 00:00）到當天結束前都算接下來；一般場次照舊 15 分鐘寬限（與 src/features/schedule/filters.ts isPastScheduled 一致）
            const notPast = s.time_tbd === true ? t + DAY_MS > now : t + UPCOMING_GRACE_MS >= now;
            if (Number.isFinite(t) && notPast && t <= until) upcoming.push(pickStream(s));
        }
    }
    // 查詢依 scheduled_start 排序，時間未定場次會排在當天最前面：改排到當天最後（與頁面 personSource.ts 一致）
    const sortKey = (x) => Date.parse(x.start) + (x.tbd ? DAY_MS - 1 : 0);
    upcoming.sort((a, b) => sortKey(a) - sortKey(b));
    const recent = row.recent.filter((s) => s && typeof s === 'object' && s.actual_end).map(pickStream);
    const total = Number(row.recent_count?.[0]?.count);
    return {
        live: live.slice(0, PERSON_BODY_LIST_LIMIT),
        upcoming: upcoming.slice(0, PERSON_BODY_LIST_LIMIT),
        recent,
        recentTotal: Number.isFinite(total) ? total : recent.length,
        upcomingTotal: upcoming.length,
    };
}

function pickStream(s) {
    const out = {
        title: typeof s.title === 'string' ? s.title.slice(0, 300) : '',
        platform: s.platform === 'twitch' ? 'twitch' : 'youtube',
        start: s.actual_start ?? s.scheduled_start ?? null,
    };
    // YouTube 的 VOD 就是 external_id（post:／sub: 來源沒有影片）
    if (s.platform !== 'twitch' && typeof s.external_id === 'string' && !/^(post|sub):/.test(s.external_id)) out.video_id = s.external_id;
    // 時間未定：還沒開台（沒有 actual_start）時 start 只是存放用的台北 00:00，內文只寫日期
    if (s.time_tbd === true && !s.actual_start) out.tbd = true;
    // 平台未定：platform 是佔位值，開台前不能寫出來
    if (s.platform_tbd === true && s.status === 'scheduled') out.platformTbd = true;
    // VOD（只有 ended 且已查到）：內文的最近場次連到對應影片
    if (s.status === 'ended' && (s.vod_status === 'ok' || s.vod_status === 'missing')) {
        out.vod_status = s.vod_status;
        if (s.vod_status === 'ok' && typeof s.vod_id === 'string') out.vod_id = s.vod_id;
    }
    return out;
}

export const SCHEDULE_PERSON_SEO = {
    'zh-TW': {
        title: '{{name}} 開台時間與直播週表 - MultiStream Hub',
        description: '{{name}} 的開台週表：正在直播、接下來 7 天的待機室與 Twitch 週表，以及最近 90 天的直播紀錄。',
    },
    en: {
        title: '{{name}} stream schedule and live times - MultiStream Hub',
        description: '{{name}}’s stream schedule: live now, YouTube waiting rooms and Twitch schedule for the next 7 days, and streams from the last 90 days.',
    },
};

/**
 * YouTube 頭像（yt3.ggpht.com／yt3.googleusercontent.com）網址帶尺寸參數 =s88-…，
 * 當 og:image 或大頭像太小；改成 400px。其他來源原樣回傳。與 src/features/schedule/streamLinks.ts 的 largerAvatar 相同。
 */
export function largerAvatar(url) {
    return /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(url) ? url.replace(/=s\d+-/, '=s400-') : url;
}

/**
 * 個人頁 body 內文的文案。與 src/i18n/locales/{zh-TW,en}/schedule.ts 同 key 的值一致（測試鎖）：
 * schedule＝title、live＝person.live、upcoming＝person.upcoming、recent＝person.recent、
 * youtube／twitch＝person.openYouTube／person.openTwitch、summary＝person.seo.summary、timeTbd＝card.timeTbd、platformTbd＝card.platformTbd。
 * tz 只有 edge 用（前端依裝置時區顯示，不需要標）。
 */
export const SCHEDULE_PERSON_BODY = {
    'zh-TW': {
        schedule: '開台週表',
        live: '正在直播',
        upcoming: '接下來 7 天',
        recent: '最近 90 天',
        youtube: 'YouTube 頻道',
        twitch: 'Twitch 頻道',
        summary: '{{name}}：近 90 天開台 {{recent}} 次，接下來 7 天有 {{upcoming}} 場排程。',
        timeTbd: '時間未定',
        platformTbd: '平台未定',
        tz: '時間為台北時間（UTC+8）',
        locale: 'zh-TW',
        related: { agency: '{{name}} 的其他成員', neighbors: '同時段常開台的 VTuber' },
        directory: 'VTuber 名錄',
    },
    en: {
        schedule: 'Stream Schedule',
        live: 'Live now',
        upcoming: 'Next 7 days',
        recent: 'Last 90 days',
        youtube: 'YouTube channel',
        twitch: 'Twitch channel',
        summary: '{{name}} — streams in the last 90 days: {{recent}}; scheduled in the next 7 days: {{upcoming}}.',
        timeTbd: 'Time TBD',
        platformTbd: 'Platform TBD',
        tz: 'Times are in Taipei time (UTC+8)',
        locale: 'en-US',
        related: { agency: 'More from {{name}}', neighbors: 'VTubers who often stream at the same time' },
        directory: 'VTuber directory',
    },
};

/** 與 supabase-server.js 的 rpc 同介面，但用 anon key（相關／名錄 RPC 已 grant 給 anon；edge 不需要 service_role） */
export async function anonRpc(env, fn, args = {}) {
    if (!env || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return { ok: false, data: null };
    try {
        const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
            method: 'POST',
            headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(args),
            signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
        });
        if (!res.ok) return { ok: false, data: null };
        return { ok: true, data: await res.json() };
    } catch {
        return { ok: false, data: null };
    }
}

const isPersonRef = (p) => p && typeof p === 'object' && typeof p.slug === 'string' && SCHEDULE_SLUG_RE.test(p.slug) && typeof p.name === 'string';

/** 把 schedule_person_related 的回傳整理成內文要的形狀；不是物件或兩個清單都空就回 null（整段不輸出） */
export function personRelatedFromRpc(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const siblings = Array.isArray(data.siblings) ? data.siblings.filter(isPersonRef).map((p) => ({ slug: p.slug, name: String(p.name).slice(0, 120), img_url: typeof p.img_url === 'string' ? p.img_url : null, group: typeof p.group === 'string' ? p.group : null })) : [];
    const neighbors = Array.isArray(data.neighbors) ? data.neighbors.filter(isPersonRef).map((p) => ({ slug: p.slug, name: String(p.name).slice(0, 120), img_url: typeof p.img_url === 'string' ? p.img_url : null, last_live_at: typeof p.last_live_at === 'string' ? p.last_live_at : null })) : [];
    const agency = data.agency && typeof data.agency === 'object' && typeof data.agency.name === 'string' ? { name: data.agency.name.slice(0, 120) } : null;
    if (!siblings.length && !neighbors.length) return null;
    return { agency, siblings, neighbors };
}

const fillVars = (tpl, vars) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? String(vars[k]) : ''));

/** 依語言產生個人頁的 title／description；有場次資料時 description 最前面放一句場次摘要（每頁內容不同） */
export function schedulePersonMeta(lang, name, streams = null) {
    const tpl = SCHEDULE_PERSON_SEO[lang] ?? SCHEDULE_PERSON_SEO.en;
    const fill = (s) => s.split('{{name}}').join(name);
    // 摘要句放最前面：搜尋結果約 155 字就截斷，每頁不同的那句不能被截掉
    const description = streams ? `${personSummary(lang, name, streams)} ${fill(tpl.description)}` : fill(tpl.description);
    return { title: fill(tpl.title), description };
}

/** 場次摘要句：近 90 天開台 N 次，接下來 7 天有 K 場排程 */
export function personSummary(lang, name, streams) {
    const t = SCHEDULE_PERSON_BODY[lang] ?? SCHEDULE_PERSON_BODY.en;
    return fillVars(t.summary, { name, recent: streams.recentTotal ?? streams.recent.length, upcoming: streams.upcomingTotal ?? streams.upcoming.length });
}

export function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// 台北時間（台灣沒有日光節約）；formatter 依語言各建一次
const TIME_FMT = {
    'zh-TW': new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }),
    en: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }),
};
// 時間未定場次只寫日期（台北）
const DATE_FMT = {
    'zh-TW': new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', weekday: 'short' }),
    en: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', month: 'short', day: 'numeric', weekday: 'short' }),
};
const TAIPEI_DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });

/** 已結束場次的 VOD 網址（與 src/features/schedule/streamLinks.ts vodUrl 同規則；person 帶 youtube／twitch 頻道 id） */
export function vodUrlFor(s, person) {
    if (s.platform === 'twitch') {
        if (s.vod_id) return `https://www.twitch.tv/videos/${encodeURIComponent(s.vod_id)}`;
        return person.twitch ? `https://www.twitch.tv/${person.twitch}/videos` : null;
    }
    // 沒有影片 id（社群週表／投稿）或存檔已消失：連頻道的直播列表
    if (s.vod_status === 'missing' || !s.video_id) return person.youtube ? `https://www.youtube.com/channel/${person.youtube}/streams` : null;
    return `https://www.youtube.com/watch?v=${encodeURIComponent(s.video_id)}`;
}

function streamItem(lang, s, person = null) {
    const t = s.start ? Date.parse(s.start) : NaN;
    let when = '';
    if (Number.isFinite(t) && s.tbd) {
        // datetime 只放日期（YYYY-MM-DD）：放完整 ISO 會變成不實的 00:00 開始時間
        const label = (SCHEDULE_PERSON_BODY[lang] ?? SCHEDULE_PERSON_BODY.en).timeTbd;
        when = `<time datetime="${escapeHtml(TAIPEI_DAY_FMT.format(t))}">${escapeHtml((DATE_FMT[lang] ?? DATE_FMT.en).format(t))}</time> ${escapeHtml(label)} `;
    } else if (Number.isFinite(t)) {
        when = `<time datetime="${escapeHtml(new Date(t).toISOString())}">${escapeHtml((TIME_FMT[lang] ?? TIME_FMT.en).format(t))}</time> `;
    }
    const body = SCHEDULE_PERSON_BODY[lang] ?? SCHEDULE_PERSON_BODY.en;
    const platform = s.platformTbd ? body.platformTbd : s.platform === 'twitch' ? 'Twitch' : 'YouTube';
    const title = escapeHtml(s.title || (s.platformTbd ? body.schedule : platform));
    const href = person ? vodUrlFor(s, person) : null;
    return `<li>${when}${href ? `<a href="${escapeHtml(href)}" rel="noopener" target="_blank">${title}</a>` : title}（${escapeHtml(platform)}）</li>`;
}

function streamSection(heading, items) {
    if (!items.length) return '';
    return `<section class="mt-8"><h2 class="text-lg font-semibold">${escapeHtml(heading)}</h2><ul class="mt-2 space-y-1 text-sm">${items.join('')}</ul></section>`;
}

/**
 * 個人頁的 body 內文（放進 <div id="root">，讓不跑 JS 的爬蟲與第一波索引看得到這一頁獨有的內容）。
 * 前端掛載時 #root 會被 replaceChildren() 清掉再 createRoot（src/boot.tsx 的 canHydrate：shell 沒有 data-prerender-lang），
 * 所以這段不必和 React 輸出一致；外層 min-h-svh 讓 React 接手前後頁尾位置不跳。
 * 所有資料庫字串都經 escapeHtml。
 */
export function renderPersonBodyHtml(lang, person, slug) {
    const t = SCHEDULE_PERSON_BODY[lang] ?? SCHEDULE_PERSON_BODY.en;
    const name = escapeHtml(person.name);
    const parts = [
        // 麵包屑連結留在同一語言版（/zh-TW/...），爬蟲在中文頁的內鏈才不會跳回英文版；名錄是個人頁之間的樞紐
        `<nav aria-label="breadcrumb" class="text-sm text-muted-foreground"><a href="${withLang(lang, '/')}">MultiStream Hub</a> › <a href="${withLang(lang, '/schedule')}">${escapeHtml(t.schedule)}</a> › <a href="${withLang(lang, '/vtubers')}">${escapeHtml(t.directory)}</a> › <a href="${withLang(lang, `/schedule/${escapeHtml(slug)}`)}" aria-current="page">${name}</a></nav>`,
        `<h1 class="mt-4 text-3xl font-bold">${name}</h1>`,
    ];
    // 內文是給搜尋引擎的：noindex 頁不放場次（streams 本身仍會算，嵌入小工具 functions/embed/ 要用）
    const s = person.indexable === false ? null : person.streams;
    if (s) {
        parts.push(`<p class="mt-2 text-muted-foreground">${escapeHtml(personSummary(lang, person.name, s))}</p>`);
        parts.push(streamSection(t.live, s.live.map((x) => streamItem(lang, x))));
        parts.push(streamSection(t.upcoming, s.upcoming.map((x) => streamItem(lang, x))));
        parts.push(streamSection(t.recent, s.recent.map((x) => streamItem(lang, x, person))));
        if (s.live.length || s.upcoming.length || s.recent.length) parts.push(`<p><small>${escapeHtml(t.tz)}</small></p>`);
    }
    // 內鏈區塊：同公司／同團、同時段常開台（資料來自 schedule_person_related；沒有就整段不出）
    const r = person.related;
    if (r) {
        const personItem = (p, extra) => `<li><a href="${withLang(lang, `/schedule/${escapeHtml(p.slug)}`)}">${escapeHtml(p.name)}</a>${extra ? ` <small class="text-muted-foreground">${escapeHtml(extra)}</small>` : ''}</li>`;
        if (r.siblings.length) {
            const heading = fillVars(t.related.agency, { name: r.agency?.name ?? '' }).trim();
            parts.push(`<section class="mt-8"><h2 class="text-lg font-semibold">${escapeHtml(heading)}</h2><ul class="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">${r.siblings.map((p) => personItem(p, p.group)).join('')}</ul></section>`);
        }
        if (r.neighbors.length) {
            parts.push(`<section class="mt-8"><h2 class="text-lg font-semibold">${escapeHtml(t.related.neighbors)}</h2><ul class="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">${r.neighbors.map((p) => personItem(p, null)).join('')}</ul></section>`);
        }
    }
    const links = [];
    if (person.youtube) links.push(`<a href="https://www.youtube.com/channel/${escapeHtml(person.youtube)}" rel="noopener" target="_blank">${escapeHtml(t.youtube)}</a>`);
    if (person.twitch) links.push(`<a href="https://www.twitch.tv/${escapeHtml(person.twitch)}" rel="noopener" target="_blank">${escapeHtml(t.twitch)}</a>`);
    if (links.length) parts.push(`<p class="mt-8 text-sm">${links.join(' · ')}</p>`);
    return `<div class="min-h-svh"><main class="mx-auto max-w-5xl px-4 py-8">${parts.filter(Boolean).join('')}</main></div>`;
}

/** 這一列在 D1 可以直接用多久：越可能馬上變動的越短 */
export function personSharedTtlMs(row, now) {
    let ttl = PERSON_SHARED_IDLE_TTL_MS;
    for (const x of row?.active ?? []) {
        if (x?.status === 'live') return PERSON_SHARED_ACTIVE_TTL_MS;
        // 時間未定的場次沒有確切時刻，不影響
        if (x?.status !== 'scheduled' || x.time_tbd === true) continue;
        const wait = Date.parse(x.scheduled_start) - now;
        if (!Number.isFinite(wait)) continue;
        if (wait > 0) ttl = Math.min(ttl, Math.max(wait, PERSON_SHARED_MIN_TTL_MS));
        else if (-wait <= PERSON_SHARED_LATE_MS) ttl = Math.min(ttl, PERSON_SHARED_ACTIVE_TTL_MS);
    }
    return ttl;
}

/** D1 的一筆 → { data, storedAt, expiresAt }；沒有或內容壞掉回 null */
function sharedEntry(map, key) {
    const e = map.get(key);
    if (!e) return null;
    try {
        const data = JSON.parse(e.value);
        return data && typeof data === 'object' ? { data, storedAt: e.storedAt, expiresAt: e.expiresAt } : null;
    } catch {
        return null;
    }
}

function foundFromRow(row, now) {
    return {
        kind: 'found',
        name: String(row.name),
        image: typeof row.img_url === 'string' && /^https:\/\//.test(row.img_url) ? largerAvatar(row.img_url) : null,
        indexable: row.schedule_indexable === true,
        youtube: typeof row.youtube_channel_id === 'string' && YT_CHANNEL_RE.test(row.youtube_channel_id) ? row.youtube_channel_id : null,
        twitch: typeof row.twitch_channel_id === 'string' && TWITCH_LOGIN_RE.test(row.twitch_channel_id) ? row.twitch_channel_id.toLowerCase() : null,
        streams: personStreamsFromRow(row, now),
        related: null,
    };
}

/**
 * 解析 /schedule/<slug>：
 *   - { kind: 'none' }：不是個人頁網址（交回原本的白名單流程）
 *   - { kind: 'redirect', location }：大小寫或百分比編碼和正規網址不同 → 301（canonical 只有一個）
 *   - { kind: 'notfound' }：slug 不合規則或查無此人 → 真 404
 *   - { kind: 'found', name, image, indexable, youtube, twitch, streams }（streams 見 personStreamsFromRow；嵌入資料異常為 null；不可索引者也有，但個人頁內文不列）
 *   - { kind: 'error' }：查詢失敗或逾時 → 呼叫端照常回 SPA 殼（不能因暫時性錯誤回 404；個人頁本來就一律 noindex）
 * found／notfound 會放進 edge 快取（cache 為 caches.default；測試或沒有 Cache API 時傳 null）。
 *
 * 有 D1 binding 時多一層全球共用快取（只存查得到的人的原始列與相關區塊）。shared：
 *   - maxAgeMs：呼叫端接受多舊的場次資料，預設與 edge 快取相同（嵌入小工具要新）；個人頁 SSR 傳 Infinity＝照該筆自己的 TTL
 *   - waitUntil：寫入 D1 交給它，不拖慢回應
 * Supabase 查詢失敗而 D1 有 24 小時內的舊資料時回舊資料（不再宣稱「直播中」）並標 stale: true，呼叫端的快取要跟著縮短；這裡只在本機房快取 30 秒。
 */
export async function resolveSchedulePerson(env, rawPath, queryFn = anonSelect, cache = globalThis.caches?.default ?? null, relatedFn = anonRpc, shared = {}) {
    const m = PERSON_PATH_RE.exec(rawPath);
    if (!m) return { kind: 'none' };
    let slug;
    try {
        slug = decodeURIComponent(m[1]).toLowerCase();
    } catch {
        return { kind: 'notfound' };
    }
    if (!SCHEDULE_SLUG_RE.test(slug)) return { kind: 'notfound' };
    if (m[1] !== slug) return { kind: 'redirect', location: `/schedule/${slug}` };

    const cacheKey = new Request(CACHE_ORIGIN + slug);
    if (cache) {
        const hit = await cache.match(cacheKey).catch(() => null);
        if (hit) {
            const cached = await hit.json().catch(() => null);
            if (cached && (cached.kind === 'found' || cached.kind === 'notfound')) return cached;
        }
    }

    const now = Date.now();
    const maxAgeMs = shared.maxAgeMs ?? PERSON_CACHE_TTL_S * 1000;
    const later = async (p) => { if (shared.waitUntil) shared.waitUntil(p); else await p; };
    const rowKey = PERSON_SHARED_ROW_KEY + slug;
    const relatedKey = PERSON_SHARED_RELATED_KEY + slug;
    const stored = await readShared(env, [rowKey, relatedKey]);
    const storedRow = sharedEntry(stored, rowKey);

    let row;
    let dataAt = now; // 這份場次資料是什麼時候查的
    let stale = false; // Supabase 查不到、拿舊資料頂著
    if (storedRow && now < storedRow.expiresAt && now - storedRow.storedAt <= maxAgeMs) {
        row = storedRow.data;
        dataAt = storedRow.storedAt;
    } else {
        const res = await queryFn(env, personQuery(slug, now));
        if (res.ok && Array.isArray(res.data)) {
            row = res.data[0];
            // 查無此人不寫進 D1（亂掃 slug 會耗掉寫入額度）；原本有、現在沒了就讓舊資料失效
            if (!row) {
                if (storedRow) await later(invalidateShared(env, rowKey, now));
            } else if (hasSharedCache(env) && Array.isArray(row.active) && Array.isArray(row.recent)) {
                await later(writeShared(env, rowKey, JSON.stringify(row), { startedAt: now, ttlMs: personSharedTtlMs(row, now) }));
            }
        } else {
            if (!storedRow || now - storedRow.storedAt > PERSON_STALE_MAX_MS) return { kind: 'error' };
            row = storedRow.data;
            dataAt = storedRow.storedAt;
            stale = true;
        }
    }

    let result = { kind: 'notfound' };
    let relatedFailed = false;
    if (row) {
        result = foundFromRow(row, now);
        if (stale) {
            result.stale = true;
            if (result.streams) result.streams.live = [];
        }
        // 內鏈區塊（同團／同時段）：主查詢先回、確定可索引才發第二支（查無此人／不可索引的掃描路徑維持 1 支 subrequest）；
        // 逾時 RPC_TIMEOUT_MS，最壞首位元組多等 2.5 秒；失敗就不出這段，不影響本頁狀態
        if (result.indexable) {
            const storedRelated = sharedEntry(stored, relatedKey);
            let data = null;
            if (storedRelated && now < storedRelated.expiresAt) {
                data = storedRelated.data;
            } else {
                // 主查詢剛失敗就不再多打一次
                const rel = stale ? null : await relatedFn(env, 'schedule_person_related', { p_slug: slug }).catch(() => null);
                if (rel && rel.ok) {
                    data = rel.data;
                    if (hasSharedCache(env) && personRelatedFromRpc(data)) {
                        await later(writeShared(env, relatedKey, JSON.stringify(data), { startedAt: now, ttlMs: PERSON_SHARED_RELATED_TTL_MS }));
                    }
                } else if (storedRelated && now - storedRelated.storedAt <= PERSON_RELATED_STALE_MAX_MS) {
                    data = storedRelated.data;
                } else {
                    relatedFailed = true;
                }
            }
            result.related = relatedFailed ? null : personRelatedFromRpc(data);
        }
    }
    if (cache) {
        // 可索引卻沒拿到場次（嵌入資料異常）或相關 RPC 失敗時短暫快取，別讓暫時的薄內容掛滿 5 分鐘
        // 不可索引者現在也會被嵌入小工具用到：場次資料拿不到一律短快取
        const degraded = result.kind === 'found' && (!result.streams || (result.indexable && relatedFailed));
        // edge 快取是各呼叫端共用的：D1 拿來的場次資料只能放到「查詢時間＋5 分鐘」為止，更舊的不放（嵌入小工具會讀到）
        const left = PERSON_CACHE_TTL_S - Math.floor((now - dataAt) / 1000);
        const ttl = stale ? PERSON_DEGRADED_CACHE_TTL_S : Math.min(degraded ? PERSON_DEGRADED_CACHE_TTL_S : PERSON_CACHE_TTL_S, left);
        if (ttl > 0) {
            const body = new Response(JSON.stringify(result), {
                headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` },
            });
            await cache.put(cacheKey, body).catch(() => {});
        }
    }
    return result;
}
