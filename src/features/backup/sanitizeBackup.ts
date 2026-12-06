/**
 * 把匯入的備份內容整理成可以安全寫回本機的形狀。
 * 清單結構不對（不是陣列、項目缺 id／名稱／網址）整份拒收；其餘欄位型別不對就改成空值。
 * 壞值一旦寫進 localStorage，畫面渲染時會直接丟錯，整站白屏且重新整理也回不來。
 */

type Obj = Record<string, unknown>;
type Fix = (value: unknown) => unknown;

const isObject = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

const text = (v: unknown) => (typeof v === 'string' ? v : null);
/** 各處與雲端同步都用字串比對 id；手改檔裡的數字轉成字串 */
const idText = (v: unknown) => (typeof v === 'string' || Number.isFinite(v) ? String(v) : null);
const num = (v: unknown) => (Number.isFinite(v) ? v : null);
const timeText = (v: unknown) => text(v) ?? new Date().toISOString();

const PLATFORMS: unknown[] = ['twitch', 'youtube', 'other'];

const FAVORITE_FIELDS: Record<string, Fix> = {
    channelId: text, videoId: text, categoryId: idText,
    isLive: v => (typeof v === 'boolean' ? v : null),
    viewerCount: num, lastChecked: text, liveTitle: text, gameName: text, liveVideoId: text, liveUrl: text,
    tagIds: v => (Array.isArray(v) ? v.map(idText).filter(id => id !== null) : []),
    addedAt: timeText,
};
const CATEGORY_FIELDS: Record<string, Fix> = { createdAt: timeText };
const TAG_FIELDS: Record<string, Fix> = { color: v => text(v) ?? '#888888', order: v => num(v) ?? 0 };

/** 只改檔案裡有的欄位，舊版備份缺的欄位維持缺 */
function fixFields(item: Obj, fields: Record<string, Fix>): Obj {
    const out: Obj = { ...item };
    for (const [key, fix] of Object.entries(fields)) {
        if (key in out) out[key] = fix(out[key]);
    }
    return out;
}

function namedItem(raw: unknown, fields: Record<string, Fix>): Obj | null {
    if (!isObject(raw) || typeof raw.name !== 'string') return null;
    const id = idText(raw.id);
    return id === null ? null : { ...fixFields(raw, fields), id };
}

function favorite(raw: unknown): Obj | null {
    const item = namedItem(raw, FAVORITE_FIELDS);
    if (!item || typeof item.url !== 'string') return null;
    return { ...item, platform: PLATFORMS.includes(item.platform) ? item.platform : 'other' };
}

const LISTS: Record<string, (raw: unknown) => Obj | null> = {
    favoriteStreams: favorite,
    favoriteCategories: raw => namedItem(raw, CATEGORY_FIELDS),
    preference_tags: raw => namedItem(raw, TAG_FIELDS),
};

/** 回傳整理過的備份內容；不能匯入回傳 null */
export function sanitizeBackup(data: unknown): Obj | null {
    // 沒有 version 的檔案不會被套用任何內容，不能回報匯入成功
    if (!isObject(data) || !data.version) return null;
    if (data.userSettings != null && !isObject(data.userSettings)) return null;
    const out: Obj = { ...data };
    for (const [key, parse] of Object.entries(LISTS)) {
        const list = data[key];
        if (list == null) continue; // 舊版備份檔沒有這個欄位
        if (!Array.isArray(list)) return null;
        const items = list.map(parse);
        if (items.includes(null)) return null;
        out[key] = items;
    }
    return out;
}
