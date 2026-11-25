// /reports：資料報告索引。清單來自 src/config/reports.ts（單一來源），SEO（CollectionPage + Breadcrumb）由 App.tsx 處理。

import { useTranslation } from 'react-i18next';
import { RouteLink } from '../Navigation/RouteLink';
import { REPORTS } from '../../config/reports';
import { ReportCrumbs, ReportShell, type TFn } from './reports/ReportLayout';

export function ReportsIndexPage() {
    const { t } = useTranslation('reports');
    const tx = t as unknown as TFn;
    return (
        <ReportShell analyticsCategory="ReportsIndex">
            <ReportCrumbs />
            <header className="rpt-hero">
                <div className="rpt-eyebrow">{tx('hero.eyebrow')}</div>
                <h1 className="rpt-h1">{tx('index.title')}</h1>
                <p className="rpt-sub">{tx('index.subtitle')}</p>
            </header>
            <ul className="rpt-cards">
                {REPORTS.map((rep) => (
                    <li key={rep.page} className="rpt-card">
                        <h2><RouteLink to={rep.page}>{tx(`index.${rep.page}.title`)}</RouteLink></h2>
                        <p>{tx(`index.${rep.page}.desc`)}</p>
                        <p className="rpt-meta">
                            <time dateTime={rep.datePublished}>{rep.datePublished}</time>
                            {' · '}
                            {tx('index.period', { period: rep.period })}
                        </p>
                    </li>
                ))}
            </ul>
        </ReportShell>
    );
}

export default ReportsIndexPage;
