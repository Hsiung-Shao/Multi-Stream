import { useState, useEffect, useMemo, useCallback } from 'react';
import { useUIStore } from '../../../store/useUIStore';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../../components/ui/dialog';
import { useTranslation } from 'react-i18next';
import { FavoritesSidebar } from './FavoritesSidebar';
import { FavoritesToolbar } from './FavoritesToolbar';
import { FavoriteListItem } from './FavoriteListItem';
import { AddFavoriteDialog, AddFavoriteFormValues } from './AddFavoriteDialog';
import { BatchImportSection } from './BatchImportSection';
import { BackupSection } from './BackupSection';
import { TwitchIntegrationSection } from './TwitchIntegrationSection';
import { SettingsSections } from '../../settings/SettingsSections';
import { LayoutManagerSection } from './LayoutManagerSection';
import { VersionHistorySection } from './VersionHistorySection';
import { favoritesService } from '../FavoritesService';
import { twitchService } from '../../twitch/TwitchService';
import { tagsService } from '../TagsService';
import { favoritesLoader } from '../FavoritesLoader';
import { logEvent } from '../../../utils/analytics';
import { toast } from 'sonner';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { useFavorites } from '../../../hooks/useFavorites';

// Twitch Integration
import { useTwitchAuth } from '../../../hooks/useTwitchAuth';
import { useTwitchUser, FollowedChannel } from '../../../hooks/useTwitchUser';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Edit2, Trash2, Star, Plus, Folder, RotateCw } from 'lucide-react';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from '../../../components/ui/alert-dialog';
import { useLiveStatusCheck } from '../useLiveStatusCheck';
import { showLiveRefreshToast } from '../liveRefreshToast';

import type { FavoriteStream, Tag } from '../types';

interface FavoritesManagerMainProps {
    theme: 'light' | 'dark';
    onClose: () => void;
}

export function FavoritesManagerMain({ theme, onClose }: FavoritesManagerMainProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags', 'navbar']);

    // --- State ---
    const initialTab = useUIStore.getState().favoritesTab || 'favorites';
    const [activeTab, setActiveTab] = useState(initialTab); // favorites, twitch_import, global_settings, tags, categories, backup, batch, layouts
    const [activeFilter, setActiveFilter] = useState('all'); // all, live, categoryId, or tag:tagId
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    const [deleteCategoryConfirmOpen, setDeleteCategoryConfirmOpen] = useState(false);
    const [categoryToDelete, setCategoryToDelete] = useState<string | null>(null);



    // Using hook for reactivity
    const { favorites, categories, refresh: refreshFavorites } = useFavorites();
    const [tags, setTags] = useState<Tag[]>([]);

    const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
    const [editingFavorite, setEditingFavorite] = useState<FavoriteStream | null>(null);

    // --- Tag Editing State ---
    const [newTagName, setNewTagName] = useState('');
    const [newTagColor, setNewTagColor] = useState('#3b82f6');
    const [editingTagId, setEditingTagId] = useState<string | null>(null);
    const [deleteTagConfirmOpen, setDeleteTagConfirmOpen] = useState(false);
    const [tagToDelete, setTagToDelete] = useState<string | null>(null);

    // --- Category Editing State ---
    const [newCategoryName, setNewCategoryName] = useState('');

    // --- Twitch State ---
    const { token, isLoggedIn, login, logout, shouldOpenSettings, clearPendingFlag, clearToken } = useTwitchAuth();
    const {
        user: twitchUser,
        loading: twitchLoading,
        followedChannels,
        hasMore: twitchHasMore,
        fetchUser,
        fetchFollowedChannels,
        loadMore: loadMoreChannels,
        reset: resetTwitchUser
    } = useTwitchUser();

    // --- Data Loading ---
    const loadData = useCallback(() => {
        refreshFavorites();
        setTags(tagsService.getAllTags());
    }, [refreshFavorites]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // --- Twitch Effects ---
    useEffect(() => {
        if (shouldOpenSettings) {
            setActiveTab('twitch_import'); // Redirect to Twitch Import tab
            clearPendingFlag();
        }
    }, [shouldOpenSettings, clearPendingFlag]);

    useEffect(() => {
        if (token && !twitchUser) {
            fetchUser(token);
        }
    }, [token, twitchUser, fetchUser]);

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

    // --- Handlers ---
    const handleSelect = (id: string, checked: boolean) => {
        const next = new Set(selectedIds);
        if (checked) next.add(id);
        else next.delete(id);
        setSelectedIds(next);
    };

    const handleSelectAll = () => {
        setSelectedIds(new Set(filteredFavorites.map(f => f.id)));
    };

    const handleDeselectAll = () => {
        setSelectedIds(new Set());
    };

    /** 回傳使用者是否確認刪除,讓編輯對話框決定要不要關閉 */
    const handleDelete = (id: string): boolean => {
        if (!confirm(t('confirmDelete') || '確定要刪除嗎？')) return false;
        favoritesService.removeFavorite(id);
        // Service emits event -> useFavorites updates
        loadData(); // To refresh tags if needed, and confirm UI sync
        logEvent('Favorites', 'remove_favorite', 'single');
        return true;
    };

    const handleBatchDelete = () => {
        if (confirm(t('confirmDeleteCount', { count: selectedIds.size }))) {
            selectedIds.forEach(id => favoritesService.removeFavorite(id));
            setSelectedIds(new Set());
            loadData();
            logEvent('Favorites', 'batch_delete', 'selection', selectedIds.size);
        }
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
        const selected = favorites.filter(f => selectedIds.has(f.id));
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

    // --- Category Handlers ---
    const handleAddCategory = () => {
        if (!newCategoryName.trim()) return;
        favoritesService.addCategory(newCategoryName.trim());
        setNewCategoryName('');
        // Categories update automatically via hook
        loadData(); // For consistency
        toast.success(t('addCategorySuccess') || '分類已新增');
    };

    const handleDeleteCategory = (id: string) => {
        setCategoryToDelete(id);
        setDeleteCategoryConfirmOpen(true);
    };

    const confirmDeleteCategory = () => {
        if (categoryToDelete) {
            favoritesService.removeCategory(categoryToDelete);
            loadData();
            if (activeFilter === categoryToDelete) setActiveFilter('all');
            toast.info(t('categoryDeleted'));
        }
        setDeleteCategoryConfirmOpen(false);
        setCategoryToDelete(null);
    };



    const { checkNow, isRefreshing } = useLiveStatusCheck();

    const handleCheckLiveStatus = async () => {
        // 使用者手動按下 → YouTube 略過每頻道節流（3 分鐘內只能用一次、每輪最多查 20 個頻道）；Twitch 每次都查
        const res = await checkNow({ force: true });
        showLiveRefreshToast(res);
        // Hook internal logic updates data, loadData() ensures UI sync via re-reading
        loadData();
    };

    // --- Tag Handlers ---
    const handleAddTag = () => {
        if (!newTagName.trim()) return;

        if (editingTagId) {
            tagsService.updateTag(editingTagId, {
                name: newTagName.trim(),
                color: newTagColor
            });
            toast.success(t('tagUpdated'));
            setEditingTagId(null);
        } else {
            tagsService.addTag(newTagName.trim(), newTagColor);
            toast.success(t('tagAdded'));
        }

        setNewTagName('');
        setNewTagColor('#3b82f6');
        loadData();
    };

    const handleEditTag = (tag: Tag) => {
        setEditingTagId(tag.id);
        setNewTagName(tag.name);
        setNewTagColor(tag.color);
        toast.info(t('tags:editTagMode') || '正在編輯標籤');
    };

    const handleCancelEditTag = () => {
        setEditingTagId(null);
        setNewTagName('');
        setNewTagColor('#3b82f6');
    };

    const handleDeleteTag = (tagId: string) => {
        setTagToDelete(tagId);
        setDeleteTagConfirmOpen(true);
    };

    const confirmDeleteTag = () => {
        if (tagToDelete) {
            tagsService.removeTag(tagToDelete);
            loadData();
            if (activeFilter === `tag:${tagToDelete}`) setActiveFilter('all');
            toast.info(t('tagDeleted'));
        }
        setDeleteTagConfirmOpen(false);
        setTagToDelete(null);
    };

    // --- Twitch Handlers ---
    const handleImportTwitchChannels = async (channels: FollowedChannel[]) => {
        let imported = 0;
        for (const channel of channels) {
            const url = `https://www.twitch.tv/${channel.broadcasterLogin}`;
            const result = await favoritesService.addFavorite(url, channel.broadcasterName);
            if (result.success) imported++;
        }
        loadData();
        clearToken();
        setActiveTab('favorites');
        logEvent('Favorites', 'twitch_import', 'count', imported);
        toast.success(t('importSuccess', { count: imported }));
    };

    return (
        <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-5xl w-full h-[80vh] max-h-[800px] flex flex-col p-0 gap-0 overflow-hidden rounded-[14px] border-border bg-card shadow-2xl">
                <DialogTitle className="sr-only">{t('favoritesManager')}</DialogTitle>
                <DialogDescription className="sr-only">{t('favoritesManagerDesc')}</DialogDescription>
                <div className="flex flex-1 min-h-0">
                    {/* Sidebar */}
                    <FavoritesSidebar
                        categories={categories}
                        tags={tags}
                        favoritesCount={favorites.length}
                        activeFilter={activeFilter}
                        onFilterChange={setActiveFilter}
                        onNavigate={setActiveTab}
                        activeTab={activeTab}
                        onAddCategory={() => setActiveTab('categories')}
                    />

                    {/* Main Area */}
                    <div className="flex-1 flex flex-col p-8 overflow-hidden">
                        {activeTab === 'favorites' && (
                            <>
                                <FavoritesToolbar
                                    theme={theme}
                                    searchQuery={searchQuery}
                                    onSearchChange={setSearchQuery}
                                    selectedIds={Array.from(selectedIds)}
                                    // selectedCount prop is derived inside Toolbar now, removed
                                    onSelectAll={handleSelectAll}
                                    onDeselectAll={handleDeselectAll}
                                    onBatchDelete={handleBatchDelete}
                                    onBatchLoad={handleBatchLoad}
                                    onAddNew={() => {
                                        setEditingFavorite(null);
                                        setIsAddDialogOpen(true);
                                    }}
                                    categories={categories}
                                    tags={tags}
                                    favorites={favorites}
                                    onRefresh={loadData}
                                />

                                {activeFilter === 'live' && (
                                    <div className="mx-8 mt-4 flex justify-end">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={handleCheckLiveStatus}
                                            disabled={isRefreshing}
                                            className="gap-2"
                                        >
                                            <RotateCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                                            {isRefreshing ? t('navbar:resolvingLive') : t('refreshLiveStatus')}
                                        </Button>
                                    </div>
                                )}

                                <div className="flex-1 min-h-0 mt-4 rounded-xl border border-border bg-muted/30 overflow-hidden">
                                    {/* [&>div>div]:!block:Radix ScrollArea viewport 內預設 display:table 的子層會被長收藏名稱撐寬,
                                        導致卡片寬=內容寬、truncate 失效;改 block 讓卡片寬=viewport 寬,名稱才會正確省略 */}
                                    <ScrollArea className="h-full [&>div>div]:!block">
                                        <div className="p-2 space-y-2">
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
                                                        onDelete={handleDelete}
                                                        onLoad={handleLoad}
                                                    />
                                                ))
                                            ) : (
                                                <div className="h-64 flex flex-col items-center justify-center text-muted-foreground gap-4">
                                                    <div className="size-16 rounded-3xl bg-muted/50 border border-dashed border-border flex items-center justify-center">
                                                        <Star className="size-8 opacity-30" />
                                                    </div>
                                                    <p className="text-sm font-medium">{t('noFavorites')}</p>
                                                </div>
                                            )}
                                        </div>
                                    </ScrollArea>
                                </div>
                            </>
                        )}

                        {activeTab === 'batch' && (
                            <BatchImportSection
                                categories={categories}
                                onSuccess={() => {
                                    loadData();
                                    setActiveTab('favorites');
                                    toast.success(t('batchImportDone'));
                                }}
                            />
                        )}

                        {activeTab === 'twitch_import' && (
                            <div className="flex-1 flex flex-col gap-8 max-w-4xl mx-auto w-full py-4 overflow-hidden">
                                <ScrollArea className="h-full pr-4">
                                    <TwitchIntegrationSection
                                        isLoggedIn={isLoggedIn}
                                        login={login}
                                        logout={logout}
                                        resetTwitchUser={resetTwitchUser}
                                        twitchUser={twitchUser}
                                        channels={followedChannels}
                                        loading={twitchLoading}
                                        hasMore={twitchHasMore}
                                        onLoadMore={() => token && twitchUser && loadMoreChannels(token, twitchUser.id)}
                                        onImport={handleImportTwitchChannels}
                                        onFetchChannels={() => token && twitchUser && fetchFollowedChannels(token, twitchUser.id)}
                                    />
                                </ScrollArea>
                            </div>
                        )}

                        {activeTab === 'global_settings' && (
                            <SettingsSections variant="modal" />
                        )}

                        {activeTab === 'categories' && (
                            <div className="flex-1 flex flex-col gap-6 overflow-hidden">
                                <div className="p-6 rounded-2xl border border-border bg-muted/40">
                                    <h3 className="text-lg font-bold mb-4 font-normal text-foreground">{t('addCategory') || '新增分類'}</h3>
                                    <div className="flex gap-4 items-end">
                                        <div className="flex-1 space-y-2">
                                            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('categoryName') || '分類名稱'}</label>
                                            <Input
                                                value={newCategoryName}
                                                onChange={(e) => setNewCategoryName(e.target.value)}
                                                placeholder={t('favorites:placeholder.stream_example')}
                                                className="bg-background border-border"
                                                onKeyDown={(e) => e.key === 'Enter' && handleAddCategory()}
                                            />
                                        </div>
                                        <Button onClick={handleAddCategory} className="bg-purple-600 hover:bg-purple-700 text-white h-10 rounded-lg px-6">
                                            <Plus className="size-4 mr-2" />
                                            {t('create') || '新增'}
                                        </Button>
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 rounded-xl border border-border bg-muted/30 overflow-hidden">
                                    <ScrollArea className="h-full">
                                        <div className="p-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {categories.map(cat => (
                                                <div key={cat.id} className="p-4 rounded-xl border border-border bg-card hover:border-purple-500/45 flex items-center justify-between group transition-all duration-200">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="size-9 rounded-lg flex items-center justify-center bg-purple-500/10 text-purple-400">
                                                            <Folder className="size-4" />
                                                        </div>
                                                        <span className="font-medium text-sm text-foreground truncate">{cat.name}</span>
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="size-8 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                                                            onClick={(e: React.MouseEvent) => {
                                                                e.stopPropagation();
                                                                handleDeleteCategory(cat.id);
                                                            }}
                                                        >
                                                            <Trash2 className="size-4" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                            {categories.length === 0 && (
                                                <div className="p-8 text-center text-muted-foreground text-sm sm:col-span-2">
                                                    {t('noCategories')}
                                                </div>
                                            )}
                                        </div>
                                    </ScrollArea>
                                </div>
                            </div>
                        )}

                        {activeTab === 'layouts' && (
                            <LayoutManagerSection />
                        )}

                        {activeTab === 'tags' && (
                            <div className="flex-1 flex flex-col gap-6 overflow-hidden">
                                <div className="p-6 rounded-2xl border border-border bg-muted/40">
                                    <h3 className="text-lg font-bold mb-4 font-normal text-foreground">
                                        {editingTagId ? (t('tags:editTagMode') || '編輯標籤') : (t('tags:addTag') || '新增標籤')}
                                    </h3>
                                    <div className="flex gap-4 items-end">
                                        <div className="flex-1 space-y-2">
                                            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('tags:tagName')}</label>
                                            <Input
                                                value={newTagName}
                                                onChange={(e) => setNewTagName(e.target.value)}
                                                placeholder={t('favorites:placeholder.category_example')}
                                                className="bg-background border-border"
                                                onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('tags:color')}</label>
                                            <div className="flex items-center gap-3 h-10 px-3 rounded-lg border border-border bg-background">
                                                <input
                                                    type="color"
                                                    value={newTagColor}
                                                    onChange={(e) => setNewTagColor(e.target.value)}
                                                    className="size-6 p-0 border-0 bg-transparent cursor-pointer rounded overflow-hidden"
                                                />
                                                <span className="text-xs font-mono uppercase text-muted-foreground">{newTagColor}</span>
                                            </div>
                                        </div>
                                        <Button onClick={handleAddTag} className="bg-purple-600 hover:bg-purple-700 text-white h-10 rounded-lg px-6">
                                            <Plus className={`size-4 mr-2 ${editingTagId ? 'hidden' : ''}`} />
                                            {editingTagId ? (t('common:common.save') || '儲存') : (t('create') || '新增')}
                                        </Button>
                                        {editingTagId && (
                                            <Button onClick={handleCancelEditTag} variant="outline" className="h-10 rounded-lg px-6">
                                                {t('common:common.cancel') || '取消'}
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 rounded-xl border border-border bg-muted/30 overflow-hidden">
                                    <ScrollArea className="h-full">
                                        <div className="p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                            {tags.map(tag => (
                                                <div key={tag.id} className="p-4 rounded-xl border border-border bg-card hover:border-purple-500/45 flex items-center justify-between group transition-all duration-200">
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <span className="size-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${tag.color}1f` }}>
                                                            <span className="size-2.5 rounded-full" style={{ backgroundColor: tag.color, boxShadow: `0 0 6px ${tag.color}99` }} />
                                                        </span>
                                                        <span className="font-medium text-sm text-foreground truncate">{tag.name}</span>
                                                    </div>
                                                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="size-8 text-muted-foreground hover:text-foreground"
                                                            onClick={() => handleEditTag(tag)}
                                                        >
                                                            <Edit2 className="size-3.5" />
                                                        </Button>
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="size-8 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                                                            onClick={() => handleDeleteTag(tag.id)}
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </ScrollArea>
                                </div>
                            </div>
                        )}



                        {activeTab === 'backup' && (
                            <BackupSection
                                onSuccess={(msg) => toast.success(msg)}
                                onError={(msg) => toast.error(msg)}
                            />
                        )}

                        {activeTab === 'version_history' && (
                            <VersionHistorySection theme={theme} />
                        )}

                    </div>
                </div>

                <AddFavoriteDialog
                    open={isAddDialogOpen}
                    onOpenChange={setIsAddDialogOpen}
                    onSubmit={handleAddOrEditSubmit}
                    categories={categories}
                    allTags={tags}
                    initialData={editingFavorite}
                    onDelete={editingFavorite ? () => {
                        // 與「取消」一樣只關閉、不清 editingFavorite,避免退場動畫中閃成新增表單
                        if (handleDelete(editingFavorite.id)) setIsAddDialogOpen(false);
                    } : undefined}
                    showAutoLoad
                />

                <AlertDialog open={deleteCategoryConfirmOpen} onOpenChange={setDeleteCategoryConfirmOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>{t('confirmDelete') || '確定要刪除嗎？'}</AlertDialogTitle>
                            <AlertDialogDescription>
                                {t('confirmDeleteCategoryDesc') || '刪除分類後，該分類下的收藏將會變為未分類。'}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>{t('common:common.cancel') || '取消'}</AlertDialogCancel>
                            <AlertDialogAction onClick={confirmDeleteCategory} className="bg-red-500 hover:bg-red-600">
                                {t('common:common.delete') || '刪除'}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>

                <AlertDialog open={deleteTagConfirmOpen} onOpenChange={setDeleteTagConfirmOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>{t('confirmDelete') || '確定要刪除嗎？'}</AlertDialogTitle>
                            <AlertDialogDescription>
                                {t('confirmDeleteTagDesc') || '刪除標籤後，該標籤將從所有收藏中移除。'}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>{t('common:common.cancel') || '取消'}</AlertDialogCancel>
                            <AlertDialogAction onClick={confirmDeleteTag} className="bg-red-500 hover:bg-red-600">
                                {t('common:common.delete') || '刪除'}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </DialogContent>
        </Dialog>
    );
}
