// 資料報告：台灣 VTuber 幾點開台（/reports/taiwan-vtuber-streaming-hours）。
// 數字全部來自 src/data/reports 的快照（scripts/sql/report-stream-hours.sql 對正式庫跑一次存檔），頁面不連資料庫。
// 共用版面在 reports/ReportLayout；SEO（Article + Breadcrumb）由 App.tsx 處理。

import { useTranslation } from 'react-i18next';
import { BarChart3 } from 'lucide-react';
import { guidePage } from '../../config/guides';
import data from '../../data/reports/stream-hours-2026-11.json';
import { REPORT_STREAM_HOURS_META } from './reportStreamHoursMeta';
import { BarTable, ReportArticle, pct, sum, type TFn } from './reports/ReportLayout';

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const argmax = (a: readonly number[]) => a.indexOf(Math.max(...a));
const range = (a: readonly number[], from: number, to: number) => sum(a.slice(from, to));

/** 期間內每個 ISO 星期（索引 0＝週一）各有幾天；期間不是整週時平日／週末要換算成每天平均 */
function daysPerDow(from: string, to: string): number[] {
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
        days[(d.getUTCDay() + 6) % 7] += 1;
    }
    return days;
}

export function deriveReport(r: typeof data) {
    const total = r.totalStreams;
    const days = daysPerDow(r.period.from, r.period.to);
    const perDay = (rows: number[]) => sum(rows.map((i) => range(r.byDowHour[i], 12, 19))) / sum(rows.map((i) => days[i]));
    const weekdayRows = [0, 1, 2, 3, 4];
    const weekdayHours = r.byHour.map((_, h) => sum(weekdayRows.map((i) => r.byDowHour[i][h])));
    const seg = (s: typeof r.segments.corporate) => ({
        vtubers: s.vtubers.toLocaleString('en-US'),
        streams: s.streams.toLocaleString('en-US'),
        median: s.medianHours,
        peak: hh(argmax(s.byHour)),
        prime: pct(range(s.byHour, 19, 24), s.streams),
        afternoon: pct(range(s.byHour, 12, 19), s.streams),
        night: pct(range(s.byHour, 0, 6), s.streams),
    });
    const corp = seg(r.segments.corporate);
    const indie = seg(r.segments.independent);
    return {
        vars: {
            total: total.toLocaleString('en-US'),
            vtubers: r.vtubers.toLocaleString('en-US'),
            from: r.period.from,
            to: r.period.to,
            generated: r.generatedAt,
            yt: r.byPlatform.youtube.toLocaleString('en-US'),
            tw: r.byPlatform.twitch.toLocaleString('en-US'),
            prime: pct(range(r.byHour, 19, 24), total),
            peak: hh(argmax(r.byHour)),
            peakShare: pct(Math.max(...r.byHour), total),
            quiet: hh(r.byHour.indexOf(Math.min(...r.byHour))),
            weekendRatio: (perDay([5, 6]) / perDay(weekdayRows)).toFixed(1),
            satPeak: hh(argmax(r.byDowHour[5])),
            friPeak: hh(argmax(r.byDowHour[4])),
            weekdayPeak: hh(argmax(weekdayHours)),
            medAll: r.medianHours.all,
            medTw: r.medianHours.twitch,
            medYt: r.medianHours.youtube,
            mid: pct(range(r.durationBins, 2, 5), total),
            long: pct(r.durationBins[6], total),
            corpV: corp.vtubers,
            corpPrime: corp.prime,
            indiePrime: indie.prime,
            corpAfternoon: corp.afternoon,
            indieAfternoon: indie.afternoon,
            jc: pct(r.twitchTopCategories[0].streams, r.twitchWithCategory),
            n: r.twitchWithCategory.toLocaleString('en-US'),
        },
        corporate: corp,
        independent: indie,
        /** 期間內天數較少的星期（索引 0＝週一）；熱度圖那幾列會偏淺。整週期間為空陣列 */
        shortDows: days.flatMap((n, i) => (n < Math.max(...days) ? [i] : [])),
    };
}

const SEGMENT_ROWS = ['vtubers', 'streams', 'median', 'peak', 'afternoon', 'prime', 'night'] as const;

export function ReportStreamHoursPage() {
    const { t } = useTranslation(['reports', 'reportDebut', 'reportGrowth', 'tutorial']);
    const tx = t as unknown as TFn;
    const report = deriveReport(data);
    const vars = { ...report.vars, shortDow: report.shortDows.map((i) => tx(`reports:dowLong.${i + 1}`)).join(tx('reports:listSep')) };
    const r = (key: string) => tx(`reports:${key}`, vars);
    const heatMax = Math.max(...data.byDowHour.flat());
    const twitchTotal = data.twitchWithCategory;

    return (
        <ReportArticle
            ns="reports"
            vars={vars}
            icon={<BarChart3 size={30} />}
            datePublished={REPORT_STREAM_HOURS_META.datePublished}
            counts={{ summary: 4, limits: 4, faq: REPORT_STREAM_HOURS_META.faqCount }}
            analyticsCategory="ReportStreamHours"
            ctas={[{ to: 'schedule', labelKey: 'cta.schedule', id: 'schedule' }, { to: 'canvas', labelKey: 'cta.canvas', id: 'canvas' }]}
            related={[
                { to: 'reportDebutTrends', label: tx('reportDebut:crumb') },
                { to: 'reportSubscriberGrowth', label: tx('reportGrowth:crumb') },
                { to: guidePage('schedule'), label: tx('tutorial:article.schedule.title') },
                { to: guidePage('watch-multiple-youtube-streams'), label: tx('tutorial:ytGuide.title') },
                { to: guidePage('watch-multiple-twitch-streams'), label: tx('tutorial:twitchGuide.title') },
            ]}
        >
            <section className="rpt-section" aria-labelledby="rpt-method-h">
                <h2 id="rpt-method-h">{r('method.title')}</h2>
                <p>{r('method.p1')}</p>
                <p>{r('method.p2')}</p>
                <p>{r('method.p3')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-hours-h">
                <h2 id="rpt-hours-h">{r('hours.title')}</h2>
                <p>{r('hours.p1')}</p>
                <BarTable
                    caption={r('hours.caption')}
                    labelHead={r('col.hour')}
                    valueHead={r('col.streams')}
                    rows={data.byHour.map((value, h) => ({ label: hh(h), value }))}
                    total={data.totalStreams}
                />
                <p>{r('hours.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-week-h">
                <h2 id="rpt-week-h">{r('week.title')}</h2>
                <p>{r('week.p1')}</p>
                <table className="rpt-heat">
                    <caption>{r('week.caption')}</caption>
                    <thead>
                        <tr>
                            <td />
                            {data.byHour.map((_, h) => (
                                <th scope="col" key={h} aria-label={hh(h)}>{h % 3 === 0 ? h : ''}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {data.byDowHour.map((row, d) => (
                            <tr key={d}>
                                <th scope="row">{r(`dow.${d + 1}`)}</th>
                                {row.map((n, h) => (
                                    <td
                                        key={h}
                                        title={`${r(`dow.${d + 1}`)} ${hh(h)}: ${n}`}
                                        style={{ background: `oklch(0.63 0.23 304 / ${(0.06 + 0.94 * (n / heatMax)).toFixed(2)})` }}
                                    >
                                        <span>{n}</span>
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p>{r('week.p2')}</p>
                <p className="rpt-note">{r(report.shortDows.length ? 'week.note' : 'week.noteEven')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-duration-h">
                <h2 id="rpt-duration-h">{r('duration.title')}</h2>
                <p>{r('duration.p1')}</p>
                <BarTable
                    caption={r('duration.caption')}
                    labelHead={r('col.length')}
                    valueHead={r('col.streams')}
                    rows={data.durationBins.map((value, i) => ({ label: r(`duration.bin.${i}`), value }))}
                    total={data.totalStreams}
                />
            </section>

            <section className="rpt-section" aria-labelledby="rpt-segment-h">
                <h2 id="rpt-segment-h">{r('segment.title')}</h2>
                <p>{r('segment.p1')}</p>
                <table className="rpt-cmp">
                    <caption>{r('segment.caption')}</caption>
                    <thead>
                        <tr>
                            <th scope="col">{r('col.metric')}</th>
                            <th scope="col" className="num">{r('col.corporate')}</th>
                            <th scope="col" className="num">{r('col.independent')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {SEGMENT_ROWS.map((k) => {
                            const fmt = (v: string | number) => (k === 'median' ? tx('reports:hours.unit', { h: v }) : v);
                            return (
                                <tr key={k}>
                                    <th scope="row">{r(`segment.row.${k}`)}</th>
                                    <td className="num">{fmt(report.corporate[k])}</td>
                                    <td className="num">{fmt(report.independent[k])}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <p>{r('segment.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-twitch-h">
                <h2 id="rpt-twitch-h">{r('twitch.title')}</h2>
                <p>{r('twitch.p1')}</p>
                <BarTable
                    caption={r('twitch.caption')}
                    labelHead={r('col.category')}
                    valueHead={r('col.streams')}
                    rows={data.twitchTopCategories.map((c) => ({ label: c.name, value: c.streams }))}
                    total={twitchTotal}
                />
            </section>

            <section className="rpt-section" aria-labelledby="rpt-meaning-h">
                <h2 id="rpt-meaning-h">{r('meaning.title')}</h2>
                <p>{r('meaning.viewers')}</p>
                <p>{r('meaning.streamers')}</p>
            </section>
        </ReportArticle>
    );
}

export default ReportStreamHoursPage;
