import { Search, Trash2, Play } from 'lucide-react';
import { Input } from '../../../components/ui/input';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { toast } from 'sonner';
import { BulkFavoritesActions } from './BulkFavoritesActions';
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
}

/** 搜尋框＋選取列（全選／取消全選；有選取時出現批次操作） */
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
    onRefresh
}: FavoritesToolbarProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const selectedCount = selectedIds.length;

    return (
        <div className="flex shrink-0 flex-col gap-3">
            <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label={t('favorites:placeholder.search_url')}
                    placeholder={t('favorites:placeholder.search_url')}
                    className="border-border bg-background pl-9"
                />
            </div>

            <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border pb-1 pl-3">
                <label className="flex cursor-pointer select-none items-center gap-2.5 text-[13px] text-foreground">
                    <Checkbox
                        checked={allSelected ? true : selectedCount > 0 ? 'indeterminate' : false}
                        onCheckedChange={() => (selectedCount > 0 ? onDeselectAll() : onSelectAll())}
                    />
                    {selectedCount > 0 ? t('deselectAll') : t('selectAll')}
                </label>

                {selectedCount > 0 && (
                    <>
                        <span className="text-[13px] tabular-nums text-primary-text">{t('selectedCount', { count: selectedCount })}</span>
                        <div className="ml-auto flex flex-wrap items-center gap-2">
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
                            <Button variant="outline" size="sm" onClick={onBatchLoad}>
                                <Play className="size-3.5" />
                                {t('loadSelected')}
                            </Button>
                            <Button variant="outline" size="sm" onClick={onBatchDelete} className="text-red-400 hover:bg-red-500/10 hover:text-red-400">
                                <Trash2 className="size-3.5" />
                                {t('delete')}
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
