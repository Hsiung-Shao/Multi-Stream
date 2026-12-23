/** 還沒有時間軸的歌回：數量、前幾場與展開，每一場連到帶入該影片的投稿頁。個人週表頁與 /songs 的 VTuber 頁共用。 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ListPlus } from 'lucide-react';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { cn } from '../../../components/ui/utils';
import type { ScheduleStream } from '../../schedule/types';
import { songSubmitHref } from '../lib/submitLink';
import { formatYmd } from './console/dateText';

export function MissingTimelines({ streams, preview, className }: { streams: ScheduleStream[]; /** 收合時先列幾場 */ preview: number; className?: string }) {
    const { t, i18n } = useTranslation('songs');
    const [expanded, setExpanded] = useState(false);
    if (streams.length === 0) return null;
    const shown = expanded ? streams : streams.slice(0, preview);
    return (
        <div data-missing-timelines className={className}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
                <p className="text-[13px] font-medium text-foreground">{t('missing.title', { count: streams.length })}</p>
                {streams.length > preview && (
                    <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpanded((v) => !v)}
                        className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-[13px] text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {t(expanded ? 'missing.collapse' : 'missing.expand')}
                        <ChevronDown size={14} className={cn('transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
                    </button>
                )}
            </div>
            {shown.length > 0 && (
                <ScrollArea type="auto" className="[&>[data-radix-scroll-area-viewport]]:max-h-80 [&>div>div]:!block">
                    <ul className="flex flex-col py-0.5 pr-3">
                        {shown.map((s) => (
                            <li key={s.external_id} className="flex min-w-0 items-center gap-3 border-t border-border/60 py-2 first:border-t-0">
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-foreground">{s.title}</span>
                                    <span className="text-xs tabular-nums text-muted-foreground">{formatYmd(s.actual_start ?? s.actual_end ?? null)}</span>
                                </span>
                                <a
                                    href={songSubmitHref(i18n.language, s.external_id)}
                                    rel="nofollow"
                                    aria-label={t('missing.addFor', { title: s.title })}
                                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border px-3 text-xs font-semibold text-foreground hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <ListPlus size={13} aria-hidden="true" />
                                    {t('missing.add')}
                                </a>
                            </li>
                        ))}
                    </ul>
                </ScrollArea>
            )}
        </div>
    );
}
