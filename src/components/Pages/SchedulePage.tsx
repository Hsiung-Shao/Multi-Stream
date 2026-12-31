// 開台週表（/schedule）：公共週表＋收藏範圍＋勾選一鍵多開。
// 資料來自排程 Edge Function 發布的 snapshot（features/schedule/snapshotSource.ts）。
// 預渲染只輸出殼層（H1、說明、資料來源段落）；snapshot 在 client 端由 TanStack Query 抓，
// 所以 render 本體不碰 window／localStorage（見 memory project_ssg_prerender_202609「改靜態頁必守」）。
// SEO（CollectionPage + Breadcrumb）由 App.tsx 統一處理。設計脈絡見 PRODUCT.md。

import { useTranslation } from 'react-i18next';
import { ChevronRight, RefreshCw, AlertTriangle, UserPlus } from 'lucide-react';
import { StaticPageHeader } from '../StaticPageHeader';
import { RouteLink } from '../Navigation/RouteLink';
import { guidePage } from '../../config/guides';
import { SiteFooter } from '../SiteFooter';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { useScheduleSnapshot } from '../../features/schedule/useScheduleSnapshot';
import { ScheduleBoard } from '../../features/schedule/ScheduleBoard';
import { NewYearPanel } from '../../features/events/NewYearPanel';
import { ScheduleOverview } from '../../features/schedule/ScheduleOverview';
import { localDayKey } from '../../features/schedule/filters';
import type { ScheduleSnapshot } from '../../features/schedule/types';
import { formatRelative } from '../../features/schedule/formatTime';
import { ReportDialogProvider } from '../../features/report/ReportDialogProvider';

function LoadingState({ label }: { label: string }) {
    return (
        <div aria-busy="true" aria-label={label}>
            <div className="-mx-4 flex gap-2 border-b border-border px-4 py-2.5 sm:-mx-6 sm:px-6">
                <Skeleton className="h-8 w-40 rounded-full" />
                <Skeleton className="h-8 w-64 rounded-full" />
            </div>
            <Skeleton className="mb-3 mt-6 h-6 w-32" />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-4 gap-y-5">
                {Array.from({ length: 5 }, (_, i) => (
                    <div key={i}>
                        <Skeleton className="aspect-video w-full rounded-lg" />
                        <div className="mt-2 flex gap-2.5">
                            <Skeleton className="size-10 rounded-full" />
                            <div className="flex-1 space-y-1.5">
                                <Skeleton className="h-3.5 w-2/3" />
                                <Skeleton className="h-3 w-full" />
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/** 標題右側三格：直播中、今天（含直播中）、本週（直播中＋7 天內排程） */
function HeroStats({ snapshot }: { snapshot: ScheduleSnapshot }) {
    const { t } = useTranslation('schedule');
    const now = Date.now();
    const today = localDayKey(new Date(now).toISOString());
    const live = snapshot.live.length;
    const todayCount = live + snapshot.upcoming.filter((s) => localDayKey(s.scheduled_start ?? s.actual_start ?? '') === today).length;
    const week = live + snapshot.upcoming.length;
    const cell = (value: number, label: string, hot: boolean) => (
        <div key={label} className={`min-w-[4.5rem] rounded-xl border px-3 py-2 text-center ${hot ? 'border-[#e5173f]/70' : 'border-border'}`}>
            <div className={`text-xl font-extrabold tabular-nums leading-tight ${hot ? 'text-[#ff4d6a]' : ''}`}>{value}</div>
            <div className="text-[11px] text-muted-foreground">{label}</div>
        </div>
    );
    return (
        <div className="flex gap-2" aria-label={t('hero.stats.label')}>
            {cell(live, t('hero.stats.live'), live > 0)}
            {cell(todayCount, t('hero.stats.today'), false)}
            {cell(week, t('hero.stats.week'), false)}
        </div>
    );
}

export function SchedulePage() {
    const { t, i18n } = useTranslation('schedule');
    const locale = i18n.language || 'zh-TW';
    const query = useScheduleSnapshot();
    const snapshot = query.data;

    return (
        <div className="relative min-h-screen bg-background text-foreground">
            <StaticPageHeader title={t('title')} analyticsCategory="SchedulePage" />

            <main className="mx-auto max-w-[1280px] px-4 pb-36 sm:px-6">
                <nav aria-label="Breadcrumb" className="pt-5 text-[13px] text-muted-foreground">
                    <ol className="flex flex-wrap items-center gap-1.5">
                        <li><RouteLink to="home" className="hover:text-foreground">MultiStream Hub</RouteLink></li>
                        <li aria-hidden="true" className="inline-flex opacity-50"><ChevronRight size={13} /></li>
                        <li aria-current="page" className="font-medium text-foreground">{t('title')}</li>
                    </ol>
                </nav>

                <header className="flex flex-wrap items-end justify-between gap-4 pb-5 pt-4">
                    <div className="min-w-0">
                    <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight [text-wrap:balance] sm:text-[2.125rem]">{t('hero.title')}</h1>
                    <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground [text-wrap:pretty]">{t('hero.subtitle')}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <RouteLink
                            to="scheduleSubmit"
                            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[13px] font-medium transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <UserPlus size={14} aria-hidden="true" />
                            {t('contribute.entry')}
                        </RouteLink>
                        {/* 放在連結後面：資料到了才出現，不把連結往右推（CLS） */}
                        {snapshot && (
                            <p className="text-xs text-muted-foreground">
                                {t('state.updatedAt', { time: formatRelative(snapshot.generated_at, Date.now(), locale) })}
                            </p>
                        )}
                    </div>
                    </div>
                    {/* 設計稿 /schedule A：直播中／今天／本週 三格（資料到了才出現，放在標題列右側不推擠內文） */}
                    {snapshot && <HeroStats snapshot={snapshot} />}
                </header>

                {/* 預留一屏高：骨架比看板矮，資料到了會把「關於」與頁尾往下推；先把它們放到首屏外（首屏外的位移不計 CLS） */}
                <div className={query.isError && !snapshot ? undefined : 'min-h-svh'}>
                {snapshot && query.isError && (
                    <div role="status" className="mb-3 flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
                        <AlertTriangle size={16} className="shrink-0 text-amber-500" aria-hidden="true" />
                        <span className="flex-1">{t('state.errorStale')}</span>
                        <Button size="sm" variant="ghost" onClick={() => query.refetch()}>
                            <RefreshCw size={14} aria-hidden="true" />
                            {t('state.retry')}
                        </Button>
                    </div>
                )}

                {/* 等週表有結果才出現（不推擠骨架）；週表載入失敗時人工清單仍可看 */}
                {(snapshot || query.isError) && <NewYearPanel snapshot={snapshot} />}

                {snapshot ? (
                    <ReportDialogProvider>
                        <ScheduleBoard snapshot={snapshot} />
                    </ReportDialogProvider>
                ) : query.isError ? (
                    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-16 text-center">
                        <AlertTriangle className="text-amber-500" aria-hidden="true" />
                        <p className="font-semibold">{t('state.error')}</p>
                        <Button variant="outline" onClick={() => query.refetch()}>
                            <RefreshCw size={14} aria-hidden="true" />
                            {t('state.retry')}
                        </Button>
                    </div>
                ) : (
                    <LoadingState label={t('state.loading')} />
                )}
                </div>

                <ScheduleOverview />

                <section aria-labelledby="schedule-about-h" className="mt-10 max-w-[65ch] border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground">
                    <h2 id="schedule-about-h" className="mb-2 text-sm font-semibold text-foreground">{t('about.title')}</h2>
                    <p>{t('about.body')}</p>
                    <p className="mt-2">{t('about.tz')}</p>
                    <p className="mt-2">
                        <RouteLink to={guidePage('schedule')} className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
                            {t('about.guide')}
                        </RouteLink>
                    </p>
                    <p className="mt-2">
                        <RouteLink to="vtubers" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
                            {t('directory.title')}
                        </RouteLink>
                    </p>
                    <p className="mt-2">
                        <RouteLink to="reportStreamHours" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
                            {t('about.report')}
                        </RouteLink>
                    </p>
                </section>

                <SiteFooter analyticsCategory="SchedulePage" />
            </main>
        </div>
    );
}
