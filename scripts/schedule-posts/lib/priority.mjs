// 企業勢優先：名冊排序、游標續掃、候選排序。純函式，vitest 直接測。

/**
 * 企業勢的 vtuber id 集合：本人所屬團體（含往上任一層父團）為 agency，或有效中的合作藝人關係（since/until 含當天）指向 agency 團體。
 * @param {{ groups: Array<{id,kind,parent_id}>, vtubers: Array<{id,group_id}>, links: Array<{vtuber_id,group_id,since?,until?}>, today: string }} p
 */
export function agencyVtuberIds({ groups, vtubers, links, today }) {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const cache = new Map();
  const isAgencyGroup = (id) => {
    if (id == null) return false;
    if (cache.has(id)) return cache.get(id);
    cache.set(id, false); // 防循環
    let cur = byId.get(id);
    let result = false;
    for (let i = 0; cur && i < 10; i++) {
      if (cur.kind === 'agency') {
        result = true;
        break;
      }
      cur = cur.parent_id ? byId.get(cur.parent_id) : null;
    }
    cache.set(id, result);
    return result;
  };
  const out = new Set();
  for (const v of vtubers) if (isAgencyGroup(v.group_id)) out.add(v.id);
  for (const l of links) {
    if (l.since && l.since > today) continue;
    if (l.until && l.until < today) continue;
    if (isAgencyGroup(l.group_id)) out.add(l.vtuber_id);
  }
  return out;
}

/** 游標鍵：企業勢 0:、個人勢 1: */
export const rosterKey = (c) => `${c.isAgency ? 0 : 1}:${c.externalId}`;

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 企業勢在前，同組依 externalId；回傳新陣列 */
export function sortRoster(roster) {
  return [...roster].sort((a, b) => cmp(rosterKey(a), rosterKey(b)));
}

/** 從游標之後的第一個名冊位置；null、舊格式、已過最後一個 → 0 */
export function resumeIndex(roster, cursor) {
  if (typeof cursor !== 'string' || !/^[01]:/.test(cursor)) return 0;
  const i = roster.findIndex((c) => cmp(rosterKey(c), cursor) > 0);
  return i === -1 ? 0 : i;
}

/** 連續這麼多輪都 404 才當成帳號真的不在了，改成一週查一次（單次 404 不可靠，見 xposts.mjs） */
const X_NOT_FOUND_ROUNDS = 6;
const X_NOT_FOUND_RECHECK_MS = 7 * 86400e3;

/**
 * 這一輪要掃的 X 帳號：上次成功超過 intervalMs 的。最久沒「嘗試」的先掃（失敗的帳號排到後面，不會每輪都卡在同一批），
 * 同樣沒掃過的企業勢在前。沒掃到或失敗的自動留到下一輪。
 * @param {Record<string, { okAt?: string, triedAt?: string, notFound?: number }>} accounts state.xAccounts（鍵＝小寫 handle）
 */
export function dueXPeople(people, accounts, { now, intervalMs }) {
  const stateOf = (p) => accounts[p.handle.toLowerCase()] ?? {};
  const at = (iso) => (iso ? Date.parse(iso) : 0);
  return people
    .filter((p) => {
      const s = stateOf(p);
      return (s.notFound ?? 0) >= X_NOT_FOUND_ROUNDS ? now - at(s.triedAt) >= X_NOT_FOUND_RECHECK_MS : now - at(s.okAt) >= intervalMs;
    })
    .sort((a, b) => at(stateOf(a).triedAt) - at(stateOf(b).triedAt) || Number(!!b.isAgency) - Number(!!a.isAgency) || cmp(a.handle.toLowerCase(), b.handle.toLowerCase()));
}

/** 候選的讀圖順序：企業勢在前，同組新貼文在前（一輪讀不完時先讀本週的）；寫入順序由 apply 另外依發文時間排。回傳新陣列 */
export function sortCandidates(candidates) {
  return [...candidates].sort((a, b) => Number(!!b.isAgency) - Number(!!a.isAgency) || b.postDate - a.postDate);
}

/**
 * freshMs 內掃過的 YouTube 頻道數。游標前面的頻道是這一圈掃的，這一圈拖太久就不能再算最近掃過，只認這一輪成功的。
 * @param {{ total: number, endIdx: number, okThisRound: number, failed: number, lapStartedAt?: string | null, lapFinishedAt?: string | null }} r
 */
export function youtubeFreshCount(r, now, freshMs) {
  const fresh = (iso) => !!iso && now - Date.parse(iso) < freshMs;
  if (fresh(r.lapFinishedAt)) return Math.max(0, r.total - r.failed);
  return fresh(r.lapStartedAt) ? Math.max(0, r.endIdx - r.failed) : r.okThisRound;
}
