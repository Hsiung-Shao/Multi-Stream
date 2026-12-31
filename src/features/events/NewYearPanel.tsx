// 週表頁最上方的「跨年直播」限時專區（資料與下架時間見 newYear2027.ts）。
// 點一張＝加進畫布觀看，和週表卡片同一套（useWatchOnCanvas）。
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Play } from 'lucide-react';
import { cn } from '../../components/ui/utils';
import { Button } from '../../components/ui/button';
import { useWatchOnCanvas } from '../schedule/useWatchOnCanvas';
import { formatClock } from '../schedule/formatTime';
import { thumbnailUrl } from '../schedule/streamLinks';
import { streamKey, type ScheduleSnapshot } from '../schedule/types';
import { buildNyeEntries, NYE_CATEGORIES, type NyeCategory, type NyeEntry } from './newYear2027';
import { currentIndex, lineupOf } from './newYear2027Lineup';

const TICK_MS = 60_000;
/** 每類先顯示幾張（桌機兩排、手機兩排），其餘按「顯示全部」 */
const INITIAL = 10;
const INITIAL_MOBILE = 4;

export function NewYearPanel({ snapshot }: { snapshot: ScheduleSnapshot | undefined }) {
    const { t, i18n } = useTranslation('schedule');
    const lang = i18n.language || 'zh-TW';
    const { watch, busyKey } = useWatchOnCanvas('board');
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), TICK_MS);
        return () => window.clearInterval(id);
    }, []);
    const entries = useMemo(() => buildNyeEntries(snapshot, now, lang), [snapshot, now, lang]);
    const [choice, setChoice] = useState<NyeCategory>('special');
    const [expanded, setExpanded] = useState(false);

    const tabs = NYE_CATEGORIES.filter((c) => entries[c].length > 0);
    if (tabs.length === 0) return null;
    const active = tabs.includes(choice) ? choice : tabs[0];
    const list = entries[active];
    const shown = expanded ? list : list.slice(0, INITIAL);

    return (
        <section aria-labelledby="nye-title" className="mb-6 rounded-2xl border border-amber-500/40 bg-amber-500/[0.06] p-4">
            <h2 id="nye-title" className="text-lg font-bold">🎆 {t('nye.title')}</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">{t('nye.subtitle')}</p>
            <div role="group" aria-label={t('nye.title')} className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                {tabs.map((c) => (
                    <button
                        key={c}
                        type="button"
                        aria-pressed={c === active}
                        onClick={() => { setChoice(c); setExpanded(false); }}
                        className={cn(
                            'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            c === active ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground',
                        )}
                    >
                        {t(`nye.cat.${c}`)}
                        <span className="text-xs opacity-60">{entries[c].length}</span>
                    </button>
                ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
                {shown.map((e, i) => (
                    <li key={streamKey(e.stream)} className={cn('min-w-0', !expanded && i >= INITIAL_MOBILE && 'max-sm:hidden')}>
                        <NyeCard entry={e} lang={lang} busy={busyKey === streamKey(e.stream)} onOpen={() => void watch(e.stream, e.channel)} />
                        <Lineup videoId={e.stream.external_id} now={now} lang={lang} />
                    </li>
                ))}
            </ul>
            {list.length > INITIAL_MOBILE && (
                <Button variant="ghost" size="sm" className={cn('mt-3 rounded-full', list.length <= INITIAL && 'sm:hidden')} onClick={() => setExpanded(!expanded)}>
                    {expanded ? t('section.showLess') : t('nye.showAll', { count: list.length })}
                </Button>
            )}
        </section>
    );
}

/** 節目表：有表定時間就在卡片下寫現在輪到誰，點開看全部 */
function Lineup({ videoId, now, lang }: { videoId: string; now: number; lang: string }) {
    const { t } = useTranslation('schedule');
    const items = lineupOf(videoId);
    if (items.length === 0) return null;
    const current = currentIndex(items, now);
    return (
        <details className="mt-1 text-xs">
            <summary className="cursor-pointer rounded text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-300">
                {current >= 0 ? t('nye.nowPlaying', { name: items[current].name }) : t('nye.lineup')}
            </summary>
            <ol className="mt-1.5 space-y-1 text-muted-foreground">
                {items.map((item, i) => (
                    <li key={i} aria-current={i === current ? 'true' : undefined}
                        className={cn('flex gap-2 break-words', i === current && 'font-semibold text-foreground', i < current && 'opacity-60')}>
                        <span className="w-9 shrink-0 tabular-nums">{item.start ? formatClock(item.start, lang) : '・'}</span>
                        <span className="min-w-0">{item.name}</span>
                    </li>
                ))}
            </ol>
            <p className="mt-1.5 text-[11px] text-muted-foreground">{t('nye.lineupNote')}</p>
        </details>
    );
}

function NyeCard({ entry: { stream, channel }, lang, busy, onOpen }: { entry: NyeEntry; lang: string; busy: boolean; onOpen: () => void }) {
    const { t } = useTranslation('schedule');
    // Twitch 預覽圖只有開台中才有
    const src = stream.platform === 'twitch' && stream.status !== 'live' ? null : thumbnailUrl(stream, channel);
    const [broken, setBroken] = useState(false);
    const live = stream.status === 'live';
    return (
        <button type="button" onClick={onOpen} disabled={busy}
            className="group block w-full cursor-pointer rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="relative aspect-video overflow-hidden rounded-lg bg-foreground/[0.06]">
                {src && !broken ? (
                    <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="size-full object-cover" />
                ) : (
                    <div className="grid size-full place-items-center">
                        {channel?.avatar
                            ? <img src={channel.avatar} alt="" loading="lazy" className="size-12 rounded-full object-cover" />
                            : <Play className="size-6 text-muted-foreground" aria-hidden="true" />}
                    </div>
                )}
                <span className={cn('absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-white', live ? 'bg-[#e5173f]' : 'bg-black/75')}>
                    {live ? t('section.live') : formatClock(stream.scheduled_start, lang)}
                </span>
                {busy && <span className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="size-6 animate-spin text-white" aria-hidden="true" /></span>}
            </div>
            <p className="mt-1.5 line-clamp-2 text-[13px] font-medium leading-snug group-hover:underline">{stream.title}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{channel?.name}</p>
        </button>
    );
}
