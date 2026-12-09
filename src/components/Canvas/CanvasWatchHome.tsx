/**
 * 空畫布的「觀看首頁」（2026-12-09 使用者提議：像 Twitch 首頁，依收藏有在開台的內容顯示）。
 * 由上到下：精選輪播 → 你的收藏正在直播 → 你可能會喜歡（或週表上正在直播）→ 即將開台。
 *
 * - 資料由 features/canvasHome/watchHome.ts 組（純函式）；收藏直播狀態沿用既有檢查，週表走同源 snapshot（edge 快取）
 * - 精選只放縮圖不自動播放：多一個 iframe 會拖慢畫布，畫面也會變回「別人的影片」
 * - 加入畫布：收藏走 loadFavoritesToCanvas，週表場次單選走 useWatchOnCanvas、多選走 openOnCanvas（不另寫一套）
 * - 沒有任何可顯示的內容（週表載入失敗、目前沒人開台、也沒有收藏在開）→ 顯示 fallback（原本的功能介紹）
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Loader2, Plus, Play } from 'lucide-react';
import { useFavorites } from '../../hooks/useFavorites';
import { useStreamStore } from '../../store/useStreamStore';
import { loadFavoritesToCanvas } from '../../features/favorites/loadFavoritesToCanvas';
import { useScheduleSnapshot } from '../../features/schedule/useScheduleSnapshot';
import { useWatchOnCanvas } from '../../features/schedule/useWatchOnCanvas';
import { openOnCanvas, toOpenTargets } from '../../features/schedule/openOnCanvas';
import { formatClock, formatRelative } from '../../features/schedule/formatTime';
import { schedulePersonPage } from '../../config/schedulePerson';
import { buildWatchHome, type HomeCard, type ScheduleCard } from '../../features/canvasHome/watchHome';
import { RouteLink } from '../Navigation/RouteLink';
import { Checkbox } from '../ui/checkbox';
import { Button } from '../ui/button';
import { cn } from '../ui/utils';

/** 列表一開始顯示幾張（兩排），其餘按「顯示更多」 */
const GRID_INITIAL = 8;
/** 「即將開台」的相對時間與過濾要跟著時間走 */
const CLOCK_TICK_MS = 60_000;

const PLATFORM_COLOR: Record<HomeCard['platform'], string> = {
    twitch: '#9146FF',
    youtube: '#FF0000',
    other: '#94a3b8',
};

export function CanvasWatchHome({ fallback }: { fallback: ReactNode }) {
    const { t, i18n } = useTranslation(['common', 'favorites']);
    const { favorites } = useFavorites();
    const snapshot = useScheduleSnapshot();
    const { watch } = useWatchOnCanvas('canvas_home');

    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
        return () => window.clearInterval(id);
    }, []);

    const home = useMemo(() => buildWatchHome(favorites, snapshot.data, now), [favorites, snapshot.data, now]);

    // 可勾選的卡片（收藏區＋推薦區）；勾選後卡片下播或被刪掉就不算進「加入所選」
    const selectable = useMemo(() => {
        const m = new Map<string, HomeCard>();
        for (const c of [...home.favorites, ...home.recommended]) m.set(c.key, c);
        return m;
    }, [home.favorites, home.recommended]);
    const [selected, setSelected] = useState<Set<string>>(() => new Set());
    const selectedCards = useMemo(() => [...selected].map((k) => selectable.get(k)).filter((c): c is HomeCard => !!c), [selected, selectable]);
    const [busy, setBusy] = useState(false);

    const toggle = useCallback((key: string) => setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    }), []);

    /** 多張一起加入：收藏先、週表場次後，逐一 await（addStream 依畫布現況排版，並行會互相覆蓋） */
    const addMany = useCallback(async (cards: readonly HomeCard[]) => {
        if (busy || cards.length === 0) return;
        setBusy(true);
        try {
            let count = await loadFavoritesToCanvas(cards.flatMap((c) => (c.kind === 'favorite' ? [c.fav] : [])));
            const sched = cards.filter((c): c is ScheduleCard => c.kind === 'schedule');
            if (sched.length > 0) {
                const channels = Object.fromEntries(sched.flatMap((c) => (c.channel ? [[c.stream.vtuber_id, c.channel]] : [])));
                const { streams, addStream } = useStreamStore.getState();
                const res = await openOnCanvas(toOpenTargets(sched.map((c) => c.stream), channels), streams.length, addStream);
                count += res.added;
            }
            toast.success(t('favorites:added_count', { count }));
            setSelected(new Set());
        } finally {
            setBusy(false);
        }
    }, [busy, t]);

    /** 點一張：收藏直接加入；週表場次走 useWatchOnCanvas（已在畫布、畫布已滿、失敗都有提示） */
    const openOne = useCallback((card: HomeCard) => {
        if (card.kind === 'favorite') void addMany([card]);
        else void watch(card.stream, card.channel);
    }, [addMany, watch]);

    const hasContent = home.featured.length > 0 || home.upcoming.length > 0;
    if (!hasContent) {
        // 第一次載入週表時先留位置（有收藏在開的話上面那段已經有內容，不會走到這裡）
        if (snapshot.isPending) return <WatchHomeSkeleton />;
        return <>{fallback}</>;
    }

    const lang = i18n.language;
    return (
        <div className="space-y-10 text-left">
            {home.featured.length > 0 && (
                <FeaturedCarousel cards={home.featured} busy={busy} onOpen={openOne} />
            )}

            {home.favorites.length > 0 && (
                <section data-tour="empty-favorites" aria-labelledby="home-favorites-title">
                    <SectionHeader id="home-favorites-title" title={t('empty_state.home_favorites_live')}
                        subtitle={t('empty_state.favorites_live_count', { count: home.favorites.length })} />
                    <CardGrid cards={home.favorites} selected={selected} busy={busy} onToggle={toggle} onOpen={openOne} />
                </section>
            )}

            {home.recommended.length > 0 && (
                <section aria-labelledby="home-recommended-title">
                    <SectionHeader id="home-recommended-title"
                        title={t(home.personal ? 'empty_state.home_recommended' : 'empty_state.home_live_now')}
                        action={<RouteLink to="schedule" className="text-xs text-sky-300 hover:underline">{t('empty_state.home_full_schedule')}</RouteLink>} />
                    <CardGrid cards={home.recommended} selected={selected} busy={busy} onToggle={toggle} onOpen={openOne} />
                </section>
            )}

            {home.upcoming.length > 0 && (
                <section aria-labelledby="home-upcoming-title">
                    <SectionHeader id="home-upcoming-title" title={t('empty_state.home_upcoming')} />
                    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                        {home.upcoming.map((c) => (
                            <UpcomingCardView key={c.key + c.stream.external_id} card={c} now={now} lang={lang} />
                        ))}
                    </ul>
                </section>
            )}

            {selectedCards.length > 0 && (
                <div className="sticky bottom-28 z-20 mx-auto flex w-fit items-center gap-2 rounded-full border border-white/10 bg-black/80 px-3 py-2 shadow-lg backdrop-blur">
                    <Button size="sm" className="h-8 rounded-full" disabled={busy} onClick={() => addMany(selectedCards)}>
                        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                        {t('empty_state.favorites_add_selected', { count: selectedCards.length })}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 rounded-full text-white/70" disabled={busy} onClick={() => setSelected(new Set())}>
                        {t('empty_state.home_clear_selection')}
                    </Button>
                </div>
            )}
        </div>
    );
}

function SectionHeader({ id, title, subtitle, action }: { id: string; title: string; subtitle?: string; action?: ReactNode }) {
    return (
        <div className="mb-3 flex items-end justify-between gap-3">
            <div>
                <h2 id={id} className="text-lg font-semibold text-white">{title}</h2>
                {subtitle && <p className="text-xs text-white/50">{subtitle}</p>}
            </div>
            {action}
        </div>
    );
}

/** 縮圖：載入失敗（Twitch 預覽圖在下播後會 404、YouTube 偶爾沒圖）退回頭像或色塊 */
function Thumb({ card, className }: { card: HomeCard; className?: string }) {
    const [broken, setBroken] = useState(false);
    useEffect(() => setBroken(false), [card.thumbnail]);
    return (
        <div className={cn('relative aspect-video overflow-hidden rounded-lg bg-white/5', className)}>
            {card.thumbnail && !broken ? (
                <img src={card.thumbnail} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)}
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
            ) : (
                <div className="flex size-full items-center justify-center" style={{ background: `${PLATFORM_COLOR[card.platform]}22` }}>
                    {card.avatar
                        ? <img src={card.avatar} alt="" loading="lazy" className="size-16 rounded-full object-cover" />
                        : <Play className="size-8 text-white/40" aria-hidden />}
                </div>
            )}
        </div>
    );
}

function LiveBadge() {
    const { t } = useTranslation('common');
    return <span className="rounded bg-red-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t('empty_state.favorites_live')}</span>;
}

function CardMeta({ card }: { card: HomeCard }) {
    const { t } = useTranslation('common');
    const chips: string[] = [];
    if (card.category) chips.push(card.category);
    if (card.kind === 'schedule' && card.reason) chips.push(t(card.reason === 'agency' ? 'empty_state.home_reason_agency' : 'empty_state.home_reason_group'));
    return (
        <div className="mt-2 flex min-w-0 gap-2">
            {card.avatar
                ? <img src={card.avatar} alt="" loading="lazy" className="mt-0.5 size-8 shrink-0 rounded-full object-cover" />
                : <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: PLATFORM_COLOR[card.platform] }} aria-hidden />}
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-white/90">{card.title || card.name}</p>
                {card.title && <p className="truncate text-xs text-white/55">{card.name}</p>}
                {chips.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                        {chips.map((c) => <span key={c} className="max-w-full truncate rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">{c}</span>)}
                    </div>
                )}
            </div>
        </div>
    );
}

function CardGrid({ cards, selected, busy, onToggle, onOpen }: {
    cards: readonly HomeCard[];
    selected: ReadonlySet<string>;
    busy: boolean;
    onToggle: (key: string) => void;
    onOpen: (card: HomeCard) => void;
}) {
    const { t } = useTranslation('common');
    const [expanded, setExpanded] = useState(false);
    const shown = expanded ? cards : cards.slice(0, GRID_INITIAL);
    return (
        <>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {shown.map((c) => (
                    <li key={c.key} className="group relative">
                        <button type="button" disabled={busy} onClick={() => onOpen(c)}
                            title={t('empty_state.favorites_add_one', { name: c.name })}
                            className="block w-full cursor-pointer rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                            <div className="relative">
                                <Thumb card={c} />
                                <div className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1">
                                    <LiveBadge />
                                    {c.kind === 'favorite' && c.viewerCount != null && (
                                        <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white/90">
                                            {t('empty_state.favorites_viewers', { count: c.viewerCount })}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <CardMeta card={c} />
                        </button>
                        {/* 勾選框疊在縮圖左上（在 button 外，避免巢狀互動元素）；滑過或已勾選時才明顯 */}
                        <div className={cn('absolute left-1.5 top-1.5 rounded bg-black/60 p-1 transition-opacity',
                            selected.has(c.key) ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
                            <Checkbox checked={selected.has(c.key)} disabled={busy} onCheckedChange={() => onToggle(c.key)}
                                aria-label={t('empty_state.favorites_select', { name: c.name })} />
                        </div>
                    </li>
                ))}
            </ul>
            {cards.length > GRID_INITIAL && (
                <div className="mt-3 flex justify-center">
                    <Button variant="ghost" size="sm" className="text-white/70" onClick={() => setExpanded((v) => !v)}>
                        {t(expanded ? 'empty_state.home_show_less' : 'empty_state.home_show_more')}
                    </Button>
                </div>
            )}
        </>
    );
}

function FeaturedCarousel({ cards, busy, onOpen }: { cards: readonly HomeCard[]; busy: boolean; onOpen: (card: HomeCard) => void }) {
    const { t } = useTranslation('common');
    const [index, setIndex] = useState(0);
    // 精選數量變少（下播）時不要指到空位
    const i = Math.min(index, cards.length - 1);
    const card = cards[i];
    const step = (d: number) => setIndex((i + d + cards.length) % cards.length);
    return (
        <section aria-roledescription="carousel" aria-labelledby="home-featured-title">
            <h2 id="home-featured-title" className="sr-only">{t('empty_state.home_featured')}</h2>
            <div className="flex items-center gap-3">
                {cards.length > 1 && (
                    <Button variant="ghost" size="icon" className="shrink-0 text-white/70" onClick={() => step(-1)} aria-label={t('empty_state.home_prev')}>
                        <ChevronLeft />
                    </Button>
                )}
                <div className="group grid min-w-0 flex-1 gap-4 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] p-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
                    aria-roledescription="slide" aria-label={t('empty_state.home_slide', { index: i + 1, count: cards.length })}>
                    <button type="button" disabled={busy} onClick={() => onOpen(card)} className="relative block cursor-pointer text-left"
                        title={t('empty_state.favorites_add_one', { name: card.name })}>
                        <Thumb card={card} className="rounded-lg" />
                        <span className="pointer-events-none absolute left-2 top-2"><LiveBadge /></span>
                    </button>
                    <div className="flex min-w-0 flex-col justify-center gap-2">
                        <div className="flex items-center gap-2">
                            {card.avatar && <img src={card.avatar} alt="" className="size-10 rounded-full object-cover" />}
                            <p className="truncate text-base font-semibold text-white">{card.name}</p>
                        </div>
                        {card.title && <p className="line-clamp-3 text-sm text-white/75">{card.title}</p>}
                        <div className="flex flex-wrap gap-1">
                            {card.category && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/70">{card.category}</span>}
                            {card.kind === 'favorite' && card.viewerCount != null && (
                                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-white/70">{t('empty_state.favorites_viewers', { count: card.viewerCount })}</span>
                            )}
                        </div>
                        <Button size="sm" className="mt-1 w-fit" disabled={busy} onClick={() => onOpen(card)}>
                            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
                            {t('empty_state.home_watch')}
                        </Button>
                    </div>
                </div>
                {cards.length > 1 && (
                    <Button variant="ghost" size="icon" className="shrink-0 text-white/70" onClick={() => step(1)} aria-label={t('empty_state.home_next')}>
                        <ChevronRight />
                    </Button>
                )}
            </div>
            {cards.length > 1 && (
                <div className="mt-3 flex justify-center gap-1.5">
                    {cards.map((c, n) => (
                        <button key={c.key} type="button" onClick={() => setIndex(n)}
                            aria-label={t('empty_state.home_slide', { index: n + 1, count: cards.length })}
                            aria-current={n === i}
                            className={cn('h-1.5 rounded-full transition-all', n === i ? 'w-6 bg-white/80' : 'w-1.5 bg-white/30 hover:bg-white/50')} />
                    ))}
                </div>
            )}
        </section>
    );
}

function UpcomingCardView({ card, now, lang }: { card: ScheduleCard; now: number; lang: string }) {
    const { t } = useTranslation('common');
    const start = card.stream.scheduled_start;
    const when = `${formatClock(start, lang)} · ${formatRelative(start, now, lang)}`;
    const body = (
        <>
            <Thumb card={card} />
            <div className="mt-2 min-w-0">
                <p className="truncate text-xs text-sky-300">{t('empty_state.home_starts_at', { time: when })}</p>
                <p className="truncate text-sm font-medium text-white/90">{card.name}</p>
                {card.title && <p className="truncate text-xs text-white/55">{card.title}</p>}
                {card.isFavorite && <span className="mt-1 inline-block rounded bg-pink-500/20 px-1.5 py-0.5 text-[10px] text-pink-200">{t('empty_state.home_favorite_badge')}</span>}
            </div>
        </>
    );
    const slug = card.channel?.slug;
    return (
        <li className="group">
            {slug ? <RouteLink to={schedulePersonPage(slug)} className="block rounded-lg">{body}</RouteLink> : <div>{body}</div>}
        </li>
    );
}

function WatchHomeSkeleton() {
    return (
        <div className="space-y-6" aria-hidden>
            <div className="aspect-[21/9] w-full animate-pulse rounded-xl bg-white/5" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {Array.from({ length: 4 }, (_, n) => <div key={n} className="aspect-video animate-pulse rounded-lg bg-white/5" />)}
            </div>
        </div>
    );
}
