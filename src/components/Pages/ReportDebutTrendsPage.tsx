// 資料報告：台灣 VTuber 出道趨勢（/reports/taiwan-vtuber-debut-trends）。
// 數字全部來自 src/data/reports 的快照（scripts/sql/report-debut-trends.sql），頁面不連資料庫；共用版面在 reports/ReportLayout。

import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import data from '../../data/reports/debut-trends-2026-11.json';
import { REPORT_DEBUT_META } from './reportMeta';
import { BarTable, ReportArticle, num, pct, sum, type TFn } from './reports/ReportLayout';

/** 年度比較只用完整年份；最後一年（快照當年）名單有延遲 */
const FULL_FROM = 2021;

export function deriveDebut(r: typeof data) {
    const lastYear = r.byYear[r.byYear.length - 1]!.year;
    const full = r.byYear.filter((y) => y.year >= FULL_FROM && y.year < lastYear);
    const peak = full.reduce((a, b) => (b.debuts > a.debuts ? b : a));
    const first = full[0]!;
    const last = full[full.length - 1]!;
    const weekend = r.byDow[4]! + r.byDow[5]! + r.byDow[6]!;
    const monthPeak = r.byMonth.indexOf(Math.max(...r.byMonth));
    const monthLow = r.byMonth.indexOf(Math.min(...r.byMonth));
    const p = r.platforms;
    return {
        lastYear,
        vars: {
            total: num(r.totalVtubers),
            withDebut: num(r.withDebutDate),
            fromYear: r.debutRange.from.slice(0, 4),
            toMonth: r.debutRange.to.slice(0, 7),
            lastYear,
            firstFull: first.year,
            lastFull: last.year,
            fullAvg: num(Math.round(sum(full.map((y) => y.debuts)) / full.length)),
            fullMin: num(Math.min(...full.map((y) => y.debuts))),
            earlyN: num(sum(r.byYear.filter((y) => y.year < FULL_FROM).map((y) => y.debuts))),
            peakYear: peak.year,
            peakYearN: num(peak.debuts),
            lastFullN: num(last.debuts),
            weekendShare: pct(weekend, r.withDebutDate),
            satShare: pct(r.byDow[5]!, r.withDebutDate),
            weekdayAvg: num(Math.round(sum(r.byDow.slice(0, 4)) / 4)),
            sat: num(r.byDow[5]!),
            monthPeak: monthPeak + 1,
            monthPeakN: num(r.byMonth[monthPeak]!),
            monthLow: monthLow + 1,
            monthLowN: num(r.byMonth[monthLow]!),
            monthFrom: r.monthYears.from,
            monthTo: r.monthYears.to,
            firstLive: pct(first.live30, first.debuts),
            lastLive: pct(last.live30, last.debuts),
            firstGrad: pct(first.graduated, first.debuts),
            lastGrad: pct(last.graduated, last.debuts),
            corp: num(r.corporate),
            corpShare: pct(r.corporate, r.totalVtubers),
            corpFirst: pct(first.corporate, first.debuts),
            corpLast: pct(last.corporate, last.debuts),
            both: pct(p.both, r.totalVtubers),
            ytOnly: pct(p.youtubeOnly, r.totalVtubers),
            twOnly: pct(p.twitchOnly, r.totalVtubers),
            twOnlyN: num(p.twitchOnly),
            debutCoverage: pct(r.withDebutDate, r.totalVtubers),
            generated: r.generatedAt,
        },
    };
}

export function ReportDebutTrendsPage() {
    const { t } = useTranslation(['reports', 'reportDebut', 'reportGrowth']);
    const tx = t as unknown as TFn;
    // 月名走翻譯 key（不用 Intl）：文案退回英文的語系，月名也要跟著英文
    const monthName = (m: number) => tx(`reports:monthLong.${m}`);
    const derived = deriveDebut(data);
    const lastYear = derived.lastYear;
    const vars = { ...derived.vars, monthPeak: monthName(derived.vars.monthPeak), monthLow: monthName(derived.vars.monthLow) };
    const r = (key: string, extra?: Record<string, unknown>) => tx(`reportDebut:${key}`, { ...vars, ...extra });
    const cohorts = data.byYear.filter((y) => y.year >= 2020);
    const p = data.platforms;

    return (
        <ReportArticle
            ns="reportDebut"
            vars={vars}
            icon={<Sparkles size={30} />}
            datePublished={REPORT_DEBUT_META.datePublished}
            counts={{ summary: 4, limits: 4, faq: REPORT_DEBUT_META.faqCount }}
            analyticsCategory="ReportDebutTrends"
            ctas={[{ to: 'vtubers', labelKey: 'cta.vtubers', id: 'vtubers' }, { to: 'schedule', labelKey: 'cta.schedule', id: 'schedule' }]}
            related={[
                { to: 'reports', label: tx('reports:index.title') },
                { to: 'reportStreamHours', label: tx('reports:crumb') },
                { to: 'reportSubscriberGrowth', label: tx('reportGrowth:crumb') },
                { to: 'vtubers', label: r('cta.vtubers') },
            ]}
        >
            <section className="rpt-section" aria-labelledby="rpt-method-h">
                <h2 id="rpt-method-h">{r('method.title')}</h2>
                <p>{r('method.p1')}</p>
                <p>{r('method.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-years-h">
                <h2 id="rpt-years-h">{r('years.title')}</h2>
                <p>{r('years.p1')}</p>
                <BarTable
                    caption={r('years.caption')}
                    labelHead={r('col.year')}
                    valueHead={r('col.debuts')}
                    rows={data.byYear.map((y) => ({ label: y.year === lastYear ? r('years.partial', { year: y.year }) : String(y.year), value: y.debuts }))}
                />
            </section>

            <section className="rpt-section" aria-labelledby="rpt-when-h">
                <h2 id="rpt-when-h">{r('when.title')}</h2>
                <p>{r('when.p1')}</p>
                <BarTable
                    caption={r('when.dowCaption')}
                    labelHead={r('col.dow')}
                    valueHead={r('col.debuts')}
                    rows={data.byDow.map((value, i) => ({ label: tx(`reports:dowLong.${i + 1}`), value }))}
                    total={data.withDebutDate}
                />
                <p>{r('when.p2')}</p>
                <BarTable
                    caption={r('when.monthCaption')}
                    labelHead={r('col.month')}
                    valueHead={r('col.debuts')}
                    rows={data.byMonth.map((value, i) => ({ label: monthName(i + 1), value }))}
                    total={sum(data.byMonth)}
                />
            </section>

            <section className="rpt-section" aria-labelledby="rpt-cohort-h">
                <h2 id="rpt-cohort-h">{r('cohort.title')}</h2>
                <p>{r('cohort.p1')}</p>
                <table className="rpt-cmp">
                    <caption>{r('cohort.caption')}</caption>
                    <thead>
                        <tr>
                            <th scope="col">{r('col.year')}</th>
                            <th scope="col" className="num">{r('col.debuts')}</th>
                            <th scope="col" className="num">{r('col.live30')}</th>
                            <th scope="col" className="num">{r('col.graduated')}</th>
                            <th scope="col" className="num">{r('col.corporate')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {cohorts.map((y) => (
                            <tr key={y.year}>
                                <th scope="row">{y.year === lastYear ? r('years.partial', { year: y.year }) : y.year}</th>
                                <td className="num">{num(y.debuts)}</td>
                                <td className="num">{pct(y.live30, y.debuts)}</td>
                                <td className="num">{pct(y.graduated, y.debuts)}</td>
                                <td className="num">{pct(y.corporate, y.debuts)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p>{r('cohort.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-corp-h">
                <h2 id="rpt-corp-h">{r('corp.title')}</h2>
                <p>{r('corp.p1')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-platform-h">
                <h2 id="rpt-platform-h">{r('platform.title')}</h2>
                <p>{r('platform.p1')}</p>
                <BarTable
                    caption={r('platform.caption')}
                    labelHead={r('col.platform')}
                    valueHead={r('col.vtubers')}
                    rows={[
                        { label: r('platform.both'), value: p.both },
                        { label: r('platform.youtubeOnly'), value: p.youtubeOnly },
                        { label: r('platform.twitchOnly'), value: p.twitchOnly },
                        { label: r('platform.none'), value: p.none },
                    ]}
                    total={data.totalVtubers}
                />
            </section>

            <section className="rpt-section" aria-labelledby="rpt-meaning-h">
                <h2 id="rpt-meaning-h">{r('meaning.title')}</h2>
                <p>{r('meaning.p1')}</p>
                <p>{r('meaning.p2')}</p>
            </section>
        </ReportArticle>
    );
}

export default ReportDebutTrendsPage;
