/**
 * /schedule「週表概況」的統計（純函式）：輸入週表 snapshot（/api/schedule/snapshot），輸出 src/data/schedule-overview.json。
 * snapshot 的 channels 只含「直播中、未來 7 天有排程、或 12 小時內剛播完」的實況主，所以這裡是「近期活躍」的名單，不是完整追蹤名單。
 *
 * 口徑：
 * - 頻道＝snapshot.channels 的每一位實況主（每位都有 YouTube；有 Twitch login 的另計）。
 * - 公司＝channel.agency（正式所屬）；合作藝人（collabs）不算進公司的人數，避免一人算兩家。
 * - 排行同數時依公司名排序，同一份 snapshot 重跑結果一樣。
 */

export const TOP_AGENCIES = 8;
const NATIONALITIES = ['TW', 'HK', 'MY', 'JP', 'KR'];

/** @param {unknown} snapshot @param {{ generatedAt: string }} opts */
export function buildScheduleOverview(snapshot, { generatedAt }) {
    const channels = snapshot && typeof snapshot === 'object' ? /** @type {any} */ (snapshot).channels : null;
    if (!channels || typeof channels !== 'object' || Array.isArray(channels)) throw new Error('snapshot: missing channels');
    const list = Object.values(channels).filter((c) => c && typeof c.name === 'string' && c.name.trim());
    if (list.length === 0) throw new Error('snapshot: no channels');

    /** @type {Record<string, number>} */
    const byNationality = Object.fromEntries([...NATIONALITIES, 'OTHER'].map((n) => [n, 0]));
    /** @type {Map<string, number>} */
    const agencies = new Map();
    const groups = new Set();
    let withTwitch = 0;
    for (const c of list) {
        const nat = NATIONALITIES.includes(c.nationality) ? c.nationality : 'OTHER';
        byNationality[nat]++;
        if (typeof c.twitch === 'string' && c.twitch) withTwitch++;
        if (typeof c.group === 'string' && c.group.trim()) groups.add(c.group.trim());
        if (typeof c.agency === 'string' && c.agency.trim()) {
            const a = c.agency.trim();
            agencies.set(a, (agencies.get(a) ?? 0) + 1);
        }
    }
    const topAgencies = [...agencies]
        .map(([name, count]) => ({ name, channels: count }))
        .sort((a, b) => b.channels - a.channels || a.name.localeCompare(b.name))
        .slice(0, TOP_AGENCIES);

    return {
        generatedAt,
        channels: list.length,
        withTwitch,
        byNationality,
        agencies: agencies.size,
        corporateChannels: [...agencies.values()].reduce((a, b) => a + b, 0),
        groups: groups.size,
        topAgencies,
    };
}
