// 資料報告〈台灣 VTuber 出道趨勢〉文案。數字一律由 src/data/reports 快照內插；
// 換季重跑後要重讀定性描述（例如週末出道多、7 月最多、早期世代仍在開台的比例較低）是否仍成立。
export default {
    'crumb': '台灣 VTuber 出道趨勢',
    'hero.title': '台灣 VTuber 每年出道多少人？{{withDebut}} 位的出道年表',
    'hero.subtitle': '我們把 MultiStream Hub 收錄的 {{total}} 位台灣 VTuber 中，有記錄出道日的 {{withDebut}} 位，依出道年份、月份與星期整理，並看各年出道的人現在還有多少在開台。',
    'asOf': '資料快照 {{generated}}。之後每季更新一次。',

    'summary.1': '{{firstFull}} 到 {{lastFull}} 年，每年都有約 {{fullAvg}} 位台灣 VTuber 出道；最多的是 {{peakYear}} 年的 {{peakYearN}} 位。',
    'summary.2': '出道日集中在週末：週五到週日合計佔 {{weekendShare}}，光週六就佔 {{satShare}}。',
    'summary.3': '{{firstFull}} 年出道的人，近 30 天還有開台的是 {{firstLive}}；{{lastFull}} 年出道的是 {{lastLive}}。',
    'summary.4': '{{both}} 同時有 YouTube 與 Twitch 頻道，{{ytOnly}} 只有 YouTube，只有 Twitch 的僅 {{twOnly}}。',

    'method.title': '資料怎麼來的',
    'method.p1': 'MultiStream Hub 的 VTuber 名冊收錄 {{total}} 位標示為台灣的 VTuber，出道日來自公開的台灣 VTuber 名單與站內整理，有出道日的共 {{withDebut}} 位（{{debutCoverage}}），最早 {{fromYear}} 年、最晚到 {{toMonth}}。',
    'method.p2': '「近 30 天有開台」用開台週表偵測到的最後一次直播判斷；「已畢業」來自名單上的狀態。企業勢的定義和開台週表「所屬」篩選相同：隸屬經紀公司（含合作藝人）。',

    'years.title': '每年有多少台灣 VTuber 出道？',
    'years.p1': '{{firstFull}} 年起每年至少有 {{fullMin}} 位新人，{{peakYear}} 年最多（{{peakYearN}} 位），之後逐年略減，{{lastFull}} 年是 {{lastFullN}} 位；名單補登有延遲，較近的年份可能偏少。{{lastYear}} 年的名單還在補，不能拿來和前幾年比。',
    'years.caption': '每年出道人數（有出道日者）',
    'years.partial': '{{year}}（未完整）',
    'col.year': '出道年份',
    'col.debuts': '出道人數',

    'when.title': '幾月、星期幾最多人出道？',
    'when.p1': '出道日明顯偏向週末：週一到週四每天平均約 {{weekdayAvg}} 位，週六有 {{sat}} 位，週五到週日合計佔 {{weekendShare}}。出道直播通常希望觀眾越多越好，週末是最常見的選擇。',
    'when.dowCaption': '出道日的星期分布',
    'col.dow': '星期',
    'when.p2': '月份看 {{monthFrom}}–{{monthTo}} 年的完整年份：{{monthPeak}}最多（{{monthPeakN}} 位），{{monthLow}}最少（{{monthLowN}} 位），6 到 8 月與 12 月較多，暑假和年底是出道旺季。',
    'when.monthCaption': '出道月份分布（{{monthFrom}}–{{monthTo}} 年）',
    'col.month': '月份',

    'cohort.title': '出道之後，還有多少人在開台？',
    'cohort.p1': '下表把同一年出道的人放在一起看：「近 30 天有開台」是快照前 30 天內週表偵測到直播的比例，「已畢業」是名單上標示畢業的比例。',
    'cohort.caption': '各年出道者的現況',
    'col.live30': '近 30 天有開台',
    'col.graduated': '已畢業',
    'col.corporate': '企業勢比例',
    'cohort.p2': '{{firstFull}} 到 {{lastFull}} 年間，越早出道，還在開台的比例越低：{{firstFull}} 年出道的是 {{firstLive}}、已畢業 {{firstGrad}}；{{lastFull}} 年出道的是 {{lastLive}}、已畢業 {{lastGrad}}。沒有畢業也沒開台的人，可能是暫停活動、改用其他平台，或直播沒被偵測到，這份資料分不出來。{{firstFull}} 年以前出道的合計只有 {{earlyN}} 位，那幾年的比例容易波動。',

    'corp.title': '企業勢佔多少？',
    'corp.p1': '目前名冊上的企業勢共 {{corp}} 位，約佔 {{corpShare}}。依出道年份看，{{firstFull}} 年出道者中企業勢佔 {{corpFirst}}，{{lastFull}} 年佔 {{corpLast}}；台灣 VTuber 仍以個人勢為主。這裡依名冊上的所屬計算：已畢業的成員仍算在原公司；離開公司後轉為個人勢繼續活動的人算個人勢，這類人目前只有個位數。',

    'platform.title': 'YouTube 還是 Twitch？',
    'platform.p1': '{{both}} 的台灣 VTuber 兩個平台都有頻道，{{ytOnly}} 只有 YouTube，只在 Twitch 的只有 {{twOnlyN}} 位（{{twOnly}}）。「有頻道」不代表兩邊都常開台，但多數人至少會在 YouTube 留一個家。',
    'platform.caption': '台灣 VTuber 的平台組合',
    'col.platform': '平台',
    'col.vtubers': 'VTuber 人數',
    'platform.both': 'YouTube＋Twitch',
    'platform.youtubeOnly': '只有 YouTube',
    'platform.twitchOnly': '只有 Twitch',
    'platform.none': '目前沒有有效頻道',

    'meaning.title': '這些數字代表什麼？',
    'meaning.p1': '對觀眾來說：每年至少有 {{fullMin}} 位新人出道，而且多半選在週末。想找新人，週末看開台週表最容易遇到出道直播。',
    'meaning.p2': '對準備出道的人來說：週六是最擁擠的出道日，平日出道的人少很多，競爭也比較小；不過這是從出道人數推論，我們沒有出道直播的觀看人數可以證明哪一天效果比較好。',

    'limits.1': '只涵蓋 MultiStream Hub 有收錄、且有出道日的台灣 VTuber（{{debutCoverage}}）；沒有出道日的人不在年度統計裡。',
    'limits.2': '{{lastYear}} 年的名單有延遲，新出道的人還沒全部補進來，所以不列入年度比較。',
    'limits.3': '「已畢業」來自名單狀態，暫停活動但沒公告畢業的人不會被算進去。',
    'limits.4': '「近 30 天有開台」靠開台週表偵測；YouTube 沒開待機室的突發直播可能漏掉，實際仍在活動的比例會略高。',

    'faq.q1': '台灣每年有多少 VTuber 出道？',
    'faq.a1': '依 {{withDebut}} 位有出道日的台灣 VTuber，{{firstFull}} 到 {{lastFull}} 年每年約 {{fullAvg}} 位，最多的是 {{peakYear}} 年的 {{peakYearN}} 位。',
    'faq.q2': 'VTuber 最常在星期幾出道？',
    'faq.a2': '週六。週五到週日合計佔 {{weekendShare}}，週六單日就佔 {{satShare}}。',
    'faq.q3': '出道幾年後還有多少人在開台？',
    'faq.a3': '{{firstFull}} 年出道的人近 30 天仍有開台的是 {{firstLive}}，{{lastFull}} 年出道的是 {{lastLive}}。',

    'cta.title': '找找看最近出道的新人',
    'cta.subtitle': '台灣 VTuber 名錄依公司、團體與個人勢列出最近有開台的 VTuber，開台週表看誰正在直播。',
    'cta.vtubers': '看台灣 VTuber 名錄',
    'cta.schedule': '看開台週表',
};
