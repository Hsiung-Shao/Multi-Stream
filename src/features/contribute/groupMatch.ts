// 投稿表單與後台審核共用的團體名稱比對。
// 這裡的判斷只是畫面提示；真正的把關是核准函式 approve_vtuber_contribution（以 lower(btrim(name)) 找同名團體）。

/** parent_id：子團所屬的公司；公司本身是 null */
export type GroupInfo = { name: string; kind: string; nationality: string | null; parent_id: string | null };

export type GroupMatch =
    | { state: 'empty' }
    | { state: 'existing'; group: GroupInfo }
    | { state: 'new'; similar: GroupInfo[] };

const MAX_SIMILAR = 5;
const MIN_SIMILAR_CHARS = 2;

/** 同名：與核准函式一致，只忽略大小寫與前後空白 */
const exactKey = (s: string) => s.trim().toLowerCase();
/** 相近：另外把全形轉半形，並去掉空白、標點與符號（「Para≠dox ∞」「★」很難照打） */
const looseKey = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const length = (s: string) => [...s].length;

export function matchGroup(name: string, groups: GroupInfo[]): GroupMatch {
    const key = exactKey(name);
    if (!key) return { state: 'empty' };
    const group = groups.find((g) => exactKey(g.name) === key);
    if (group) return { state: 'existing', group };
    return { state: 'new', similar: similarGroups(looseKey(name), groups) };
}

/** 任一方包含另一方。公司排在子團前面（填「hololive」要先看到公司，不是 19 個子團），再來長度差小的在前，同長度差依名稱排 */
function similarGroups(key: string, groups: GroupInfo[]): GroupInfo[] {
    if (length(key) < MIN_SIMILAR_CHARS) return [];
    const hits: { group: GroupInfo; distance: number }[] = [];
    for (const group of groups) {
        const other = looseKey(group.name);
        if (length(other) < MIN_SIMILAR_CHARS || (!other.includes(key) && !key.includes(other))) continue;
        hits.push({ group, distance: Math.abs(length(other) - length(key)) });
    }
    hits.sort((a, b) => Number(!!a.group.parent_id) - Number(!!b.group.parent_id) || a.distance - b.distance || (a.group.name < b.group.name ? -1 : 1));
    return hits.slice(0, MAX_SIMILAR).map((h) => h.group);
}
