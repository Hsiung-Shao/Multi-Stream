/**
 * /songs 的 VTuber 頁與週表的連結：直播中或下一場、個人週表連結、還沒有時間軸的歌回。
 * 附屬資訊：讀不到就整塊不顯示。載入中先留高度，資料到了不把下面的歌單往下推（CLS）。
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { RouteLink } from '../../../../components/Navigation/RouteLink';
import { schedulePersonPage } from '../../../../config/schedulePerson';
import { isPastScheduled } from '../../../schedule/filters';
import { formatDayHeading, formatDayTime } from '../../../schedule/formatTime';
import { taipeiDate } from '../../../schedule/restClient';
import { useVtuberSchedule } from '../../../schedule/usePersonSchedule';
import type { ScheduleStream } from '../../../schedule/types';
import { buildVideoIndex } from '../../lib/catalogIndex';
import { missingTimelines, nextStream } from '../../lib/timelineStatus';
import type { SongVideo } from '../../songsSource';
import { MissingTimelines } from '../MissingTimelines';

export function ScheduleLink({ slug, className }: { slug: string; className?: string }) {
    const { t } = useTranslation('songs');
    return (
        <RouteLink to={schedulePersonPage(slug)} className={className}>
            <CalendarDays className="size-3.5" aria-hidden="true" />
            {t('vtuber.schedule')}
        </RouteLink>
    );
}

/** 時間未定的場次只存台北日期的 00:00，只顯示日期 */
function whenText(stream: ScheduleStream, locale: string): string {
    if (!stream.scheduled_start) return '';
    return stream.time_tbd ? formatDayHeading(taipeiDate(Date.parse(stream.scheduled_start)), locale) : formatDayTime(stream.scheduled_start, locale);
}

export function VtuberScheduleCard({ vtuberId, catalogVideos }: { vtuberId: string; catalogVideos: SongVideo[] }) {
    const { t, i18n } = useTranslation('songs');
    const { data, isPending } = useVtuberSchedule(vtuberId);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        // 播放頁常開著很久：時間到了的場次要從「下一場」拿掉
        const id = setInterval(() => setNow(Date.now()), 60_000);
        return () => clearInterval(id);
    }, []);
    const index = useMemo(() => buildVideoIndex(catalogVideos), [catalogVideos]);
    const missing = useMemo(() => missingTimelines(data?.recent ?? [], index), [data, index]);
    if (isPending) return <div aria-hidden="true" className="h-[118px] rounded-xl bg-muted/40 sm:h-[90px]" />;
    if (!data) return null;
    const next = nextStream(data.live, data.upcoming.filter((s) => !isPastScheduled(s, now)));
    return (
        <section aria-label={t('vtuber.schedule')} data-vtuber-schedule className="rounded-xl border border-border px-4 py-2.5">
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                <p className="min-w-0 basis-full truncate text-[13px] text-muted-foreground sm:flex-1 sm:basis-0">
                    {next ? (
                        <>
                            <span className="font-bold text-foreground">{t(`vtuber.next.${next.kind}`)}</span>
                            {[next.kind === 'live' ? '' : whenText(next.stream, i18n.language), next.stream.title].filter(Boolean).map((part) => `・${part}`)}
                        </>
                    ) : t('vtuber.next.none')}
                </p>
                <ScheduleLink slug={data.slug} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-input px-3 text-[13px] font-medium text-foreground/80 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
            <MissingTimelines key={vtuberId} streams={missing} preview={0} className="mt-1 border-t border-border/60 pt-1" />
        </section>
    );
}
