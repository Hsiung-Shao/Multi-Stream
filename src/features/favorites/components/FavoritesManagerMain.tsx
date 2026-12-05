import { useState, useEffect, useMemo, useCallback } from 'react';
import { useUIStore } from '../../../store/useUIStore';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogDescription } from '../../../components/ui/dialog';
import { useTranslation } from 'react-i18next';
import { FavoritesSidebar, type FavoritesView } from './FavoritesSidebar';
import { FavoritesToolbar } from './FavoritesToolbar';
import { FavoriteListItem } from './FavoriteListItem';
import { AddFavoriteDialog, AddFavoriteFormValues } from './AddFavoriteDialog';
import { CategoryManagerView } from './CategoryManagerView';
import { TagManagerView } from './TagManagerView';
import { LayoutManagerSection } from './LayoutManagerSection';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { SettingsSections } from '../../settings/SettingsSections';
import { SettingsSidebar } from '../../settings/SettingsSidebar';
import type { ImportSource, SettingsSectionId } from '../../settings/settingsCategories';
import { favoritesService } from '../FavoritesService';
import { twitchService } from '../../twitch/TwitchService';
import { tagsService } from '../TagsService';
import { favoritesLoader } from '../FavoritesLoader';
import { logEvent } from '../../../utils/analytics';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../components/ui/utils';
import { useFavorites } from '../../../hooks/useFavorites';
import { useLastValue } from '../../../hooks/useLastValue';
import { useTwitchAuth } from '../../../hooks/useTwitchAuth';
import { Menu, Plus, RotateCw, Star, X } from 'lucide-react';
import { useLiveStatusCheck } from '../useLiveStatusCheck';
import { showLiveRefreshToast } from '../liveRefreshToast';

import type { FavoriteStream, Tag } from '../types';

interface FavoritesManagerMainProps {
    theme: 'light' | 'dark';
    onClose: () => void;
}

interface Nav {
    view: FavoritesView | 'settings';
    section: SettingsSectionId;
    source: ImportSource;
}

const HOME: Nav = { view: 'list', section: 'appearance', source: 'twitch' };

/** openModal('favorites', tab) 的 tab 名稱 → 開啟時的畫面 */
function navFromTab(tab: string): Nav {
    switch (tab) {
        case 'categories':
        case 'tags':
        case 'layouts':
            return { ...HOME, view: tab };
        case 'global_settings':
            return { ...HOME, view: 'settings', section: 'account' };
        case 'twitch_import':
            return { ...HOME, view: 'settings', section: 'data' };
        default:
            return HOME;
    }
}

export function FavoritesManagerMain({ onClose }: FavoritesManagerMainProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags', 'navbar']);

    // --- State ---
    const [nav, setNav] = useState<Nav>(() => navFromTab(useUIStore.getState().favoritesTab));
    // 手機：側欄與主區一次顯示一個
    const [sideOpen, setSideOpen] = useState(false);
    const [activeFilter, setActiveFilter] = useState('all'); // all, live, categoryId, or tag:tagId
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    // Using hook for reactivity
    const { favorites, categories, refresh: refreshFavorites } = useFavorites();
    const [tags, setTags] = useState<Tag[]>([]);

    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [editingFavorite, setEditingFavorite] = useState<FavoriteStream | null>(null);
    /** 等待確認刪除的收藏；fromEdit＝從編輯對話框按的，確認後一併關閉它 */
    const [pendingDelete, setPendingDelete] = useState<{ ids: string[]; batch: boolean; fromEdit: boolean } | null>(null);

    const shownDelete = useLastValue(pendingDelete);

    // --- Data Loading ---
    const loadData = useCallback(() => {
        refreshFavorites();
        setTags(tagsService.getAllTags());
    }, [refreshFavorites]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // --- 匯入專用的 Twitch 連接跳轉回來：打開匯入畫面 ---
    const { shouldOpenSettings, clearPendingFlag } = useTwitchAuth();
    useEffect(() => {
        if (shouldOpenSettings) {
            setNav(navFromTab('twitch_import'));
            clearPendingFlag();
        }
    }, [shouldOpenSettings, clearPendingFlag]);

    const showView = (view: FavoritesView) => {
        setNav(n => ({ ...n, view }));
        setSideOpen(false);
    };

    // --- Filtering Logic ---
    const filteredFavorites = useMemo(() => {
        let result = favorites;

        // Filter by Tab/Category/Tag
        if (activeFilter === 'live') {
            result = result.filter(f => f.isLive);
        } else if (activeFilter.startsWith('tag:')) {
            const tagId = activeFilter.split(':')[1];
            result = result.filter(f => f.tagIds?.includes(tagId));
        } else if (activeFilter !== 'all') {
            result = result.filter(f => f.categoryId === activeFilter);
        }

        // Filter by Search
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            result = result.filter(f =>
                f.name.toLowerCase().includes(q) ||
                f.url.toLowerCase().includes(q)
            );
        }

        return result;
    }, [favorites, activeFilter, searchQuery]);

    const liveCount = useMemo(() => filteredFavorites.filter(f => f.isLive).length, [filteredFavorites]);

    // 批次操作只作用在看得到的勾選：切清單或搜尋後藏起來的勾選留著，但不會被一起刪掉或改掉
    const visibleSelected = useMemo(
        () => filteredFavorites.filter(f => selectedIds.has(f.id)).map(f => f.id),
        [filteredFavorites, selectedIds],
    );

    const filterTitle = activeFilter === 'all' ? t('allFavorites')
        : activeFilter === 'live' ? t('sidebarLiveNow')
            : activeFilter.startsWith('tag:') ? tags.find(x => `tag:${x.id}` === activeFilter)?.name ?? t('allFavorites')
                : categories.find(c => c.id === activeFilter)?.name ?? t('allFavorites');

    // --- Handlers ---
    const handleSelect = (id: string, checked: boolean) => {
        const next = new Set(selectedIds);
        if (checked) next.add(id);
        else next.delete(id);
        setSelectedIds(next);
    };

    const confirmDeleteFavorites = () => {
        if (!pendingDelete) return;
        const { ids, batch, fromEdit } = pendingDelete;
        ids.forEach(id => favoritesService.removeFavorite(id));
        setSelectedIds(prev => new Set([...prev].filter(id => !ids.includes(id))));
        // 與「取消」一樣只關閉、不清 editingFavorite，避免退場動畫中閃成新增表單
        if (fromEdit) setIsAddDialogOpen(false);
        setPendingDelete(null);
        loadData();
        if (batch) logEvent('Favorites', 'batch_delete', 'selection', ids.length);
        else logEvent('Favorites', 'remove_favorite', 'single');
    };

    // 載入成功後切到 canvas 觀看頁並關閉收藏管理 modal,否則使用者被全螢幕 modal 擋住、看不到剛載入的串流
    const goToCanvasAndClose = () => {
        useUIStore.getState().setPage('canvas');
        onClose();
    };

    const handleLoad = async (id: string) => {
        const fav = favorites.find(f => f.id === id);
        if (fav) {
            const result = await favoritesLoader.load(fav);
            if (result.success) goToCanvasAndClose();
        }
    };

    const handleBatchLoad = async () => {
        const selected = filteredFavorites.filter(f => selectedIds.has(f.id));
        const result = await favoritesLoader.loadMultiple(selected);
        if (result.successCount > 0) goToCanvasAndClose();
    };

    const handleAddOrEditSubmit = (data: AddFavoriteFormValues) => {
        if (editingFavorite) {
            favoritesService.updateFavorite(editingFavorite.id, {
                name: data.name,
                categoryId: data.categoryId === 'uncategorized' ? null : data.categoryId,
                tagIds: data.tagIds
            });
        } else {
            // 留空自訂名稱時:Twitch 先解析官方顯示名(YouTube 由 addFavorite 內零 quota 解析)。
            // 包成 async wrapper 以維持「即時關閉對話框」的樂觀 UX,不阻塞 setIsAddDialogOpen。
            const doAdd = async () => {
                let name = data.name?.trim() || undefined;
                if (!name) {
                    const m = data.url.match(/twitch\.tv\/([^/?]+)/i);
                    if (m) {
                        try {
                            const login = m[1].toLowerCase();
                            const names = await twitchService.getDisplayNames([login]);
                            if (names[login]) name = names[login];
                        } catch { /* 取不到就讓 addFavorite 退回 handle */ }
                    }
                }
                return favoritesService.addFavorite(
                    data.url,
                    name,
                    data.categoryId === 'uncategorized' ? null : data.categoryId,
                    undefined,
                    undefined,
                    data.tagIds,
                    // tag well 已預選平台 tag 且尊重使用者移除,關閉 service 端的自動補
                    { autoTagPlatform: false }
                );
            };
            const addPromise = doAdd();
            // 「新增後立即載入畫面」:新增成功後把該頻道載入到 canvas(沿用既有 favoritesLoader)
            if (data.autoLoad) {
                addPromise
                    .then(async result => {
                        if (result?.success && result.item) {
                            const loaded = await favoritesLoader.load(result.item);
                            // 與「載入」按鈕一致:載入成功才切 canvas + 關 modal
                            if (loaded.success) goToCanvasAndClose();
                        }
                    })
                    .catch(() => { /* 載入失敗忽略,收藏本身已新增 */ });
            }
        }
        setIsAddDialogOpen(false);
        setEditingFavorite(null);
        loadData();
    };

    const { checkNow, isRefreshing } = useLiveStatusCheck();

    const handleCheckLiveStatus = async () => {
        // 使用者手動按下 → YouTube 略過每頻道節流（3 分鐘內只能用一次、每輪最多查 20 個頻道）；Twitch 每次都查
        const res = await checkNow({ force: true });
        showLiveRefreshToast(res);
        // Hook internal logic updates data, loadData() ensures UI sync via re-reading
        loadData();
    };

    /** 正在篩選的清單或標籤被刪掉：回到全部收藏 */
    const resetFilterIf = (filter: string) => setActiveFilter(f => (f === filter ? 'all' : f));

    const sideClass = sideOpen ? 'flex' : 'hidden md:flex';

    return (
        <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                showCloseButton={false}
                className="flex h-[80vh] max-h-[800px] w-full flex-col gap-0 overflow-hidden rounded-[14px] border-border bg-card p-0 shadow-2xl sm:max-w-5xl"
                // 就地編輯的輸入框按 Esc 是取消編輯，不是關掉整個視窗
                onEscapeKeyDown={(e) => { if (e.target instanceof HTMLElement && 'escLocal' in e.target.dataset) e.preventDefault(); }}
            >
                <DialogTitle className="sr-only">{t('favoritesManager')}</DialogTitle>
                <DialogDescription className="sr-only">{t('favoritesManagerDesc')}</DialogDescription>
                <div className="flex min-h-0 flex-1">
                    {nav.view === 'settings' ? (
                        <SettingsSidebar
                            className={sideClass}
                            section={nav.section}
                            onSection={(section) => { setNav(n => ({ ...n, section })); setSideOpen(false); }}
                            onBack={() => setNav(n => ({ ...n, view: 'list' }))}
                        />
                    ) : (
                        <FavoritesSidebar
                            className={sideClass}
                            categories={categories}
                            tags={tags}
                            favoritesCount={favorites.length}
                            activeFilter={activeFilter}
                            view={nav.view}
                            onFilterChange={setActiveFilter}
                            onView={showView}
                            onOpenSettings={() => setNav(n => ({ ...n, view: 'settings', section: 'appearance' }))}
                        />
                    )}

                    <div className={cn('min-w-0 flex-1 flex-col overflow-hidden', sideOpen ? 'hidden md:flex' : 'flex')}>
                        <button
                            type="button"
                            onClick={() => setSideOpen(true)}
                            className="mx-4 mt-4 flex h-8 shrink-0 items-center gap-2 self-start rounded-lg border border-border px-3 text-[13px] text-foreground md:hidden"
                        >
                            <Menu className="size-4" />
                            {t(nav.view === 'settings' ? 'settings' : 'favoritesManager')}
                        </button>

                        {nav.view === 'list' && (
                            <div className="flex min-h-0 flex-1 flex-col">
                                <ViewHeader title={filterTitle} meta={t('listMeta', { count: filteredFavorites.length, live: liveCount })}>
                                    {activeFilter === 'live' && (
                                        <Button variant="outline" size="sm" className="text-[13px]" onClick={handleCheckLiveStatus} disabled={isRefreshing}>
                                            <RotateCw className={cn('size-4', isRefreshing && 'animate-spin')} />
                                            {isRefreshing ? t('navbar:resolvingLive') : t('refreshLiveStatus')}
                                        </Button>
                                    )}
                                    <Button size="sm" className="text-[13px]" onClick={() => { setEditingFavorite(null); setIsAddDialogOpen(true); }}>
                                        <Plus className="size-4" />
                                        {t('addFavorite')}
                                    </Button>
                                </ViewHeader>

                                <FavoritesToolbar
                                    searchQuery={searchQuery}
                                    onSearchChange={setSearchQuery}
                                    selectedIds={visibleSelected}
                                    allSelected={filteredFavorites.length > 0 && visibleSelected.length === filteredFavorites.length}
                                    onSelectAll={() => setSelectedIds(new Set(filteredFavorites.map(f => f.id)))}
                                    onDeselectAll={() => setSelectedIds(new Set())}
                                    onBatchDelete={() => setPendingDelete({ ids: visibleSelected, batch: true, fromEdit: false })}
                                    onBatchLoad={handleBatchLoad}
                                    categories={categories}
                                    tags={tags}
                                    favorites={favorites}
                                    onRefresh={loadData}
                                >
                                    {filteredFavorites.length > 0 ? (
                                        filteredFavorites.map(fav => (
                                            <FavoriteListItem
                                                key={fav.id}
                                                favorite={fav}
                                                categories={categories}
                                                tags={tags}
                                                isSelected={selectedIds.has(fav.id)}
                                                onSelect={handleSelect}
                                                onStartEdit={(f) => {
                                                    setEditingFavorite(f);
                                                    setIsAddDialogOpen(true);
                                                }}
                                                onDelete={(id) => setPendingDelete({ ids: [id], batch: false, fromEdit: false })}
                                                onLoad={handleLoad}
                                            />
                                        ))
                                    ) : (
                                        <div className="flex min-h-60 flex-col items-center justify-center gap-3 px-4 text-center text-muted-foreground">
                                            <Star className="size-8" />
                                            <p className="text-sm">{t('noFavorites')}</p>
                                        </div>
                                    )}
                                </FavoritesToolbar>
                            </div>
                        )}

                        {nav.view === 'categories' && (
                            <CategoryManagerView categories={categories} favorites={favorites} onChanged={loadData} onDeleted={resetFilterIf} />
                        )}

                        {nav.view === 'tags' && (
                            <TagManagerView tags={tags} favorites={favorites} onChanged={loadData} onDeleted={(id) => resetFilterIf(`tag:${id}`)} />
                        )}

                        {nav.view === 'layouts' && <LayoutManagerSection />}

                        {nav.view === 'settings' && (
                            <SettingsSections
                                variant="modal"
                                section={nav.section}
                                importSource={nav.source}
                                onImportSource={(source) => setNav(n => ({ ...n, source }))}
                                onImported={() => { loadData(); setNav(n => ({ ...n, view: 'list' })); }}
                            />
                        )}
                    </div>
                </div>

                {/* 視窗關閉鈕：32px，中心與各畫面標題列對齊（ViewHeader 與設定各頁都在右側留位置） */}
                <DialogClose asChild>
                    <Button variant="ghost" size="icon" className="absolute right-4 top-4 size-8 text-muted-foreground" aria-label={t('common:common.close')} title={t('common:common.close')}>
                        <X className="size-4" />
                    </Button>
                </DialogClose>

                <AddFavoriteDialog
                    open={isAddDialogOpen}
                    onOpenChange={setIsAddDialogOpen}
                    onSubmit={handleAddOrEditSubmit}
                    categories={categories}
                    allTags={tags}
                    initialData={editingFavorite}
                    onDelete={editingFavorite ? () => setPendingDelete({ ids: [editingFavorite.id], batch: false, fromEdit: true }) : undefined}
                    showAutoLoad
                />

                <ConfirmDeleteDialog
                    open={pendingDelete !== null}
                    title={shownDelete?.batch ? t('confirmDeleteCount', { count: shownDelete.ids.length }) : t('confirmDelete')}
                    onCancel={() => setPendingDelete(null)}
                    onConfirm={confirmDeleteFavorites}
                />
            </DialogContent>
        </Dialog>
    );
}
