import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Folder, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { cn } from '../../../components/ui/utils';
import { favoritesService } from '../FavoritesService';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { fitScrollClass, manageRowClass, rowDeleteClass } from './listStyles';
import type { FavoriteCategory as Category, FavoriteStream } from '../types';

/** 管理分類：新增、刪除分類 */
export function CategoryManagerView({ categories, favorites, onChanged, onDeleted }: {
    categories: Category[];
    /** 算每個分類有幾個收藏 */
    favorites: FavoriteStream[];
    onChanged: () => void;
    onDeleted: (id: string) => void;
}) {
    const { t } = useTranslation(['favorites', 'common']);
    const [name, setName] = useState('');
    const [pending, setPending] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const counts = useMemo(() => {
        const map = new Map<string, number>();
        for (const f of favorites) {
            if (f.categoryId) map.set(f.categoryId, (map.get(f.categoryId) ?? 0) + 1);
        }
        return map;
    }, [favorites]);

    const add = () => {
        if (!name.trim()) return;
        favoritesService.addCategory(name.trim());
        setName('');
        onChanged();
        toast.success(t('addCategorySuccess'));
        inputRef.current?.focus();
    };
    const remove = () => {
        if (pending) {
            favoritesService.removeCategory(pending);
            onChanged();
            onDeleted(pending);
            toast.info(t('categoryDeleted'));
        }
        setPending(null);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <ViewHeader title={t('manageCategories')} meta={t('categoryCount', { count: categories.length })} />

            <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-6 pt-4 md:px-6">
                <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex shrink-0 flex-wrap gap-2">
                    <Input
                        ref={inputRef}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        aria-label={t('categoryName')}
                        placeholder={t('placeholder.stream_example')}
                        className="min-w-40 flex-1 border-border bg-background"
                    />
                    <Button type="submit" disabled={!name.trim()}>
                        <Plus className="size-4" />
                        {t('addCategory')}
                    </Button>
                </form>

                {categories.length === 0 ? (
                    <p className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">{t('noCategories')}</p>
                ) : (
                    <ScrollArea className={cn(fitScrollClass, 'rounded-xl border border-border bg-card')}>
                        <ul>
                            {categories.map(cat => (
                                <li key={cat.id} className={manageRowClass}>
                                    <Folder className="size-4 shrink-0 text-muted-foreground" />
                                    <span title={cat.name} className="min-w-0 flex-1 truncate text-sm text-foreground">{cat.name}</span>
                                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('itemCount', { count: counts.get(cat.id) ?? 0 })}</span>
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        title={t('common:common.delete')}
                                        onClick={() => setPending(cat.id)}
                                        className={rowDeleteClass}
                                    >
                                        <Trash2 className="size-4" />
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </ScrollArea>
                )}
            </div>

            <ConfirmDeleteDialog
                open={pending !== null}
                title={t('confirmDelete')}
                description={t('confirmDeleteCategoryDesc')}
                onCancel={() => setPending(null)}
                onConfirm={remove}
            />
        </div>
    );
}
