import { useState, useMemo, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Filter, ChevronDown, ArrowLeft } from 'lucide-react';
import { useFavorites } from '../../hooks/useFavorites';
import { loadFavoritesToCanvas } from '../../features/favorites/loadFavoritesToCanvas';
import { visibleFavorites } from '../../features/favorites/visibleFavorites';
import { cn } from '../ui/utils';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { Checkbox } from '../ui/checkbox';
import { AppConfirmDialog, chipClass } from '../ui/app-dialog';
import { FavoriteStream, Tag } from '../../features/favorites/types';
import { tagsService } from '../../features/favorites/TagsService';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '../ui/popover';
import { useLiveStatusCheck } from '../../features/favorites/useLiveStatusCheck';
import { showLiveRefreshToast } from '../../features/favorites/liveRefreshToast';

/** 一次載入超過這個數量要先確認 */
const LARGE_LOAD = 9;

// 標題列下方的分類、標籤鈕；有套用篩選時以主色框標示
const filterBtnClass = (active: boolean) => cn(
    'h-8 min-w-0 gap-1.5 px-3 text-[13px]',
    active && 'border-primary bg-purple-500/15 dark:border-primary dark:bg-purple-500/15',
);

const segClass = (active: boolean) => cn(
    'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
);

const footerClass = 'flex shrink-0 items-center justify-end gap-2 border-t border-border px-3 py-2';
const emptyHintClass = 'px-2 py-3 text-center text-xs text-muted-foreground';

// 面板內選擇器殼（分類、標籤）：返回＋標題、可捲動內容、底列
const FavChooser = ({
    title,
    backRef,
    onBack,
    footer,
    children,
}: {
    title: string;
    backRef: React.Ref<HTMLButtonElement>;
    onBack: () => void;
    footer: React.ReactNode;
    children: React.ReactNode;
}) => {
    const { t } = useTranslation('common');
    return (
        <>
            <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border px-2">
                <Button
                    ref={backRef}
                    variant="ghost"
                    size="icon"
                    onClick={onBack}
                    title={t('common.back')}
                    aria-label={t('common.back')}
                    className="size-8 shrink-0 text-muted-foreground"
                >
                    <ArrowLeft className="size-4" />
                </Button>
                <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
            </div>
            <ScrollArea className="[&>[data-radix-scroll-area-viewport]]:max-h-60 [&>[data-radix-scroll-area-viewport]>div]:!block">
                <div className="p-2">{children}</div>
            </ScrollArea>
            <div className={footerClass}>{footer}</div>
        </>
    );
};

export const IslandFavoritesMenu = ({
    children,
    onOpenChange,
}: {
    children: React.ReactNode;
    onOpenChange?: (open: boolean) => void;
}) => {
    const { t, i18n } = useTranslation(['common', 'favorites']);
    const { favorites, categories, refresh } = useFavorites();

    const { checkNow, isRefreshing } = useLiveStatusCheck();

    const [isOpen, setIsOpen] = useState(false);
    const [selectedStreams, setSelectedStreams] = useState<string[]>([]);
    const [filterCategory, setFilterCategory] = useState<string | null>(null);
    const [showOnlineOnly, setShowOnlineOnly] = useState(true);

    // 面板內選擇器視圖:'cat' | 'tag' | null(取代列表,不另開 dropdown)
    const [menu, setMenu] = useState<'cat' | 'tag' | null>(null);

    const [tags, setTags] = useState<Tag[]>([]);
    const [selectedTags, setSelectedTags] = useState<string[]>([]);

    // 子面板整個換掉原內容，原本聚焦的按鈕會卸載：進去時焦點給返回鈕，回來時還給開它的那顆
    const catButtonRef = useRef<HTMLButtonElement>(null);
    const tagButtonRef = useRef<HTMLButtonElement>(null);
    const backButtonRef = useRef<HTMLButtonElement>(null);
    const openedMenu = useRef<'cat' | 'tag' | null>(null);
    useEffect(() => {
        if (menu) {
            openedMenu.current = menu;
            backButtonRef.current?.focus();
        } else if (openedMenu.current) {
            (openedMenu.current === 'cat' ? catButtonRef : tagButtonRef).current?.focus();
            openedMenu.current = null;
        }
    }, [menu]);

    // 一次載入太多時的確認框。清單另外留著，關閉動畫期間標題的數字不會變 0
    const [largeLoad, setLargeLoad] = useState<FavoriteStream[]>([]);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const loadCategoryRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const loadTags = () => setTags(tagsService.getAllTags());
        loadTags();
        window.addEventListener('tagsUpdated', loadTags);
        return () => window.removeEventListener('tagsUpdated', loadTags);
    }, []);

    const filteredFavorites = useMemo(
        () => visibleFavorites(favorites, { liveOnly: showOnlineOnly, categoryId: filterCategory, tagIds: selectedTags }),
        [favorites, showOnlineOnly, filterCategory, selectedTags],
    );
    const liveCount = useMemo(() => favorites.filter(f => f.isLive === true).length, [favorites]);
    const categoryName = (id: string | null | undefined) => (id ? categories.find(c => c.id === id)?.name : undefined);

    const handleRefresh = async () => {
        // 使用者手動按下 → YouTube 略過每頻道節流（與收藏管理頁的「檢查直播狀態」一致，3 分鐘內只能用一次）；Twitch 每次都查
        const res = await checkNow({ force: true });
        showLiveRefreshToast(res);
        refresh();
    };

    const handleSelect = (id: string) => {
        setSelectedStreams(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    const handleBulkLoad = async () => {
        if (selectedStreams.length === 0) return;

        const addedCount = await loadFavoritesToCanvas(favorites.filter(f => selectedStreams.includes(f.id)));

        toast.success(t('favorites:added_count', { count: addedCount }));
        setSelectedStreams([]);
        setIsOpen(false);
        onOpenChange?.(false);
    };

    const loadMany = async (list: FavoriteStream[]) => {
        const addedCount = await loadFavoritesToCanvas(list);
        toast.success(t('favorites:added_count', { count: addedCount }));
        setIsOpen(false);
        onOpenChange?.(false);
    };

    const handleLoadCategory = async (catId: string) => {
        const catStreams = favorites.filter(f => f.categoryId === catId);
        if (catStreams.length === 0) {
            toast.error(t('favorites:no_streams_in_category') || '分類中沒有頻道');
            return;
        }

        if (catStreams.length > LARGE_LOAD) {
            setLargeLoad(catStreams);
            setConfirmOpen(true);
            return;
        }

        await loadMany(catStreams);
    };

    const closeConfirm = () => {
        setConfirmOpen(false);
        // 受控的 AlertDialog 沒有 Trigger，焦點要自己還給按鈕（等確認框解除焦點鎖）
        window.setTimeout(() => loadCategoryRef.current?.focus(), 0);
    };

    const handleOpenChange = (open: boolean) => {
        setIsOpen(open);
        onOpenChange?.(open);
        if (!open) {
            openedMenu.current = null;
            setMenu(null);
            setConfirmOpen(false);
        }
    };

    // 直播中、沒有其他篩選、卻一個都沒有：專屬空狀態（可一鍵切到全部）
    const noneLive = showOnlineOnly && !filterCategory && selectedTags.length === 0 && liveCount === 0 && favorites.length > 0;

    return (
        <Popover open={isOpen} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                {children}
            </PopoverTrigger>
            <PopoverContent
                className="dark flex w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border-border bg-card p-0 text-foreground shadow-2xl"
                side="top"
                align="center"
                sideOffset={16}
            >
                {menu === 'cat' ? (
                    <FavChooser
                        title={t('favorites:select_category', '選擇分類')}
                        backRef={backButtonRef}
                        onBack={() => setMenu(null)}
                        footer={
                            <Button variant="ghost" size="sm" className="text-[13px] text-muted-foreground" onClick={() => { setFilterCategory(null); setMenu(null); }}>
                                {t('favorites:all_categories', '全部分類')}
                            </Button>
                        }
                    >
                        {categories.length === 0 ? (
                            <div className={emptyHintClass}>{t('favorites:no_categories', '沒有分類')}</div>
                        ) : (
                            categories.map(cat => {
                                const active = filterCategory === cat.id;
                                const n = favorites.filter(f => f.categoryId === cat.id).length;
                                return (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        aria-pressed={active}
                                        // 再次點選已選分類 → 取消選擇(回到全部);與標籤多選的 toggle 一致
                                        onClick={() => { setFilterCategory(active ? null : cat.id); setMenu(null); }}
                                        className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] outline-none hover:bg-muted focus-visible:bg-muted"
                                    >
                                        <span aria-hidden className={cn('size-4 shrink-0 rounded-full border', active ? 'border-[5px] border-primary bg-white' : 'border-white/30')} />
                                        <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{n}</span>
                                    </button>
                                );
                            })
                        )}
                    </FavChooser>
                ) : menu === 'tag' ? (
                    <FavChooser
                        title={t('favorites:select_tags_multi', '選擇標籤（可多選）')}
                        backRef={backButtonRef}
                        onBack={() => setMenu(null)}
                        footer={
                            <>
                                <Button variant="ghost" size="sm" className="text-[13px] text-muted-foreground" onClick={() => setSelectedTags([])}>
                                    {t('common.clear', '清除')}
                                </Button>
                                <Button size="sm" className="text-[13px]" onClick={() => setMenu(null)}>
                                    {t('common.done', '完成')}
                                </Button>
                            </>
                        }
                    >
                        {tags.length === 0 ? (
                            <div className={emptyHintClass}>{t('tags:noTagsFound', '沒有標籤')}</div>
                        ) : (
                            <div className="flex flex-wrap gap-2 p-1">
                                {tags.map(tag => {
                                    const active = selectedTags.includes(tag.id);
                                    return (
                                        <button
                                            key={tag.id}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setSelectedTags(prev =>
                                                prev.includes(tag.id) ? prev.filter(id => id !== tag.id) : [...prev, tag.id]
                                            )}
                                            className={chipClass(active)}
                                        >
                                            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: tag.color }} />
                                            <span className="truncate">{tag.name}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </FavChooser>
                ) : (
                    <>
                        <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-border pl-4 pr-2">
                            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                                {t('favorites:island.title')}{' '}
                                <span className="ml-1 font-mono text-xs font-normal tabular-nums text-muted-foreground">{favorites.length}</span>
                            </h2>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={handleRefresh}
                                disabled={isRefreshing}
                                title={t('common.refresh')}
                                aria-label={t('common.refresh')}
                                className="size-8 shrink-0 text-muted-foreground"
                            >
                                <RefreshCw className={cn('size-4', isRefreshing && 'animate-spin')} />
                            </Button>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 p-3 pb-1">
                            <div role="group" aria-label={t('favorites:island.scope')} className="flex shrink-0 gap-0.5 rounded-[10px] border border-border bg-background p-0.5">
                                <button type="button" aria-pressed={!showOnlineOnly} onClick={() => setShowOnlineOnly(false)} className={segClass(!showOnlineOnly)}>
                                    {t('favorites:island.scope_all')}
                                </button>
                                <button type="button" aria-pressed={showOnlineOnly} onClick={() => setShowOnlineOnly(true)} className={segClass(showOnlineOnly)}>
                                    {t('favorites:island.scope_live')}{' '}
                                    <span className={cn('font-mono tabular-nums', liveCount > 0 ? 'text-red-400' : 'text-muted-foreground')}>{liveCount}</span>
                                </button>
                            </div>
                            <div className="flex min-w-0 gap-2">
                                <Button ref={catButtonRef} variant="outline" size="sm" onClick={() => setMenu('cat')} className={filterBtnClass(!!filterCategory)}>
                                    <span className="max-w-24 truncate">{categoryName(filterCategory) ?? t('common.category', '分類')}</span>
                                    <ChevronDown className="size-4" />
                                </Button>
                                <Button ref={tagButtonRef} variant="outline" size="sm" onClick={() => setMenu('tag')} className={filterBtnClass(selectedTags.length > 0)}>
                                    {t('tags:tags', '標籤')}{selectedTags.length > 0 ? ` ${selectedTags.length}` : ''}
                                    <ChevronDown className="size-4" />
                                </Button>
                            </div>
                        </div>

                        {noneLive ? (
                            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
                                <p className="text-sm">{t('favorites:island.none_live', { count: favorites.length })}</p>
                                <p className="text-xs text-muted-foreground">{t('favorites:island.none_live_hint')}</p>
                                <Button variant="outline" size="sm" className="mt-1 text-[13px]" onClick={() => setShowOnlineOnly(false)}>
                                    {t('favorites:island.show_all')}
                                </Button>
                            </div>
                        ) : (
                            <ScrollArea className="h-72 [&>[data-radix-scroll-area-viewport]>div]:!block">
                                <div className="flex flex-col gap-0.5 p-2">
                                    {filteredFavorites.length === 0 ? (
                                        <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                                            <Filter className="size-[18px]" />
                                            {t('common.no_data', '沒有符合的資料')}
                                        </div>
                                    ) : (
                                        filteredFavorites.map(fav => {
                                            const selected = selectedStreams.includes(fav.id);
                                            const meta = fav.gameName || fav.liveTitle || categoryName(fav.categoryId) || fav.platform;
                                            return (
                                                <div
                                                    key={fav.id}
                                                    className={cn('grid min-h-12 cursor-pointer grid-cols-[16px_28px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg px-2 py-1.5', selected ? 'bg-muted' : 'hover:bg-muted/60')}
                                                    onClick={() => handleSelect(fav.id)}
                                                >
                                                    <Checkbox
                                                        checked={selected}
                                                        onCheckedChange={() => handleSelect(fav.id)}
                                                        onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                                        aria-label={fav.name}
                                                        className="border-white/30"
                                                    />
                                                    <span aria-hidden="true" className="relative flex size-7 items-center justify-center rounded-full bg-muted text-xs ring-1 ring-border">
                                                        {Array.from(fav.name)[0] ?? '?'}
                                                        {fav.isLive && (
                                                            <span className="absolute -bottom-px -right-px size-2.5 rounded-full bg-red-500 ring-2 ring-card" />
                                                        )}
                                                    </span>
                                                    <span className="flex min-w-0 flex-col">
                                                        <span className="truncate text-[13px] leading-5">{fav.name}</span>
                                                        <span className="truncate text-xs text-muted-foreground">{meta}</span>
                                                    </span>
                                                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                                                        {fav.isLive && fav.viewerCount != null ? fav.viewerCount.toLocaleString(i18n.language) : ''}
                                                    </span>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </ScrollArea>
                        )}

                        {selectedStreams.length > 0 && (
                            <div className={footerClass}>
                                <span className="min-w-0 flex-1 truncate pl-1 text-[13px]">{t('favorites:island.selected', { count: selectedStreams.length })}</span>
                                <Button variant="ghost" size="sm" className="text-[13px] text-muted-foreground" onClick={() => setSelectedStreams([])}>
                                    {t('common.clear', '清除')}
                                </Button>
                                <Button size="sm" className="text-[13px]" onClick={handleBulkLoad}>
                                    {t('favorites:island.add_to_canvas')}
                                </Button>
                            </div>
                        )}

                        {selectedStreams.length === 0 && filterCategory && (
                            <div className={footerClass}>
                                <Button ref={loadCategoryRef} variant="outline" size="sm" className="w-full text-[13px]" onClick={() => handleLoadCategory(filterCategory)}>
                                    {t('favorites:load_category_all', '載入此分類所有頻道')}
                                </Button>
                            </div>
                        )}
                    </>
                )}

                {/* 放在浮層的 React 子樹裡：點確認框、焦點移過去都不算「點到浮層外」，浮層（與動態島的釘住狀態）維持開啟 */}
                <AppConfirmDialog
                    open={confirmOpen}
                    title={t('favorites:confirm_load_large_title', { count: largeLoad.length })}
                    description={t('favorites:confirm_load_large_desc')}
                    confirmLabel={t('common.confirm')}
                    tone="primary"
                    onConfirm={() => { void loadMany(largeLoad); }}
                    onCancel={closeConfirm}
                    className="z-[60]"
                />
            </PopoverContent>
        </Popover>
    );
};
