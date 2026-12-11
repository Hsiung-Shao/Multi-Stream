// 資料報告共用版面：樣式、麵包屑、hero、重點摘要、限制、FAQ、CTA、相關連結、頁尾。
// 各篇只負責中段 section（children）；文案 key 一律在該篇 namespace 下（hero.*、summary.N、limits.N、faq.qN/aN、cta.*）。
// 圖表＝帶長條／色塊的 <table>：預渲染直接出圖、螢幕閱讀器可讀、不多載圖表套件。

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { StaticPageHeader } from '../../StaticPageHeader';
import { RouteLink } from '../../Navigation/RouteLink';
import { SiteFooter } from '../../SiteFooter';
import { RelatedLinks, type RelatedLink } from '../../RelatedLinks';
import { BlurOrb } from '../../ui/ds-primitives';
import { Button } from '../../ui/button';
import { logEvent } from '../../../utils/analytics';
import type { RoutePage } from '../../../config/routes';
import { CREATOR_NAME } from '../../../config/links';

export type TFn = (key: string, options?: Record<string, unknown>) => string;

export const sum = (a: readonly number[]) => a.reduce((s, n) => s + n, 0);
export const pct = (n: number, d: number) => `${((n / d) * 100).toFixed(1)}%`;
export const num = (n: number) => n.toLocaleString('en-US');

export const REPORT_CSS = `
    .rpt-page { position: relative; min-height: 100vh; overflow: clip; background: var(--background); color: var(--foreground); font-family: var(--font-sans); }
    .rpt-wrap { position: relative; z-index: 1; max-width: 820px; margin: 0 auto; padding: 24px 16px 96px; }
    .rpt-crumbs { font-size: 13px; color: var(--muted-foreground); margin-bottom: 28px; }
    .rpt-crumbs ol { list-style: none; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; padding: 0; }
    .rpt-crumbs a { color: var(--muted-foreground); text-decoration: none; }
    .rpt-crumbs li[aria-current="page"] { color: var(--foreground); font-weight: 600; }
    .rpt-crumbs li[aria-hidden] { display: inline-flex; opacity: 0.5; }
    .rpt-hero { padding: 8px 0 4px; }
    .rpt-badge { width: 60px; height: 60px; border-radius: 18px; margin-bottom: 18px; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, oklch(0.63 0.23 304), #c084fc); color: #fff; }
    .rpt-eyebrow { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.14em; color: #c084fc; }
    .rpt-h1 { font-size: 36px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.18; margin: 10px 0 0; }
    .rpt-sub { font-size: 17px; color: var(--muted-foreground); line-height: 1.75; margin: 16px 0 0; }
    .rpt-meta { font-size: 13px; color: var(--muted-foreground); margin: 14px 0 0; }
    .rpt-meta a { color: var(--primary-text); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .rpt-summary { margin-top: 32px; padding: 20px 22px; border-radius: 18px; background: oklch(0.63 0.23 304 / 0.08); border: 1px solid oklch(0.63 0.23 304 / 0.25); }
    .rpt-summary h2 { margin-top: 0; }
    .rpt-summary ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; line-height: 1.7; }
    .rpt-section { margin-top: 48px; }
    .rpt-section h2, .rpt-summary h2 { font-size: 22px; font-weight: 700; margin: 0 0 14px; }
    .rpt-section p { line-height: 1.8; color: var(--muted-foreground); margin: 0 0 14px; font-size: 15.5px; }
    .rpt-section ul { line-height: 1.8; color: var(--muted-foreground); padding-left: 20px; margin: 0; }
    .rpt-note { font-size: 13px !important; opacity: 0.85; }
    .rpt-page table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin: 8px 0 18px; }
    .rpt-page caption { text-align: left; font-size: 13px; font-weight: 600; color: var(--foreground); padding-bottom: 8px; }
    .rpt-page th, .rpt-page td { padding: 5px 8px; text-align: left; border-bottom: 1px solid rgba(255,255,255,0.06); font-weight: 400; }
    .rpt-page thead th { font-size: 12px; color: var(--muted-foreground); font-weight: 600; }
    .rpt-page tbody th { white-space: nowrap; color: var(--foreground); width: 1%; }
    .rpt-page .num { text-align: right; white-space: nowrap; width: 1%; color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
    .rpt-bar { position: relative; display: flex; align-items: center; min-height: 20px; }
    .rpt-fill { position: absolute; left: 0; top: 2px; bottom: 2px; border-radius: 4px; background: linear-gradient(90deg, oklch(0.63 0.23 304 / 0.55), #c084fc); }
    .rpt-val { position: relative; padding-left: 6px; font-variant-numeric: tabular-nums; font-size: 12.5px; text-shadow: 0 0 3px var(--background); }
    .rpt-heat { table-layout: fixed; }
    .rpt-heat th, .rpt-heat td { padding: 0; border: 0; text-align: center; }
    .rpt-heat thead th { font-size: 10px; font-weight: 400; height: 18px; }
    .rpt-heat tbody th { font-size: 12px; padding-right: 6px; width: 40px; }
    .rpt-heat td { height: 26px; border: 1px solid var(--background); border-radius: 3px; }
    .rpt-heat td span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .rpt-cmp td { font-variant-numeric: tabular-nums; }
    .rpt-faq { display: grid; gap: 10px; }
    .rpt-faq details { border-radius: 14px; background: oklch(0.21 0.034 264.665 / 0.45); border: 1px solid rgba(255,255,255,0.06); padding: 0 18px; }
    .rpt-faq summary { cursor: pointer; padding: 14px 0; font-weight: 600; }
    .rpt-faq p { margin: 0 0 14px; }
    .rpt-cta { margin-top: 56px; text-align: center; padding: 32px 20px; border-radius: 22px; background: linear-gradient(135deg, oklch(0.63 0.23 304 / 0.16), oklch(0.21 0.034 264.665 / 0.5)); border: 1px solid oklch(0.63 0.23 304 / 0.3); }
    .rpt-cta h2 { font-size: 24px; font-weight: 800; margin: 0 0 8px; }
    .rpt-cta p { color: var(--muted-foreground); margin: 0 0 20px; }
    .rpt-cta-btns { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
    .rpt-cards { list-style: none; margin: 32px 0 0; padding: 0; display: grid; gap: 14px; }
    .rpt-card { position: relative; display: block; padding: 20px 22px; border-radius: 18px; background: oklch(0.21 0.034 264.665 / 0.45); border: 1px solid rgba(255,255,255,0.08); }
    .rpt-card:hover { border-color: oklch(0.63 0.23 304 / 0.5); }
    .rpt-card h2 { font-size: 19px; font-weight: 700; margin: 0 0 8px; line-height: 1.4; }
    .rpt-card h2 a { color: var(--foreground); text-decoration: none; }
    .rpt-card h2 a::after { content: ''; position: absolute; inset: 0; border-radius: 18px; }
    .rpt-card p { margin: 0; color: var(--muted-foreground); line-height: 1.7; font-size: 14.5px; }
    .rpt-card .rpt-meta { margin-top: 10px; }
    @media (max-width: 640px) { .rpt-h1 { font-size: 27px; } .rpt-sub { font-size: 15px; } .rpt-heat tbody th { width: 34px; } }
    /* 多欄比較表在手機寬度：欄名可換行、縮小內距，避免最右欄被切掉 */
    @media (max-width: 640px) { .rpt-cmp th, .rpt-cmp td { padding: 5px 3px; font-size: 12.5px; } .rpt-page .rpt-cmp thead th { white-space: normal; font-size: 11px; } .rpt-cmp tbody th { white-space: normal; min-width: 4.5em; } }
`;

/** 外殼：樣式＋頂欄＋光暈＋主欄；索引頁與各篇共用 */
export function ReportShell({ analyticsCategory, children }: { analyticsCategory: string; children: ReactNode }) {
    const { t } = useTranslation('reports');
    return (
        <div className="rpt-page">
            <style dangerouslySetInnerHTML={{ __html: REPORT_CSS }} />
            <StaticPageHeader title={t('title')} analyticsCategory={analyticsCategory} />
            <BlurOrb top={-160} left="50%" w={760} h={460} color="oklch(0.63 0.23 304)" opacity={0.12} />
            <main className="rpt-wrap">
                {children}
                <SiteFooter analyticsCategory={analyticsCategory} />
            </main>
        </div>
    );
}

export function ReportCrumbs({ current }: { current?: string }) {
    const { t } = useTranslation('reports');
    return (
        <nav className="rpt-crumbs" aria-label="Breadcrumb">
            <ol>
                <li><RouteLink to="home">MultiStream Hub</RouteLink></li>
                <li aria-hidden="true"><ChevronRight size={13} /></li>
                {current ? (
                    <>
                        <li><RouteLink to="reports">{t('title')}</RouteLink></li>
                        <li aria-hidden="true"><ChevronRight size={13} /></li>
                        <li aria-current="page">{current}</li>
                    </>
                ) : (
                    <li aria-current="page">{t('title')}</li>
                )}
            </ol>
        </nav>
    );
}

export function BarTable({ caption, labelHead, valueHead, rows, total, format = num }: {
    caption: string;
    labelHead: string;
    valueHead: string;
    rows: { label: string; value: number }[];
    /** 給了才顯示「佔比」欄 */
    total?: number;
    format?: (v: number) => string;
}) {
    const { t } = useTranslation('reports');
    const max = Math.max(...rows.map((r) => r.value));
    return (
        <table className="rpt-bars">
            <caption>{caption}</caption>
            <thead>
                <tr>
                    <th scope="col">{labelHead}</th>
                    <th scope="col">{valueHead}</th>
                    {total !== undefined && <th scope="col" className="num">{t('col.share')}</th>}
                </tr>
            </thead>
            <tbody>
                {rows.map((r) => (
                    <tr key={r.label}>
                        <th scope="row">{r.label}</th>
                        <td>
                            <span className="rpt-bar">
                                <span className="rpt-fill" style={{ width: `${max > 0 ? (Math.max(r.value, 0) / max) * 100 : 0}%` }} aria-hidden="true" />
                                <span className="rpt-val">{format(r.value)}</span>
                            </span>
                        </td>
                        {total !== undefined && <td className="num">{pct(r.value, total)}</td>}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export interface ReportCta { to: RoutePage; labelKey: string; id: string }

/** 單篇報告：hero → 摘要 → children（中段）→ 限制 → FAQ → CTA → 相關連結 */
export function ReportArticle({ ns, vars, icon, datePublished, counts, analyticsCategory, ctas, related, children }: {
    ns: string;
    vars: Record<string, unknown>;
    icon: ReactNode;
    datePublished: string;
    counts: { summary: number; limits: number; faq: number };
    analyticsCategory: string;
    ctas: ReportCta[];
    related: RelatedLink[];
    children: ReactNode;
}) {
    const { t } = useTranslation(['reports', ns as 'reports']);
    const tx = t as unknown as TFn;
    const r = (key: string) => tx(`${ns}:${key}`, vars);
    const list = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

    return (
        <ReportShell analyticsCategory={analyticsCategory}>
            <ReportCrumbs current={r('crumb')} />
            <article>
                <header className="rpt-hero">
                    <div className="rpt-badge" aria-hidden="true">{icon}</div>
                    <div className="rpt-eyebrow">{tx('reports:hero.eyebrow')}</div>
                    <h1 className="rpt-h1">{r('hero.title')}</h1>
                    <p className="rpt-sub">{r('hero.subtitle')}</p>
                    <p className="rpt-meta">
                        {tx('reports:byline')}<RouteLink to="creator">{CREATOR_NAME}</RouteLink>
                        {' · '}
                        <time dateTime={datePublished}>{datePublished}</time>
                        {' · '}
                        {r('asOf')}
                    </p>
                </header>

                <section className="rpt-summary" aria-labelledby="rpt-summary-h">
                    <h2 id="rpt-summary-h">{tx('reports:summary.title')}</h2>
                    <ul>
                        {list(counts.summary).map((n) => <li key={n}>{r(`summary.${n}`)}</li>)}
                    </ul>
                </section>

                {children}

                <section className="rpt-section" aria-labelledby="rpt-limits-h">
                    <h2 id="rpt-limits-h">{tx('reports:limits.title')}</h2>
                    <ul>
                        {list(counts.limits).map((n) => <li key={n}>{r(`limits.${n}`)}</li>)}
                    </ul>
                </section>

                <section className="rpt-section" aria-labelledby="rpt-faq-h">
                    <h2 id="rpt-faq-h">{tx('reports:faq.title')}</h2>
                    <div className="rpt-faq">
                        {list(counts.faq).map((n) => (
                            <details key={n} open={n === 1}>
                                <summary>{r(`faq.q${n}`)}</summary>
                                <p>{r(`faq.a${n}`)}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </article>

            <section className="rpt-cta">
                <h2>{r('cta.title')}</h2>
                <p>{r('cta.subtitle')}</p>
                <div className="rpt-cta-btns">
                    {ctas.map((c, i) => (
                        <Button key={c.id} asChild size="lg" variant={i === 0 ? 'default' : 'outline'} className="rounded-full px-8">
                            <RouteLink to={c.to} onClick={() => logEvent(analyticsCategory, 'click_cta', c.id)}>
                                {r(c.labelKey)} {i === 0 && <ArrowRight size={16} />}
                            </RouteLink>
                        </Button>
                    ))}
                </div>
            </section>

            <RelatedLinks links={related} />
        </ReportShell>
    );
}
