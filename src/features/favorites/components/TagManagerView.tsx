import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { cn } from '../../../components/ui/utils';
import { tagsService } from '../TagsService';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { fitScrollClass, manageRowClass, rowDeleteClass } from './listStyles';
import type { FavoriteStream, Tag } from '../types';

const DEFAULT_COLOR = '#3b82f6';

/** 加入標籤：新增、編輯、刪除標籤 */
export function TagManagerView({ tags, favorites, onChanged, onDeleted }: {
    tags: Tag[];
    /** 算每個標籤用在幾個收藏上 */
    favorites: FavoriteStream[];
    onChanged: () => void;
    onDeleted: (id: string) => void;
}) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);
    const [name, setName] = useState('');
    const [color, setColor] = useState(DEFAULT_COLOR);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [pending, setPending] = useState<string | null>(null);

    const counts = useMemo(() => {
        const map = new Map<string, number>();
        for (const f of favorites) {
            for (const id of f.tagIds ?? []) map.set(id, (map.get(id) ?? 0) + 1);
        }
        return map;
    }, [favorites]);

    const clear = () => { setEditingId(null); setName(''); setColor(DEFAULT_COLOR); };
    const save = () => {
        if (!name.trim()) return;
        if (editingId) {
            tagsService.updateTag(editingId, { name: name.trim(), color });
            toast.success(t('tagUpdated'));
        } else {
            tagsService.addTag(name.trim(), color);
            toast.success(t('tagAdded'));
        }
        clear();
        onChanged();
    };
    const edit = (tag: Tag) => { setEditingId(tag.id); setName(tag.name); setColor(tag.color); };
    const remove = () => {
        if (pending) {
            tagsService.removeTag(pending);
            if (pending === editingId) clear();
            onChanged();
            onDeleted(pending);
            toast.info(t('tagDeleted'));
        }
        setPending(null);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <ViewHeader title={t('tags:addTag')} meta={t('tagCount', { count: tags.length })} />

            <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-6 pt-4 md:px-6">
                {editingId && <p role="status" className="shrink-0 text-[13px] text-primary-text">{t('tags:editTagMode')}</p>}
                <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex shrink-0 flex-wrap gap-2">
                    <label className="flex h-9 w-32 shrink-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5">
                        <input
                            type="color"
                            aria-label={t('tags:color')}
                            value={color}
                            onChange={(e) => setColor(e.target.value)}
                            className="size-5 shrink-0 cursor-pointer border-0 bg-transparent p-0"
                        />
                        <span className="font-mono text-xs text-muted-foreground">{color}</span>
                    </label>
                    <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        aria-label={t('tags:tagName')}
                        placeholder={t('tags:tagName')}
                        className="min-w-40 flex-1 border-border bg-background"
                    />
                    <div className="ml-auto flex gap-2">
                        <Button type="submit" disabled={!name.trim()}>
                            {editingId ? t('common:common.save') : t('create')}
                        </Button>
                        {editingId && <Button type="button" variant="outline" onClick={clear}>{t('common:common.cancel')}</Button>}
                    </div>
                </form>

                {tags.length === 0 ? (
                    <p className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">{t('tags:noTagsFound')}</p>
                ) : (
                    <ScrollArea className={cn(fitScrollClass, 'rounded-xl border border-border bg-card')}>
                        <ul>
                            {tags.map(tag => (
                                <li key={tag.id} className={manageRowClass}>
                                    <span aria-hidden="true" className="mx-[3px] size-2.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                    <span title={tag.name} className="min-w-0 flex-1 truncate text-sm text-foreground">{tag.name}</span>
                                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t('itemCount', { count: counts.get(tag.id) ?? 0 })}</span>
                                    <Button type="button" size="icon" variant="ghost" title={t('common:common.edit')} onClick={() => edit(tag)} className="size-8 text-muted-foreground">
                                        <Pencil className="size-4" />
                                    </Button>
                                    <Button type="button" size="icon" variant="ghost" title={t('common:common.delete')} onClick={() => setPending(tag.id)} className={rowDeleteClass}>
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
                description={t('confirmDeleteTagDesc')}
                onCancel={() => setPending(null)}
                onConfirm={remove}
            />
        </div>
    );
}
