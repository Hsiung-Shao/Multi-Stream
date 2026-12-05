import { type ReactNode } from 'react';
import { Search, Trash2, Play } from 'lucide-react';
import { Input } from '../../../components/ui/input';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { dangerGhostClass } from '../../../components/ui/app-dialog';
import { cn } from '../../../components/ui/utils';
import { toast } from 'sonner';
import { BulkFavoritesActions } from './BulkFavoritesActions';
import { fitScrollClass } from './listStyles';
import type { FavoriteCategory, Tag, FavoriteStream } from '../types';
import { useTranslation } from 'react-i18next';

interface FavoritesToolbarProps {
    searchQuery: string;
    onSearchChange: (query: string) => void;
    selectedIds: string[];
    /** 目前清單裡的項目是否全部勾選 */
    allSelected: boolean;
    onSelectAll: () => void;
    onDeselectAll: () => void;
    onBatchDelete: () => void;
    onBatchLoad: () => void;
    categories: FavoriteCategory[];
    tags: Tag[];
    favorites: FavoriteStream[];
    onRefresh: () => void;
    /** 表格內容（FavoriteListItem 或空狀態） */
    children: ReactNode;
}

/** 搜尋框＋收藏表格：表頭是欄位名稱，有選取時換成批次操作列 */
export function FavoritesToolbar({
    searchQuery,
    onSearchChange,
    selectedIds,
    allSelected,
    onSelectAll,
    onDeselectAll,
    onBatchDelete,
    onBatchLoad,
    categories,
    tags,
    favorites,
    onRefresh,
    children,
}: FavoritesToolbarProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);
    const selectedCount = selectedIds.length;
    const selectAllLabel = selectedCount > 0 ? t('deselectAll') : t('selectAll');

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-6 pt-4 md:px-6">
            <div className="relative shrink-0">
                <Search className="absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label={t('favorites:placeholder.search_url')}
                    placeholder={t('favorites:placeholder.search_url')}
                    className="border-border bg-background pl-9"
                />
            </div>

            {/* @container：欄位依表格實際寬度展開（FavoriteListItem 用同一組斷點） */}
            <div className="@container flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
                <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border bg-background px-2 py-1.5 text-xs text-muted-foreground">
                    <Checkbox
                        aria-label={selectAllLabel}
                        title={selectAllLabel}
                        checked={allSelected ? true : selectedCount > 0 ? 'indeterminate' : false}
                        onCheckedChange={() => (selectedCount > 0 ? onDeselectAll() : onSelectAll())}
                    />

                    {selectedCount === 0 ? (
                        <>
                            <span aria-hidden="true" className="w-4 shrink-0" />
                            <span aria-hidden="true" className="hidden w-5 shrink-0 @md:block" />
                            <span className="min-w-0 flex-1 truncate">{t('favorites:colName')}</span>
                            <span className="hidden w-24 shrink-0 truncate @2xl:block">{t('favorites:category')}</span>
                            <span className="hidden w-39 shrink-0 truncate @2xl:block">{t('tags:tags')}</span>
                            <span aria-hidden="true" className="hidden w-26 shrink-0 @md:block" />
                        </>
                    ) : (
                        <>
                            <span className="text-[13px] tabular-nums text-primary-text">{t('favorites:selectedCount', { count: selectedCount })}</span>
                            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                                <BulkFavoritesActions
                                    selectedIds={selectedIds}
                                    categories={categories}
                                    tags={tags}
                                    favorites={favorites}
                                    onClearSelection={onDeselectAll}
                                    onRefresh={onRefresh}
                                    showMessage={(type, text) => {
                                        if (type === 'success') toast.success(text);
                                        else toast.error(text);
                                    }}
                                />
                                <Button size="sm" onClick={onBatchLoad} className="text-[13px]">
                                    <Play className="size-3.5" />
                                    {t('favorites:loadSelected')}
                                </Button>
                                <Button variant="ghost" size="sm" onClick={onBatchDelete} className={cn('text-[13px]', dangerGhostClass)}>
                                    <Trash2 className="size-3.5" />
                                    {t('favorites:delete')}
                                </Button>
                            </div>
                        </>
                    )}
                </div>

                <ScrollArea className={fitScrollClass}>{children}</ScrollArea>
            </div>
        </div>
    );
}
