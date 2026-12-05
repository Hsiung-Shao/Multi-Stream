import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Folder, Hash, ChevronDown } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuLabel,
} from '../../../components/ui/dropdown-menu';
import { Dialog } from '../../../components/ui/dialog';
import {
    AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader, appMenuClass, appMenuItemClass, chipClass,
} from '../../../components/ui/app-dialog';
import { cn } from '../../../components/ui/utils';
import { focusBodyOnOpen } from '../../../components/ui/app-form';

import type { FavoriteCategory, Tag, FavoriteStream } from '../types';
import { favoritesService } from '../FavoritesService';
import { logEvent } from '../../../utils/analytics';

interface BulkFavoritesActionsProps {
    selectedIds: string[];
    categories: FavoriteCategory[];
    tags: Tag[];
    favorites: FavoriteStream[]; // Needed to get current tags for append logic
    onClearSelection: () => void;
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export function BulkFavoritesActions({
    selectedIds,
    categories,
    tags,
    favorites,
    onClearSelection,
    onRefresh,
    showMessage,
}: BulkFavoritesActionsProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);

    const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
    const [isTagDialogOpen, setIsTagDialogOpen] = useState(false);

    const [targetCategory, setTargetCategory] = useState<string>('uncategorized');
    const [targetTags, setTargetTags] = useState<string[]>([]);

    // --- Logic for Batch Set Category ---
    const handleBatchSetCategory = async () => {
        if (selectedIds.length === 0) return;

        let successCount = 0;

        const categoryId = targetCategory === 'uncategorized' ? null : targetCategory;

        // Execute updates
        for (const id of selectedIds) {
            const result = favoritesService.updateFavorite(id, { categoryId });
            if (result.success) successCount++;
        }

        setIsCategoryDialogOpen(false);

        if (successCount > 0) {
            showMessage('success', t('batchUpdated', { count: successCount }));
            onClearSelection();
            onRefresh();
            logEvent('Favorites', 'batch_set_category', 'count', successCount);
        } else {
            showMessage('error', t('common:common.error'));
        }
    };

    // --- Logic for Batch Add Tags (Append) ---
    const handleBatchAddTags = async () => {
        if (selectedIds.length === 0) return;
        if (targetTags.length === 0) {
            setIsTagDialogOpen(false);
            return;
        }

        let successCount = 0;

        for (const id of selectedIds) {
            const item = favorites.find(f => f.id === id);
            if (item) {
                // Union existing tags and new tags
                const currentTags = item.tagIds || [];
                const newTagSet = new Set([...currentTags, ...targetTags]);
                const updatedTags = Array.from(newTagSet);

                const result = favoritesService.updateFavorite(id, { tagIds: updatedTags });
                if (result.success) successCount++;
            }
        }

        setIsTagDialogOpen(false);
        setTargetTags([]); // Reset selection

        if (successCount > 0) {
            showMessage('success', t('batchUpdated', { count: successCount }));
            onClearSelection();
            onRefresh();
            logEvent('Favorites', 'batch_add_tags', 'count', successCount);
        } else {
            showMessage('error', t('common:common.error'));
        }
    };

    if (selectedIds.length === 0) return null;

    const categoryName = categories.find(c => c.id === targetCategory)?.name ?? t('uncategorized');
    const toggleTag = (id: string) => setTargetTags(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="text-[13px] text-foreground">
                        {t('batchEdit')}
                        <ChevronDown className="size-3.5 opacity-60" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={cn(appMenuClass, 'w-44')}>
                    <DropdownMenuLabel className="px-2 py-1 text-xs font-normal text-muted-foreground">{t('batchOperations')}</DropdownMenuLabel>
                    <DropdownMenuItem className={appMenuItemClass} onSelect={() => { setTargetCategory('uncategorized'); setIsCategoryDialogOpen(true); }}>
                        <Folder className="size-4" />
                        {t('setCategory')}
                    </DropdownMenuItem>
                    <DropdownMenuItem className={appMenuItemClass} onSelect={() => { setTargetTags([]); setIsTagDialogOpen(true); }}>
                        <Hash className="size-4" />
                        {t('addTags')}
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            <Dialog open={isCategoryDialogOpen} onOpenChange={setIsCategoryDialogOpen}>
                <AppDialogContent onOpenAutoFocus={focusBodyOnOpen}>
                    <AppDialogHeader
                        title={t('setCategory')}
                        description={t('batchSetCategoryConfirm', { count: selectedIds.length, category: categoryName })}
                    />
                    <AppDialogBody>
                        <div role="radiogroup" aria-label={t('category')} className="flex flex-wrap gap-2">
                            {[{ id: 'uncategorized', name: t('uncategorized') }, ...categories].map(cat => (
                                <button
                                    key={cat.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={targetCategory === cat.id}
                                    onClick={() => setTargetCategory(cat.id)}
                                    className={chipClass(targetCategory === cat.id)}
                                >
                                    <span className="min-w-0 truncate">{cat.name}</span>
                                </button>
                            ))}
                        </div>
                    </AppDialogBody>
                    <AppDialogFooter>
                        <Button size="sm" variant="outline" className="text-[13px]" onClick={() => setIsCategoryDialogOpen(false)}>{t('common:common.cancel')}</Button>
                        <Button size="sm" className="text-[13px]" onClick={handleBatchSetCategory}>{t('common:common.confirm')}</Button>
                    </AppDialogFooter>
                </AppDialogContent>
            </Dialog>

            <Dialog open={isTagDialogOpen} onOpenChange={setIsTagDialogOpen}>
                <AppDialogContent onOpenAutoFocus={focusBodyOnOpen}>
                    <AppDialogHeader title={t('addTags')} description={t('batchAddTagsDesc', { count: selectedIds.length })} />
                    <AppDialogBody>
                        <div className="flex flex-wrap gap-2">
                            {tags.map(tag => (
                                <button key={tag.id} type="button" aria-pressed={targetTags.includes(tag.id)} onClick={() => toggleTag(tag.id)} className={chipClass(targetTags.includes(tag.id))}>
                                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                    <span className="min-w-0 truncate">{tag.name}</span>
                                </button>
                            ))}
                            {tags.length === 0 && <span className="text-[13px] text-muted-foreground">{t('tags:noTags')}</span>}
                        </div>
                        {tags.length > 0 && targetTags.length === 0 && <p className="text-xs text-muted-foreground">{t('tags:noTagsSelected')}</p>}
                    </AppDialogBody>
                    <AppDialogFooter>
                        <Button size="sm" variant="outline" className="text-[13px]" onClick={() => setIsTagDialogOpen(false)}>{t('common:common.cancel')}</Button>
                        <Button size="sm" className="text-[13px]" onClick={handleBatchAddTags} disabled={targetTags.length === 0}>{t('common:common.confirm')}</Button>
                    </AppDialogFooter>
                </AppDialogContent>
            </Dialog>
        </>
    );
}
