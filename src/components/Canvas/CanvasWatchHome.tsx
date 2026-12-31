/**
 * 空畫布的「觀看首頁」（2026-12-09 使用者提議：像 Twitch 首頁，依收藏有在開台的內容顯示）。
 * 版面＝一屏放得下、不出捲軸（2026-12-10 使用者要求）：上面精選輪播吃剩下的高度，下面一排分頁卡片列
 * （你的收藏正在直播／你可能會喜歡（或週表上正在直播）／即將開台 用頁籤切換，一頁幾張依寬度算）。
 *
 * - 資料由 features/canvasHome/watchHome.ts 組（純函式）；收藏直播狀態沿用既有檢查，週表走同源 snapshot（edge 快取）
 * - 精選只放縮圖不自動播放：多一個 iframe 會拖慢畫布，畫面也會變回「別人的影片」
 * - 加入畫布：收藏走 loadFavoritesToCanvas，週表場次單選走 useWatchOnCanvas、多選走 openOnCanvas（不另寫一套）
 * - 沒有任何可顯示的內容（週表載入失敗、目前沒人開台、也沒有收藏在開）→ 顯示 fallback（原本的功能介紹）
 * - 外層（CanvasEmptyState）要給定高度的 flex 欄；這裡用 flex-1 min-h-0 吃滿剩下的空間
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Loader2, Plus, Play } from 'lucide-react';
import { useFavorites } from '../../hooks/useFavorites';
import { useStreamStore } from '../../store/useStreamStore';
import { loadFavoritesToCanvas } from '../../features/favorites/loadFavoritesToCanvas';
import { useScheduleSnapshot } from '../../features/schedule/useScheduleSnapshot';
import { useWatchOnCanvas } from '../../features/schedule/useWatchOnCanvas';
import { openOnCanvas, toOpenTargets } from '../../features/schedule/openOnCanvas';
import { PlatformTbdTag } from '../../features/schedule/PlatformChoice';
import { formatClock, formatRelative } from '../../features/schedule/formatTime';
import { schedulePersonPage } from '../../config/schedulePerson';
import { buildNyeEntries, NYE_CATEGORIES } from '../../features/events/newYear2027';
import { buildWatchHome, scheduleCard, type HomeCard, type ScheduleCard } from '../../features/canvasHome/watchHome';
import { RouteLink } from '../Navigation/RouteLink';
import { Checkbox } from '../ui/checkbox';
import { Button } from '../ui/button';
import { cn } from '../ui/utils';

/** 「即將開台」的相對時間與過濾要跟著時間走 */
const CLOCK_TICK_MS = 60_000;
/** 卡片列一張卡的最小寬度（含間距）；一頁幾張＝列寬能放幾張，介於 2～6 */
const SHELF_CARD_MIN_PX = 200;
const SHELF_GAP_PX = 16;
const SHELF_COLS_MIN = 2;
const SHELF_COLS_MAX = 6;
/** 量不到寬度時（測試環境、第一次繪製前）先用這個 */
const SHELF_COLS_DEFAULT = 4;

const PLATFORM_COLOR: Record<HomeCard['platform'], string> = {
    twitch: '#9146FF',
    youtube: '#FF0000',
    other: '#94a3b8',
};
/** 縮圖右上角的平台標籤（品牌名不翻譯）；其他平台不標 */
const PLATFORM_LABEL: Record<HomeCard['platform'], string | null> = {
    twitch: 'Twitch',
    youtube: 'YouTube',
    other: null,
};

type ShelfTab = 'nye' | 'favorites' | 'recommended' | 'upcoming';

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

    // 限時：跨年直播頁籤，只放已開播的（還沒開的在週表頁的跨年專區）
    const nye = useMemo(() => {
        if (snapshot.isPending) return []; // 等週表有結果再一起出現，避免先冒出一個頁籤再換版面
        const entries = buildNyeEntries(snapshot.data, now, i18n.language || 'zh-TW');
        return NYE_CATEGORIES.flatMap((c) => entries[c])
            .filter((e) => e.stream.status === 'live')
            .map((e) => scheduleCard(e.stream, e.channel, false, null));
    }, [snapshot.data, snapshot.isPending, now, i18n.language]);

    // 可勾選的卡片（收藏區＋推薦區＋跨年）；勾選後卡片下播或被刪掉就不算進「加入所選」
    const selectable = useMemo(() => {
        const m = new Map<string, HomeCard>();
        for (const c of [...home.favorites, ...home.recommended, ...nye]) m.set(c.key, c);
        return m;
    }, [home.favorites, home.recommended, nye]);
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

    // 頁籤：只列有內容的；選的那個沒內容了（下播）就退回第一個
    const tabs = useMemo(() => {
        const list: { id: ShelfTab; label: string; count: number }[] = [];
        if (home.favorites.length > 0) list.push({ id: 'favorites', label: t('empty_state.home_favorites_live'), count: home.favorites.length });
        if (nye.length > 0) list.push({ id: 'nye', label: `🎆 ${t('empty_state.home_nye')}`, count: nye.length });
        if (home.recommended.length > 0) {
            list.push({ id: 'recommended', label: t(home.personal ? 'empty_state.home_recommended' : 'empty_state.home_live_now'), count: home.recommended.length });
        }
        if (home.upcoming.length > 0) list.push({ id: 'upcoming', label: t('empty_state.home_upcoming'), count: home.upcoming.length });
        return list;
    }, [home, nye, t]);
    const [tabChoice, setTabChoice] = useState<ShelfTab | null>(null);
    const tab = tabs.find((x) => x.id === tabChoice)?.id ?? tabs[0]?.id ?? null;

    const hasContent = home.featured.length > 0 || tabs.length > 0;
    if (!hasContent) {
        // 第一次載入週表時先留位置（有收藏在開的話上面那段已經有內容，不會走到這裡）
        if (snapshot.isPending) return <WatchHomeSkeleton />;
        return <>{fallback}</>;
    }

    const lang = i18n.language;
    const shelfCards = tab === 'favorites' ? home.favorites : tab === 'nye' ? nye : tab === 'recommended' ? home.recommended : [];
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-5 text-left">
            {home.featured.length > 0 && (
                <FeaturedCarousel cards={home.featured} busy={busy} onOpen={openOne} />
            )}

            {tab && (
                <section className="shrink-0" aria-label={tabs.find((x) => x.id === tab)?.label}>
                    <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
                        <div role="tablist" className="flex min-w-0 flex-wrap gap-1">
                            {tabs.map((x) => (
                                <button key={x.id} type="button" role="tab" aria-selected={x.id === tab}
                                    data-tour={x.id === 'favorites' ? 'empty-favorites' : undefined}
                                    onClick={() => setTabChoice(x.id)}
                                    className={cn('rounded-full px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                                        x.id === tab ? 'bg-white/15 font-semibold text-white' : 'text-white/60 hover:bg-white/5 hover:text-white/90')}>
                                    {x.label}
                                    <span className="ml-1.5 text-xs text-white/50">{x.count}</span>
                                </button>
                            ))}
                        </div>
                        {/* 有勾選時這裡換成「加入所選」，不另外疊一條浮動列（不多佔高度） */}
                        {selectedCards.length > 0 ? (
                            <div className="flex shrink-0 items-center gap-1">
                                <Button size="sm" className="h-8 rounded-full" disabled={busy} onClick={() => addMany(selectedCards)}>
                                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                                    {t('empty_state.favorites_add_selected', { count: selectedCards.length })}
                                </Button>
                                <Button size="sm" variant="ghost" className="h-8 rounded-full text-white/70" disabled={busy} onClick={() => setSelected(new Set())}>
                                    {t('empty_state.home_clear_selection')}
                                </Button>
                            </div>
                        ) : (
                            <RouteLink to="schedule" className="shrink-0 text-xs text-sky-300 hover:underline">{t('empty_state.home_full_schedule')}</RouteLink>
                        )}
                    </div>
                    {tab === 'upcoming' ? (
                        <Shelf key={tab} items={home.upcoming} itemKey={(c) => c.key + c.stream.external_id}
                            render={(c) => <UpcomingCardView card={c} now={now} lang={lang} />} />
                    ) : (
                        <Shelf key={tab} items={shelfCards} itemKey={(c) => c.key}
                            render={(c) => <LiveCardView card={c} selected={selected.has(c.key)} busy={busy} onToggle={toggle} onOpen={openOne} />} />
                    )}
                </section>
            )}
        </div>
    );
}

/** 依列寬算一頁幾張；量不到（沒有 ResizeObserver）就用預設 */
function useShelfColumns() {
    const ref = useRef<HTMLDivElement>(null);
    const [cols, setCols] = useState(SHELF_COLS_DEFAULT);
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(([entry]) => {
            const w = entry.contentRect.width;
            if (w <= 0) return;
            const n = Math.floor((w + SHELF_GAP_PX) / (SHELF_CARD_MIN_PX + SHELF_GAP_PX));
            setCols(Math.min(SHELF_COLS_MAX, Math.max(SHELF_COLS_MIN, n)));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return { ref, cols };
}

/** 一排卡片、左右翻頁（不往下長，所以整頁不會出捲軸） */
function Shelf<T>({ items, itemKey, render }: { items: readonly T[]; itemKey: (item: T) => string; render: (item: T) => ReactNode }) {
    const { t } = useTranslation('common');
    const { ref, cols } = useShelfColumns();
    const pages = Math.max(1, Math.ceil(items.length / cols));
    const [page, setPage] = useState(0);
    // 卡片變少或列變寬時不要停在空頁
    const p = Math.min(page, pages - 1);
    const shown = items.slice(p * cols, p * cols + cols);
    return (
        <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="shrink-0 text-white/70 disabled:opacity-20" disabled={p === 0}
                onClick={() => setPage(p - 1)} aria-label={t('empty_state.home_prev')}>
                <ChevronLeft />
            </Button>
            <div ref={ref} className="min-w-0 flex-1">
                <ul className="grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {shown.map((item) => <li key={itemKey(item)} className="group relative min-w-0">{render(item)}</li>)}
                </ul>
            </div>
            <Button variant="ghost" size="icon" className="shrink-0 text-white/70 disabled:opacity-20" disabled={p >= pages - 1}
                onClick={() => setPage(p + 1)} aria-label={t('empty_state.home_next')}>
                <ChevronRight />
            </Button>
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
            {card.kind === 'schedule' && card.platformTbd && (
                <PlatformTbdTag className="pointer-events-none absolute right-1.5 top-1.5 border-white/20 bg-black/70 text-[10px] text-white/80" />
            )}
            {PLATFORM_LABEL[card.platform] && (
                <span className="pointer-events-none absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                    style={{ background: PLATFORM_COLOR[card.platform] }}>
                    {PLATFORM_LABEL[card.platform]}
                </span>
            )}
        </div>
    );
}

function LiveBadge() {
    const { t } = useTranslation('common');
    return <span className="rounded bg-red-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">{t('empty_state.favorites_live')}</span>;
}

/** 卡片下方資訊；標籤只排一行（多的截掉），每張卡高度一樣，翻頁時列不會跳 */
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
                <p className="truncate text-xs text-white/55">{card.title ? card.name : ' '}</p>
                <div className="mt-1 flex h-[18px] gap-1 overflow-hidden">
                    {chips.map((c) => <span key={c} className="max-w-full shrink-0 truncate rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/70">{c}</span>)}
                </div>
            </div>
        </div>
    );
}

function LiveCardView({ card: c, selected, busy, onToggle, onOpen }: {
    card: HomeCard;
    selected: boolean;
    busy: boolean;
    onToggle: (key: string) => void;
    onOpen: (card: HomeCard) => void;
}) {
    const { t } = useTranslation('common');
    return (
        <>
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
                selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
                <Checkbox checked={selected} disabled={busy} onCheckedChange={() => onToggle(c.key)}
                    aria-label={t('empty_state.favorites_select', { name: c.name })} />
            </div>
        </>
    );
}

/**
 * 精選：高度跟著剩下的空間走（縮圖以高度算寬度），視窗矮時縮小、太矮（不到 min-h）就整塊不顯示，
 * 讓下面的卡片列一定放得下。
 */
function FeaturedCarousel({ cards, busy, onOpen }: { cards: readonly HomeCard[]; busy: boolean; onOpen: (card: HomeCard) => void }) {
    const { t } = useTranslation('common');
    const [index, setIndex] = useState(0);
    // 精選數量變少（下播）時不要指到空位
    const i = Math.min(index, cards.length - 1);
    const card = cards[i];
    const step = (d: number) => setIndex((i + d + cards.length) % cards.length);
    return (
        <section aria-roledescription="carousel" aria-labelledby="home-featured-title"
            className="flex max-h-[26rem] min-h-0 flex-1 flex-col [@media(max-height:560px)]:hidden">
            <h2 id="home-featured-title" className="sr-only">{t('empty_state.home_featured')}</h2>
            <div className="flex min-h-0 flex-1 items-center gap-3">
                <Button variant="ghost" size="icon" className="shrink-0 text-white/70 disabled:invisible" disabled={cards.length < 2}
                    onClick={() => step(-1)} aria-label={t('empty_state.home_prev')}>
                    <ChevronLeft />
                </Button>
                <div className="group flex h-full min-h-0 min-w-0 flex-1 gap-4 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] p-3"
                    aria-roledescription="slide" aria-label={t('empty_state.home_slide', { index: i + 1, count: cards.length })}>
                    <button type="button" disabled={busy} onClick={() => onOpen(card)}
                        className="relative block aspect-video h-full max-w-[65%] shrink-0 cursor-pointer text-left"
                        title={t('empty_state.favorites_add_one', { name: card.name })}>
                        <Thumb card={card} className="aspect-auto size-full rounded-lg" />
                        <span className="pointer-events-none absolute left-2 top-2"><LiveBadge /></span>
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 overflow-hidden">
                        <div className="flex min-w-0 items-center gap-2">
                            {card.avatar && <img src={card.avatar} alt="" className="size-10 shrink-0 rounded-full object-cover" />}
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
                <Button variant="ghost" size="icon" className="shrink-0 text-white/70 disabled:invisible" disabled={cards.length < 2}
                    onClick={() => step(1)} aria-label={t('empty_state.home_next')}>
                    <ChevronRight />
                </Button>
            </div>
            {cards.length > 1 && (
                <div className="mt-2 flex shrink-0 justify-center gap-1.5">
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
                <p className="truncate text-xs text-white/55">
                    {card.isFavorite && <span className="mr-1 rounded bg-pink-500/20 px-1 text-[10px] text-pink-200">{t('empty_state.home_favorite_badge')}</span>}
                    {card.title || ' '}
                </p>
            </div>
        </>
    );
    const slug = card.channel?.slug;
    return slug ? <RouteLink to={schedulePersonPage(slug)} className="block rounded-lg">{body}</RouteLink> : <div>{body}</div>;
}

function WatchHomeSkeleton() {
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-5" aria-hidden>
            <div className="min-h-0 max-h-[26rem] flex-1 animate-pulse rounded-xl bg-white/5" />
            <div className="grid shrink-0 grid-cols-4 gap-4">
                {Array.from({ length: 4 }, (_, n) => <div key={n} className="aspect-video animate-pulse rounded-lg bg-white/5" />)}
            </div>
        </div>
    );
}
