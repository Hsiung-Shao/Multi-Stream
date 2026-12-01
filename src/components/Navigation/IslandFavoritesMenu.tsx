
import { useState, useMemo, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Filter, ChevronDown, Check, X } from 'lucide-react';
import { useFavorites } from '../../hooks/useFavorites';
import { loadFavoritesToCanvas } from '../../features/favorites/loadFavoritesToCanvas';
import { visibleFavorites } from '../../features/favorites/visibleFavorites';
import { cn } from '../ui/utils';
import { ScrollArea } from '../ui/scroll-area';
import { Checkbox } from '../ui/checkbox';
import { Tag } from '../../features/favorites/types';
import { tagsService } from '../../features/favorites/TagsService';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '../ui/popover';
import { useLiveStatusCheck } from '../../features/favorites/useLiveStatusCheck';
import { showLiveRefreshToast } from '../../features/favorites/liveRefreshToast';
import { ISLAND_PANEL_STYLE } from './islandTokens';

// 灰階面板＋單一強調色（紫）＋直播紅點；數字用等寬字
const ACCENT = '#7c3aed';
const LIVE_RED = '#e5484d';
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const HAIRLINE = '1px solid rgba(237,237,237,0.06)';

// 標題列下方的小鈕（分類、標籤）
const chipStyle = (active: boolean): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    height: 28,
    padding: '0 10px',
    borderRadius: 6,
    border: `1px solid ${active ? 'rgba(237,237,237,0.24)' : 'rgba(237,237,237,0.08)'}`,
    background: '#232325',
    color: active ? '#ededed' : '#a1a1a6',
    fontSize: 13,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
});

const chooserRowStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: 36,
    padding: '0 10px',
    borderRadius: 8,
    border: 0,
    cursor: 'pointer',
    textAlign: 'left',
    background: active ? '#232325' : 'transparent',
    color: active ? '#ededed' : '#a1a1a6',
    fontSize: 13,
});

const quietBtnStyle: React.CSSProperties = {
    height: 32,
    padding: '0 12px',
    borderRadius: 8,
    border: '1px solid rgba(237,237,237,0.08)',
    background: '#232325',
    color: '#ededed',
    fontSize: 13,
    cursor: 'pointer',
};
const textBtnStyle: React.CSSProperties = { ...quietBtnStyle, background: 'transparent', border: 0, color: '#a1a1a6' };
const primaryBtnStyle: React.CSSProperties = { ...quietBtnStyle, border: 0, background: ACCENT, color: '#fff', fontWeight: 500 };

const segBtnStyle = (active: boolean): React.CSSProperties => ({
    height: 28,
    padding: '0 12px',
    border: 0,
    borderRadius: 6,
    background: active ? '#2c2c2f' : 'transparent',
    color: active ? '#ededed' : '#a1a1a6',
    fontSize: 13,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
});

// 面板內選擇器殼（分類、標籤）：標題＋返回、可捲動內容、底列
const FavChooser = ({
    title,
    onClose,
    footer,
    children,
}: {
    title: string;
    onClose: () => void;
    footer?: React.ReactNode;
    children: React.ReactNode;
}) => {
    const { t } = useTranslation('common');
    return (
        <div style={{ borderTop: HAIRLINE }}>
            <div className="flex items-center justify-between" style={{ padding: '10px 12px 6px 16px' }}>
                <span style={{ fontSize: 13, color: '#a1a1a6' }}>{title}</span>
                <button
                    type="button"
                    onClick={onClose}
                    title={t('common.back')}
                    aria-label={t('common.back')}
                    className="inline-flex items-center justify-center"
                    style={{ width: 28, height: 28, borderRadius: 6, border: 0, background: 'transparent', color: '#85858b', cursor: 'pointer' }}
                >
                    <X size={16} strokeWidth={1.5} />
                </button>
            </div>
            <div className="flex flex-col" style={{ maxHeight: 240, overflowY: 'auto', padding: '0 8px 8px', gap: 2 }}>
                {children}
            </div>
            {footer && <div style={{ padding: '12px 16px', borderTop: HAIRLINE }}>{footer}</div>}
        </div>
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

    const handleLoadCategory = async (catId: string) => {
        const catStreams = favorites.filter(f => f.categoryId === catId);
        if (catStreams.length === 0) {
            toast.error(t('favorites:no_streams_in_category') || '分類中沒有頻道');
            return;
        }

        if (catStreams.length > 9) {
            if (!confirm(t('favorites:confirm_load_large', { count: catStreams.length }))) {
                return;
            }
        }

        const addedCount = await loadFavoritesToCanvas(catStreams);
        toast.success(t('favorites:added_count', { count: addedCount }));
        setIsOpen(false);
        onOpenChange?.(false);
    };

    // 直播中、沒有其他篩選、卻一個都沒有：專屬空狀態（可一鍵切到全部）
    const noneLive = showOnlineOnly && !filterCategory && selectedTags.length === 0 && liveCount === 0 && favorites.length > 0;

    return (
        <Popover open={isOpen} onOpenChange={(open: boolean) => { setIsOpen(open); onOpenChange?.(open); if (!open) setMenu(null); }}>
            <PopoverTrigger asChild>
                {children}
            </PopoverTrigger>
            <PopoverContent
                className="w-[400px] max-w-[calc(100vw-24px)] p-0 overflow-hidden"
                side="top"
                align="center"
                sideOffset={16}
                style={{ ...ISLAND_PANEL_STYLE, background: '#19191b', borderRadius: 16, border: '1px solid rgba(237,237,237,0.08)', boxShadow: '0 16px 40px rgba(0,0,0,0.5)', color: '#ededed' }}
            >
                <div className="flex items-center justify-between" style={{ height: 52, padding: '0 12px 0 16px' }}>
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 500 }}>
                        {t('favorites:island.title')}{' '}
                        <span style={{ fontFamily: MONO, fontSize: 12, color: '#85858b', fontWeight: 400 }}>{favorites.length}</span>
                    </h2>
                    <button
                        type="button"
                        onClick={handleRefresh}
                        disabled={isRefreshing}
                        className="inline-flex items-center hover:!text-[#ededed] disabled:opacity-50"
                        style={{ height: 28, padding: '0 8px', gap: 6, border: 0, borderRadius: 6, background: 'transparent', color: '#85858b', fontSize: 12, cursor: 'pointer' }}
                    >
                        <RefreshCw size={14} strokeWidth={1.5} className={cn(isRefreshing && 'animate-spin')} />
                        {t('common.refresh')}
                    </button>
                </div>

                <div className="flex items-center justify-between" style={{ gap: 8, padding: '0 16px 12px' }}>
                    <div role="group" aria-label={t('favorites:island.scope')} className="flex" style={{ padding: 2, borderRadius: 8, background: '#141415', border: HAIRLINE }}>
                        <button type="button" aria-pressed={!showOnlineOnly} onClick={() => setShowOnlineOnly(false)} style={segBtnStyle(!showOnlineOnly)}>
                            {t('favorites:island.scope_all')}
                        </button>
                        <button type="button" aria-pressed={showOnlineOnly} onClick={() => setShowOnlineOnly(true)} style={segBtnStyle(showOnlineOnly)}>
                            {t('favorites:island.scope_live')}{' '}
                            <span style={{ fontFamily: MONO, color: liveCount > 0 ? LIVE_RED : '#85858b' }}>{liveCount}</span>
                        </button>
                    </div>
                    <div className="flex" style={{ gap: 6, minWidth: 0 }}>
                        <button type="button" aria-expanded={menu === 'cat'} onClick={() => setMenu(menu === 'cat' ? null : 'cat')} style={chipStyle(!!filterCategory || menu === 'cat')}>
                            <span className="truncate" style={{ maxWidth: 96 }}>{categoryName(filterCategory) ?? t('common.category', '分類')}</span>
                            <ChevronDown size={14} strokeWidth={1.5} />
                        </button>
                        <button type="button" aria-expanded={menu === 'tag'} onClick={() => setMenu(menu === 'tag' ? null : 'tag')} style={chipStyle(selectedTags.length > 0 || menu === 'tag')}>
                            {t('tags:tags', '標籤')}{selectedTags.length > 0 ? ` ${selectedTags.length}` : ''}
                            <ChevronDown size={14} strokeWidth={1.5} />
                        </button>
                    </div>
                </div>

                {menu === 'cat' ? (
                    <FavChooser
                        title={t('favorites:select_category', '選擇分類')}
                        onClose={() => setMenu(null)}
                        footer={
                            <button type="button" onClick={() => { setFilterCategory(null); setMenu(null); }} style={quietBtnStyle}>
                                {t('favorites:all_categories', '全部分類')}
                            </button>
                        }
                    >
                        {categories.length === 0 ? (
                            <div style={{ padding: '12px 8px', fontSize: 12, color: '#85858b', textAlign: 'center' }}>
                                {t('favorites:no_categories', '沒有分類')}
                            </div>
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
                                        style={chooserRowStyle(active)}
                                    >
                                        <span className="truncate">{cat.name}</span>
                                        <span className="flex items-center" style={{ gap: 8 }}>
                                            <span style={{ fontFamily: MONO, fontSize: 12, color: '#85858b' }}>{n}</span>
                                            {active && <Check size={14} strokeWidth={1.5} style={{ color: ACCENT }} />}
                                        </span>
                                    </button>
                                );
                            })
                        )}
                    </FavChooser>
                ) : menu === 'tag' ? (
                    <FavChooser
                        title={t('favorites:select_tags_multi', '選擇標籤(可多選)')}
                        onClose={() => setMenu(null)}
                        footer={
                            <div className="flex justify-end" style={{ gap: 8 }}>
                                <button type="button" onClick={() => setSelectedTags([])} style={textBtnStyle}>
                                    {t('common.clear', '清除')}
                                </button>
                                <button type="button" onClick={() => setMenu(null)} style={primaryBtnStyle}>
                                    {t('common.done', '完成')}
                                </button>
                            </div>
                        }
                    >
                        {tags.length === 0 ? (
                            <div style={{ padding: '12px 8px', fontSize: 12, color: '#85858b', textAlign: 'center' }}>
                                {t('tags:noTagsFound', '沒有標籤')}
                            </div>
                        ) : (
                            <div className="flex flex-wrap" style={{ gap: 6, padding: '2px 2px 6px' }}>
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
                                            style={{ ...chipStyle(active), background: active ? '#2c2c2f' : '#232325' }}
                                        >
                                            <span className="rounded-full" style={{ width: 6, height: 6, background: tag.color }} />
                                            {tag.name}
                                            {active && <Check size={12} strokeWidth={1.5} />}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </FavChooser>
                ) : noneLive ? (
                    <div className="flex flex-col items-center text-center" style={{ borderTop: HAIRLINE, padding: '32px 24px', gap: 12 }}>
                        <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, border: '1.5px solid #5c5c61' }} />
                        <p style={{ margin: 0, fontSize: 14 }}>{t('favorites:island.none_live', { count: favorites.length })}</p>
                        <p style={{ margin: 0, fontSize: 12, color: '#85858b' }}>{t('favorites:island.none_live_hint')}</p>
                        <button type="button" onClick={() => setShowOnlineOnly(false)} style={{ ...quietBtnStyle, marginTop: 4 }}>
                            {t('favorites:island.show_all')}
                        </button>
                    </div>
                ) : (
                    <ScrollArea className="h-[288px]" style={{ borderTop: HAIRLINE }}>
                        <div className="flex flex-col" style={{ padding: '6px 8px', gap: 2 }}>
                            {filteredFavorites.length === 0 ? (
                                <div className="flex flex-col items-center justify-center" style={{ height: 160, gap: 8, fontSize: 12, color: '#85858b' }}>
                                    <Filter size={18} strokeWidth={1.5} />
                                    {t('common.no_data', '沒有符合的資料')}
                                </div>
                            ) : (
                                filteredFavorites.map(fav => {
                                    const selected = selectedStreams.includes(fav.id);
                                    const meta = fav.gameName || fav.liveTitle || categoryName(fav.categoryId) || fav.platform;
                                    return (
                                        <div
                                            key={fav.id}
                                            className={cn('grid items-center cursor-pointer rounded-[10px]', !selected && 'hover:bg-[#1f1f21]')}
                                            style={{ gridTemplateColumns: '20px 32px minmax(0,1fr) auto', columnGap: 10, height: 48, padding: '0 8px', background: selected ? '#232325' : undefined }}
                                            onClick={() => handleSelect(fav.id)}
                                        >
                                            <Checkbox
                                                checked={selected}
                                                onCheckedChange={() => handleSelect(fav.id)}
                                                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                                aria-label={fav.name}
                                                className="border-white/25 data-[state=checked]:bg-[#7c3aed] data-[state=checked]:border-[#7c3aed] data-[state=checked]:text-white"
                                            />
                                            <span
                                                aria-hidden="true"
                                                className="relative flex items-center justify-center"
                                                style={{ width: 32, height: 32, borderRadius: 16, background: '#2c2c2f', color: '#a1a1a6', fontSize: 13 }}
                                            >
                                                {Array.from(fav.name)[0] ?? '?'}
                                                {fav.isLive && (
                                                    <span className="absolute" style={{ right: -1, bottom: -1, width: 10, height: 10, borderRadius: 5, background: LIVE_RED, boxShadow: '0 0 0 2px #19191b' }} />
                                                )}
                                            </span>
                                            <span className="flex flex-col" style={{ minWidth: 0, gap: 2 }}>
                                                <span className="truncate" style={{ fontSize: 14 }}>{fav.name}</span>
                                                <span className="truncate" style={{ fontSize: 12, color: '#85858b' }}>{meta}</span>
                                            </span>
                                            <span style={{ fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontSize: 12, color: '#a1a1a6' }}>
                                                {fav.isLive && fav.viewerCount != null ? fav.viewerCount.toLocaleString(i18n.language) : ''}
                                            </span>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </ScrollArea>
                )}

                {menu === null && selectedStreams.length > 0 && (
                    <div className="flex items-center justify-between" style={{ gap: 12, padding: '12px 16px', borderTop: HAIRLINE }}>
                        <span style={{ fontSize: 13, color: '#a1a1a6' }}>{t('favorites:island.selected', { count: selectedStreams.length })}</span>
                        <div className="flex" style={{ gap: 8 }}>
                            <button type="button" onClick={() => setSelectedStreams([])} style={textBtnStyle}>
                                {t('common.clear', '清除')}
                            </button>
                            <button type="button" onClick={handleBulkLoad} style={primaryBtnStyle}>
                                {t('favorites:island.add_to_canvas')}
                            </button>
                        </div>
                    </div>
                )}

                {menu === null && selectedStreams.length === 0 && filterCategory && (
                    <div style={{ padding: '12px 16px', borderTop: HAIRLINE }}>
                        <button type="button" onClick={() => handleLoadCategory(filterCategory)} style={{ ...quietBtnStyle, width: '100%' }}>
                            {t('favorites:load_category_all', '載入此分類所有頻道')}
                        </button>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
};
