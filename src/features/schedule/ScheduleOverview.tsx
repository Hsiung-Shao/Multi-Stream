/**
 * /schedule 的「週表概況」：近期活躍的實況主分布（snapshot 匯出）＋開台習慣（開台時數報告的資料）。
 * 兩份都是 build 時靜態 import 的 JSON，預渲染與 client 一致，hydrate 安全；爬蟲不跑 JS 也看得到。
 * 更新：scripts/schedule-overview/export-overview.mjs（概況）；報告換季時改下面的 import。
 */
import { useTranslation } from 'react-i18next';
import overview from '../../data/schedule-overview.json';
import hours from '../../data/reports/stream-hours-2026-11.json';
import { RouteLink } from '../../components/Navigation/RouteLink';

/** 預渲染與 client 的語系可能不同，數字一律用固定格式，避免 hydrate 不一致 */
const num = new Intl.NumberFormat('en-US');
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** 開台時數報告的重點：最多人開台的整點、晚上 7 點到午夜的比例、平台比例 */
export function streamHabits(byHour: readonly number[], byPlatform: { twitch: number; youtube: number }) {
    const total = byHour.reduce((a, b) => a + b, 0);
    const peakHour = byHour.reduce((best, n, h) => (n > byHour[best] ? h : best), 0);
    const evening = byHour.slice(19).reduce((a, b) => a + b, 0);
    return { peakHour, eveningPct: pct(evening, total), youtubePct: pct(byPlatform.youtube, byPlatform.youtube + byPlatform.twitch) };
}

const REGIONS = ['TW', 'HK', 'MY', 'JP', 'KR', 'OTHER'] as const;

export function ScheduleOverview() {
    const { t } = useTranslation('schedule');
    const habits = streamHabits(hours.byHour, hours.byPlatform);
    const regions = REGIONS.filter((r) => overview.byNationality[r] > 0);
    return (
        <section aria-labelledby="schedule-overview-h" className="mt-16 border-t border-border pt-6 text-sm leading-relaxed text-muted-foreground">
            <h2 id="schedule-overview-h" className="mb-2 text-sm font-semibold text-foreground">{t('overview.title')}</h2>
            <p className="max-w-[65ch]">
                {t('overview.active', {
                    date: overview.generatedAt,
                    channels: num.format(overview.channels),
                    twitch: num.format(overview.withTwitch),
                    agencies: overview.agencies,
                    corporate: num.format(overview.corporateChannels),
                    groups: overview.groups,
                })}
            </p>
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">{t('overview.regions')}</h3>
                    <ul className="mt-1.5 space-y-0.5 text-[13px]">
                        {regions.map((r) => (
                            <li key={r} className="flex justify-between gap-4">
                                <span>{t(`nationality.${r}`)}</span>
                                <span className="tabular-nums text-foreground">{num.format(overview.byNationality[r])}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">{t('overview.topAgencies')}</h3>
                    <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-[13px] marker:text-muted-foreground">
                        {overview.topAgencies.map((a, i) => (
                            <li key={`${i}-${a.name}`}>
                                <span className="flex justify-between gap-4">
                                    <span>{a.name}</span>
                                    <span className="tabular-nums text-foreground">{t('overview.agencyChannels', { count: a.channels })}</span>
                                </span>
                            </li>
                        ))}
                    </ol>
                </div>
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">{t('overview.habits')}</h3>
                    <p className="mt-1.5 text-[13px]">
                        {t('overview.habitsBody', {
                            from: hours.period.from,
                            to: hours.period.to,
                            streams: num.format(hours.totalStreams),
                            vtubers: num.format(hours.vtubers),
                            peak: habits.peakHour,
                            evening: habits.eveningPct,
                            median: hours.medianHours.all,
                            youtube: habits.youtubePct,
                            twitch: 100 - habits.youtubePct,
                        })}
                    </p>
                    <RouteLink to="reportStreamHours" className="mt-2 inline-block font-medium text-foreground underline underline-offset-4 hover:text-primary">
                        {t('overview.reportLink')}
                    </RouteLink>
                </div>
            </div>
        </section>
    );
}
