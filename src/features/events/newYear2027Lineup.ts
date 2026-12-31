// 各場節目表（人工整理，2026-12-31 19:40 查證）：新竹＝直播說明欄；桃園、台中、嘉義市、高雄、花蓮、台東、
// 台北、台南、麗寶＝主辦公布、TVBS 新聞網整理；hololive＝官方時間表（日本時間已換成台灣時間）。
// 每列「HH:MM 名稱」是台灣時間；沒有時間的場次主辦只公布順序。

export interface LineupItem {
    /** ISO 時間；null＝主辦只公布順序 */
    start: string | null;
    name: string;
}

const LINEUPS: Record<string, string> = {
    // hololive
    '1hEmuJOxNTI': `14:52 hololive music gallery 2026
16:00 ベストオブサンクス ①
16:30 One Shot, One Story ①
16:51 ホロ配信マニュアル〜新人研修編〜
17:39 あやふぶみのアニメプレゼン！
18:02 ベストオブサンクス ②
18:32 One Shot, One Story ②
18:51 ホロパーク大合戦
19:49 ホロライブ・ミステリーキッチン
20:57 ベストオブサンクス ③
21:30 COUNTDOWN LIVE 2026▷2027
23:40 大人のもう1本グランプリ`,
    // 台北
    CxXm4gmvFmE: `八三夭
5566
THE phoenix
Gummy B
孫盛希
Dragon Beauties 小龍女
麋先生 MIXER
FRESUKI
戴愛玲
YENA
A-Lin
00:00 台北101煙火
盧廣仲`,
    // 高雄
    QpAJGpK2OU0: `19:06 孫淑媚
19:36 Ozone
20:04 HUR+
20:24 許富凱
20:51 Wing Stars
21:05 Bii 畢書盡
21:21 閻奕格
21:32 畢書盡＋閻奕格
21:49 宇宙人
22:25 FLOW
23:00 TRASH
23:34 FLOW＋TRASH
23:59 倒數煙火
00:06 彭佳慧`,
    // 桃園
    zPhqwstPvJU: `19:00 高爾宣 OSN
19:20 蕭景鴻（阿弟）
19:40 玖壹壹
20:10 蕭煌奇
20:40 U:NUS
21:10 鳳小岳＆壓克力柿子
21:40 楊乃文
22:10 蘇慧倫
22:40 安心亞
23:00 八三夭
23:45 倒數
00:00 煙火
00:05 GX（鼓鼓 呂思緯＆蕭秉治）`,
    // 台中水湳
    ARreFcj_WFk: `19:00 理想混蛋
19:40 蔡亞露
19:55 TRASH
20:25 公館青少年
20:50 icyball 冰球樂團
21:20 陳忻玥
21:35 俞丞 CED、Tiana
21:50 粗大 Band
22:10 ARKis
22:30 孫淑媚
22:50 GENBLUE 幻藍小熊
23:15 周湯豪
23:50 倒數與煙火
00:05 美秀集團
00:40 寶寶熊 VEWS`,
    // 台南
    sKKEEsO1cRU: `illu5ion 幻影舞團
OA-IDS KIDS＋芃芃
NEORA
POP-CORN
Dena
陳華
ARKis
小宇 宋念宇
康康
曾瑋中
艾怡良
Dwagie
Saturnday
AcQUA 源少年
申原昊 SHIN WON HO
邱鋒澤
Solar 頌樂
玖壹壹`,
    // 新竹
    '0ha4RoP9cfY': `19:00 香蕉哥哥
19:30 L!ght Girls
20:03 黃宇寒 Han
20:20 呂士軒 Trout Fresh
20:50 郭家瑋 Goodjobwei
21:20 王齊麟
21:50 鼓鼓 呂思緯
22:20 南珉貞
22:50 陳華
23:20 蕭煌奇
00:00 煙火
00:05 Ozone`,
    // 嘉義市
    'K40ILwr9-yk': `18:05 ANGIE 安吉
18:21 ACE
18:47 BK&Vigoz
19:16 Saturnday
19:43 心動家族
20:11 禾羽
20:35 Ray 黃霆睿
20:52 Sabrina 胡恂舞
21:14 白安
21:36 張文綺
22:00 羅時豐
22:26 香蕉哥哥
22:58 梁文音
23:22 9m88
00:04 U:NUS`,
    // 花蓮
    'nKZtpu-kq9U': `19:00 ELL&s
19:15 沒有才能
19:35 洪佩瑜
20:00 BARDI
20:10 YAPPY
20:25 阿卡西檔案局
21:00 馬傑森
21:10 阿布絲
21:40 康士坦的變化球
22:10 巫啟賢
23:00 溫流 ONEW
23:50 倒數與煙火
00:05 5566`,
    // 台東
    tE_Ggfhwon0: `17:30 徐佳瑩
18:40 彭佳慧
19:50 滅火器
21:00 蔡健雅
22:00 韋禮安
23:10 告五人
00:00 煙火
00:10 圭賢
00:40 SAYA 張惠春`,
    // 台中麗寶
    reytmFj6WWA: `Breaking Bad Crew
F.F.O
PALLAS 帕拉斯
理想混蛋
icyball 冰球樂團
Karencici
孫淑媚
00:00 煙火
公館青少年
怕胖團`,
};

const PARSED = new Map(Object.entries(LINEUPS).map(([id, text]) => [id, text.split('\n').map((line): LineupItem => {
    const m = /^(\d\d):(\d\d) (.+)$/.exec(line);
    if (!m) return { start: null, name: line };
    // 中午前的時刻都是元旦凌晨
    return { start: `${Number(m[1]) < 12 ? '2027-01-01' : '2026-12-31'}T${m[1]}:${m[2]}:00+08:00`, name: m[3] };
})]));

export const lineupOf = (videoId: string): readonly LineupItem[] => PARSED.get(videoId) ?? [];

/** 照表定時間現在輪到第幾個；還沒開始、或有節目沒公布時間（無法判斷）時是 -1 */
export function currentIndex(items: readonly LineupItem[], now: number): number {
    if (items.some((i) => i.start == null)) return -1;
    return items.filter((i) => Date.parse(i.start!) <= now).length - 1;
}
