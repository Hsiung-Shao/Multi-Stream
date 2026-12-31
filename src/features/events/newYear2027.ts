// 2026→2027 跨年直播專區（限時）：週表頁與空畫布觀看首頁共用的資料與純函式。
// 晚會、煙火、海外景點不在 vtubers 主表，所以用這份人工核對的靜態清單（2026-12-31 19:02～19:04 逐一確認過）；
// VTuber 個人跨年台直接從週表 snapshot 依標題挑，會跟著排程更新。
// EVENT_END 之後 isEventActive 回 false，兩處入口自動消失；之後可以整個資料夾刪掉。

import type { ScheduleChannel, ScheduleSnapshot, ScheduleStream } from '../schedule/types';
import { canvasInput } from '../schedule/streamLinks';

/** 紐約降球（台灣時間 1/1 13:00）結束後收掉 */
export const EVENT_END = Date.parse('2027-01-01T14:00:00+08:00');
export const isEventActive = (now: number) => now < EVENT_END;

export const NYE_CATEGORIES = ['special', 'vtuber', 'concert', 'fireworks', 'world'] as const;
export type NyeCategory = (typeof NYE_CATEGORIES)[number];

export interface NyeEntry {
    category: NyeCategory;
    stream: ScheduleStream;
    channel: ScheduleChannel | undefined;
}

/** [YouTube 影片 ID, 開播, 預計結束, 頻道, 中文標題, 英文標題]；時間是台灣時間，省略日期的寫法見 at() */
type Row = readonly [id: string, start: string, end: string, channel: string, zh: string, en: string];

/** 'D HH:MM'：D 是 31（12/31）或 1（1/1），台灣時間 */
function at(s: string): string {
    const [day, clock] = s.split(' ');
    return `${day === '31' ? '2026-12-31' : '2027-01-01'}T${clock}:00+08:00`;
}

const ROWS: Record<Exclude<NyeCategory, 'vtuber'>, readonly Row[]> = {
    special: [
        ['1hEmuJOxNTI', '31 14:30', '1 02:30', 'hololive', '年末特番＋COUNTDOWN LIVE（演唱會台灣 21:30）', 'Year-end special + COUNTDOWN LIVE'],
        ['HBLuL8XS-8U', '31 18:58', '1 00:00', 'にじさんじ', '學院24時 最強班級決定戰 體育祭', 'Nijisanji Gakuin 24 Ji: Sports Festival'],
        ['iVuwTlj6zGc', '31 17:30', '1 00:30', '人偶・薩賓娜', '百人 VTuber 跨年節目（上半場）', '100 VTubers New Year show (part 1)'],
        ['xrU0oRKF3AY', '31 18:58', '31 20:30', '舒狐', 'ReLive Project 接力跨年 第三棒', 'ReLive Project relay #3'],
        ['c39ih0HtIfY', '31 20:00', '31 22:00', '咲鼠', 'ReLive Project 接力跨年：望樓年末厄運處理事務所', 'ReLive Project relay'],
        ['P8NZI1q23M8', '31 22:00', '31 23:30', '梅迪歐', 'ReLive Project 接力跨年 第六棒', 'ReLive Project relay #6'],
        ['tMjUgSMANTI', '31 22:00', '1 01:30', '515', '515 跨年煙火晚會', '515 New Year fireworks party'],
        ['IXv3nnQ7fZ0', '31 23:00', '1 01:00', '諾櫻', 'ReLive Project 接力跨年 最後一小時', 'ReLive Project relay: the last hour'],
        ['TX3GKG9T2pI', '31 23:15', '1 01:00', '文野環', '除夜之鐘 える × 文野環', 'New Year bell: Elu × Fumino Tamaki'],
        ['_8J3yeGuQ9E', '1 00:30', '1 03:00', 'ReLive Project', 'ReLive Project 接力跨年 第八棒', 'ReLive Project relay #8'],
        ['eI1u-P1z524', '1 00:30', '1 08:00', '人偶・薩賓娜', '百人 VTuber 跨年節目（下半場）', '100 VTubers New Year show (part 2)'],
    ],
    concert: [
        ['CxXm4gmvFmE', '31 18:50', '1 01:00', '臺北市政府', '台北最HIGH新年城', 'Taipei New Year party'],
        ['QpAJGpK2OU0', '31 18:40', '1 01:00', '壹電視', '高雄夢時代 雄嗨趴', 'Kaohsiung Dream Mall party'],
        ['zPhqwstPvJU', '31 18:50', '1 00:30', '中視新聞', '桃園跨年晚會', 'Taoyuan New Year concert'],
        ['ARreFcj_WFk', '31 18:55', '1 01:00', '三立新聞網', '台中水湳跨年晚會', 'Taichung New Year concert'],
        ['sKKEEsO1cRU', '31 17:58', '1 00:45', 'TVBS NEWS', '台南好YOUNG跨年晚會', 'Tainan New Year concert'],
        ['TpoWVegk_-Q', '31 18:55', '31 21:15', '東森新聞', '新北淡水跨河煙火晚會', 'New Taipei Tamsui concert'],
        ['0ha4RoP9cfY', '31 19:01', '1 00:30', '新竹縣政府', '大新竹跨年晚會', 'Hsinchu New Year concert'],
        ['gPkW6v9b_Uk', '31 18:57', '1 01:00', '東森新聞', '彰化田中跨年晚會', 'Changhua Tianzhong concert'],
        ['K40ILwr9-yk', '31 18:23', '1 00:30', '嘉義+1', '嘉義市跨年晚會', 'Chiayi City New Year concert'],
        ['ZedaDD-tmMY', '31 18:47', '1 00:30', '宜蘭市公所', '宜蘭市跨年晚會', 'Yilan City New Year concert'],
        ['nKZtpu-kq9U', '31 18:55', '1 00:30', '東森新聞', '花蓮跨年演唱會', 'Hualien New Year concert'],
        ['tE_Ggfhwon0', '31 17:25', '1 01:15', '臺東縣政府', '台東跨年晚會', 'Taitung New Year concert'],
        ['reytmFj6WWA', '31 21:00', '1 01:00', '三立新聞網', '台中麗寶跨年演唱會', 'Taichung Lihpao concert'],
        ['_7i8vI_mVuI', '31 16:00', '1 01:00', '民視新聞網', '全台跨年連線', 'Taiwan-wide countdown coverage'],
        ['o6DfLL0G7I0', '31 17:00', '1 01:00', 'TVBS NEWS', '全台跨年連線', 'Taiwan-wide countdown coverage'],
    ],
    fireworks: [
        ['-6fN3CMpabQ', '31 20:27', '31 21:00', '台視新聞', '淡江大橋跨河煙火', 'Danjiang Bridge fireworks'],
        ['eU_FmspT3F4', '31 23:50', '1 00:30', '台視新聞', '台北101煙火 360 秒', 'Taipei 101 fireworks'],
        ['yEp1J9SnHts', '31 23:50', '1 00:30', '民視新聞網', '台北101煙火', 'Taipei 101 fireworks'],
        ['nnx5s6DxuoE', '31 23:50', '1 00:30', '台視新聞', '高雄義大煙火 999 秒', 'E-DA World fireworks, Kaohsiung'],
        ['PSFGwBnU3FQ', '31 23:50', '1 00:30', '民視新聞網', '劍湖山 888 秒煙火與無人機', 'Janfusun fireworks and drones'],
        ['GkcLrqp0MKs', '1 05:30', '1 08:30', '民視新聞網', '阿里山日出印象音樂會', 'Alishan first sunrise concert'],
    ],
    world: [
        ['mz-QvjKEcxs', '31 17:41', '31 21:45', 'ABC', '雪梨港煙火（台灣 21:00 跨年）', 'Sydney Harbour fireworks'],
        ['9teHCN0otDg', '31 18:18', '1 05:00', 'ウェザーニュース', '東京淺草寺（台灣 23:00 跨年）', 'Senso-ji, Tokyo'],
        ['rvCH8Os1CtA', '31 22:30', '31 23:45', 'The Sun', '首爾樂天世界塔煙火（台灣 23:00 跨年）', 'Lotte World Tower, Seoul'],
        ['sG7hukWNFzU', '31 23:15', '1 00:45', 'NDTV World', '香港維多利亞港煙火', 'Victoria Harbour, Hong Kong'],
        ['SLePpV1rc-I', '31 18:25', '1 01:45', 'centralwOrld', '曼谷 centralwOrld（台灣 01:00 跨年）', 'centralwOrld, Bangkok'],
        ['gb88OJ8A-IM', '31 17:49', '1 01:45', 'ICONSIAM', '曼谷 ICONSIAM（台灣 01:00 跨年）', 'ICONSIAM, Bangkok'],
        ['GrbY6146PpE', '1 03:30', '1 04:45', 'NDTV World', '杜拜哈里發塔（台灣 04:00 跨年）', 'Burj Khalifa, Dubai'],
        ['M-HzzLqE8O0', '1 08:00', '1 08:45', 'BBC', '倫敦煙火（台灣 08:00 跨年）', 'London fireworks'],
        ['1pfJJ2zwwmg', '1 11:00', '1 13:45', 'Associated Press', '紐約時報廣場降球（台灣 13:00 跨年）', 'Times Square ball drop, New York'],
    ],
};

const startOf = (s: ScheduleStream) => Date.parse(s.actual_start ?? s.scheduled_start ?? '') || 0;
const byLiveThenStart = (a: NyeEntry, b: NyeEntry) =>
    Number(b.stream.status === 'live') - Number(a.stream.status === 'live') || startOf(a.stream) - startOf(b.stream);

/** 靜態清單：過了預計結束就拿掉；狀態只依時間推算，沒有向 YouTube 查 */
function curated(category: Exclude<NyeCategory, 'vtuber'>, now: number, lang: string): NyeEntry[] {
    return ROWS[category]
        .filter(([, , end]) => now < Date.parse(at(end)))
        .map(([id, start, , name, zh, en]): NyeEntry => ({
            category,
            stream: {
                vtuber_id: `nye:${id}`,
                platform: 'youtube',
                external_id: id,
                source: 'manual',
                status: Date.parse(at(start)) <= now ? 'live' : 'scheduled',
                title: lang.startsWith('zh') ? zh : en,
                scheduled_start: at(start),
            },
            channel: { name, nationality: 'OTHER' },
        }));
}

const NYE_TITLE = /跨年|年越|大晦日|カウントダウン|倒數|倒数|countdown|new ?year|2027|새해/i;
/** 即將開台只收跨年夜到元旦早上 */
const VTUBER_UNTIL = Date.parse('2027-01-01T06:00:00+08:00');
/** 站上訪客以華語圈為主，先排台港馬 */
const NEAR = new Set(['TW', 'HK', 'MY']);

function vtuberStreams(snapshot: ScheduleSnapshot | null | undefined, now: number, exclude: ReadonlySet<string>): NyeEntry[] {
    if (!snapshot) return [];
    const live = snapshot.live.filter((s) => s.status === 'live');
    const upcoming = snapshot.upcoming.filter((s) => {
        const start = startOf(s);
        return s.status === 'scheduled' && !s.time_tbd && start > now && start < VTUBER_UNTIL;
    });
    return [...live, ...upcoming]
        .filter((s) => NYE_TITLE.test(s.title ?? '') && !exclude.has(s.external_id))
        .map((stream): NyeEntry => ({ category: 'vtuber', stream, channel: snapshot.channels[stream.vtuber_id] }))
        .filter((e) => canvasInput(e.stream, e.channel) != null)
        .sort((a, b) => Number(NEAR.has(b.channel?.nationality ?? '')) - Number(NEAR.has(a.channel?.nationality ?? '')) || byLiveThenStart(a, b));
}

/** 各分類目前可看的場次；活動結束後全部是空的 */
export function buildNyeEntries(snapshot: ScheduleSnapshot | null | undefined, now: number, lang: string): Record<NyeCategory, NyeEntry[]> {
    if (!isEventActive(now)) return { special: [], vtuber: [], concert: [], fireworks: [], world: [] };
    const pick = (c: Exclude<NyeCategory, 'vtuber'>) => curated(c, now, lang).sort(byLiveThenStart);
    return {
        special: pick('special'),
        vtuber: vtuberStreams(snapshot, now, new Set(ROWS.special.map(([id]) => id))),
        concert: pick('concert'),
        fireworks: pick('fireworks'),
        world: pick('world'),
    };
}
