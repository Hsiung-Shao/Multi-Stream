// 資料報告：台灣 VTuber 訂閱數成長（/reports/taiwan-vtuber-subscriber-growth）。
// 數字全部來自 src/data/reports 的快照（scripts/sql/report-subscriber-growth.sql），頁面不連資料庫；共用版面在 reports/ReportLayout。

import { useTranslation } from 'react-i18next';
import { TrendingUp } from 'lucide-react';
import data from '../../data/reports/subscriber-growth-2026-11.json';
import { REPORT_GROWTH_META } from './reportMeta';
import { BarTable, ReportArticle, num, pct, type TFn } from './reports/ReportLayout';

type Group = { channels: number; medianPct: number; up: number; flat: number; down: number };

/** 成長中位數（已是百分比數值）→「+0.47%」；0 不帶正負號 */
export const growth = (p: number) => `${p > 0 ? '+' : ''}${p.toFixed(2)}%`;
const downShare = (g: Group) => pct(g.down, g.channels);

export function deriveGrowth(r: typeof data) {
    const a = r.all;
    const act = r.byActivity;
    const yt = r.byTier.youtube;
    const tw = r.byTier.twitch;
    const days = (Date.parse(r.period.to) - Date.parse(r.period.from)) / 86_400_000;
    return {
        vars: {
            from: r.period.from,
            weeks: Math.round(days / 7),
            to: r.period.to,
            channels: num(a.channels),
            yt: num(r.byPlatform.youtube.channels),
            tw: num(r.byPlatform.twitch.channels),
            med: growth(a.medianPct),
            ytMed: growth(r.byPlatform.youtube.medianPct),
            twMed: growth(r.byPlatform.twitch.medianPct),
            upShare: pct(a.up, a.channels),
            flatShare: pct(a.flat, a.channels),
            downShare: downShare(a),
            ytFlat: pct(r.byPlatform.youtube.flat, r.byPlatform.youtube.channels),
            twFlat: pct(r.byPlatform.twitch.flat, r.byPlatform.twitch.channels),
            ytSmall: growth(yt[0]!.medianPct),
            ytMid: growth(yt[2]!.medianPct),
            twSmall: growth(tw[0]!.medianPct),
            twMid: growth(tw[2]!.medianPct),
            bigN: num(yt[3]!.channels + tw[3]!.channels),
            act0N: num(act[0]!.channels),
            act0Med: growth(act[0]!.medianPct),
            act0Down: downShare(act[0]!),
            act2Med: growth(act[2]!.medianPct),
            act3Med: growth(act[3]!.medianPct),
            act3Down: downShare(act[3]!),
            corpMed: growth(r.bySegment.corporate.medianPct),
            indieMed: growth(r.bySegment.independent.medianPct),
            corpN: num(r.bySegment.corporate.channels),
            generated: r.generatedAt,
        },
    };
}

export function ReportSubscriberGrowthPage() {
    const { t } = useTranslation(['reports', 'reportGrowth', 'reportDebut']);
    const tx = t as unknown as TFn;
    const { vars } = deriveGrowth(data);
    const r = (key: string) => tx(`reportGrowth:${key}`, vars);
    const tiers = [0, 1, 2, 3] as const;
    const a = data.all;

    const groupRow = (label: string, g: Group) => (
        <tr key={label}>
            <th scope="row">{label}</th>
            <td className="num">{num(g.channels)}</td>
            <td className="num">{growth(g.medianPct)}</td>
            <td className="num">{pct(g.up, g.channels)}</td>
            <td className="num">{downShare(g)}</td>
        </tr>
    );
    const groupHead = (first: string) => (
        <thead>
            <tr>
                <th scope="col">{first}</th>
                <th scope="col" className="num">{r('col.channels')}</th>
                <th scope="col" className="num">{r('col.median')}</th>
                <th scope="col" className="num">{r('col.up')}</th>
                <th scope="col" className="num">{r('col.down')}</th>
            </tr>
        </thead>
    );

    return (
        <ReportArticle
            ns="reportGrowth"
            vars={vars}
            icon={<TrendingUp size={30} />}
            datePublished={REPORT_GROWTH_META.datePublished}
            counts={{ summary: 4, limits: 4, faq: REPORT_GROWTH_META.faqCount }}
            analyticsCategory="ReportSubscriberGrowth"
            ctas={[{ to: 'schedule', labelKey: 'cta.schedule', id: 'schedule' }, { to: 'canvas', labelKey: 'cta.canvas', id: 'canvas' }]}
            related={[
                { to: 'reports', label: tx('reports:index.title') },
                { to: 'reportStreamHours', label: tx('reports:crumb') },
                { to: 'reportDebutTrends', label: tx('reportDebut:crumb') },
            ]}
        >
            <section className="rpt-section" aria-labelledby="rpt-method-h">
                <h2 id="rpt-method-h">{r('method.title')}</h2>
                <p>{r('method.p1')}</p>
                <p>{r('method.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-overall-h">
                <h2 id="rpt-overall-h">{r('overall.title')}</h2>
                <p>{r('overall.p1')}</p>
                <BarTable
                    caption={r('overall.caption')}
                    labelHead={r('col.change')}
                    valueHead={r('col.channels')}
                    rows={[
                        { label: r('change.up'), value: a.up },
                        { label: r('change.flat'), value: a.flat },
                        { label: r('change.down'), value: a.down },
                    ]}
                    total={a.channels}
                />
                <p>{r('overall.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-tier-h">
                <h2 id="rpt-tier-h">{r('tier.title')}</h2>
                <p>{r('tier.p1')}</p>
                <table className="rpt-cmp">
                    <caption>{r('tier.caption')}</caption>
                    <thead>
                        <tr>
                            <th scope="col">{r('col.tier')}</th>
                            <th scope="col" className="num">{r('col.ytChannels')}</th>
                            <th scope="col" className="num">{r('col.ytMedian')}</th>
                            <th scope="col" className="num">{r('col.twChannels')}</th>
                            <th scope="col" className="num">{r('col.twMedian')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {tiers.map((i) => (
                            <tr key={i}>
                                <th scope="row">{r(`tier.${i}`)}</th>
                                <td className="num">{num(data.byTier.youtube[i]!.channels)}</td>
                                <td className="num">{growth(data.byTier.youtube[i]!.medianPct)}</td>
                                <td className="num">{num(data.byTier.twitch[i]!.channels)}</td>
                                <td className="num">{growth(data.byTier.twitch[i]!.medianPct)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p>{r('tier.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-activity-h">
                <h2 id="rpt-activity-h">{r('activity.title')}</h2>
                <p>{r('activity.p1')}</p>
                <table className="rpt-cmp">
                    <caption>{r('activity.caption')}</caption>
                    {groupHead(r('col.streams'))}
                    <tbody>{data.byActivity.map((g, i) => groupRow(r(`activity.${i}`), g))}</tbody>
                </table>
                <p>{r('activity.p2')}</p>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-segment-h">
                <h2 id="rpt-segment-h">{r('segment.title')}</h2>
                <p>{r('segment.p1')}</p>
                <table className="rpt-cmp">
                    <caption>{r('segment.caption')}</caption>
                    {groupHead(r('col.segment'))}
                    <tbody>
                        {groupRow(tx('reports:col.corporate'), data.bySegment.corporate)}
                        {groupRow(tx('reports:col.independent'), data.bySegment.independent)}
                    </tbody>
                </table>
            </section>

            <section className="rpt-section" aria-labelledby="rpt-meaning-h">
                <h2 id="rpt-meaning-h">{r('meaning.title')}</h2>
                <p>{r('meaning.p1')}</p>
                <p>{r('meaning.p2')}</p>
            </section>
        </ReportArticle>
    );
}

export default ReportSubscriberGrowthPage;
