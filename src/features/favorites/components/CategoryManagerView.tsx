import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Folder, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { favoritesService } from '../FavoritesService';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import type { FavoriteCategory as Category } from '../types';

/** 管理清單：新增、刪除收藏清單 */
export function CategoryManagerView({ categories, onChanged, onDeleted }: {
    categories: Category[];
    onChanged: () => void;
    onDeleted: (id: string) => void;
}) {
    const { t } = useTranslation(['favorites', 'common']);
    const [name, setName] = useState('');
    const [pending, setPending] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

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
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-6 pt-5 md:px-8">
            <ViewHeader title={t('manageCategories')} />
            <form
                onSubmit={(e) => { e.preventDefault(); add(); }}
                className="flex shrink-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-4"
            >
                <label htmlFor="new-category" className="text-[13px] font-medium text-foreground">{t('categoryName')}</label>
                <div className="flex gap-2">
                    <Input
                        id="new-category"
                        ref={inputRef}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t('placeholder.stream_example')}
                        className="border-border bg-background"
                    />
                    <Button type="submit" disabled={!name.trim()}>
                        <Plus className="size-4" />
                        {t('create')}
                    </Button>
                </div>
            </form>

            <ScrollArea className="min-h-0 flex-1 [&>div>div]:!block">
                {categories.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t('noCategories')}</p>
                ) : (
                    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                        {categories.map(cat => (
                            <li key={cat.id} className="flex min-h-[52px] items-center gap-2.5 py-2 pl-4 pr-2">
                                <Folder className="size-4 shrink-0 text-muted-foreground" />
                                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{cat.name}</span>
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    title={t('common:common.delete')}
                                    onClick={() => setPending(cat.id)}
                                    className="size-8 text-red-400 hover:bg-red-500/10 hover:text-red-400"
                                >
                                    <Trash2 className="size-4" />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </ScrollArea>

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
