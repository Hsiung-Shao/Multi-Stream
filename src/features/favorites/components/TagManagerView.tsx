import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { tagsService } from '../TagsService';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import type { Tag } from '../types';

const DEFAULT_COLOR = '#3b82f6';

/** 加入標籤：新增、編輯、刪除標籤 */
export function TagManagerView({ tags, onChanged, onDeleted }: {
    tags: Tag[];
    onChanged: () => void;
    onDeleted: (id: string) => void;
}) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);
    const [name, setName] = useState('');
    const [color, setColor] = useState(DEFAULT_COLOR);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [pending, setPending] = useState<string | null>(null);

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
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-6 pt-5 md:px-8">
            <ViewHeader title={t('tags:addTag')} />
            <form
                onSubmit={(e) => { e.preventDefault(); save(); }}
                className="flex shrink-0 flex-col gap-3 rounded-xl border border-border bg-card p-4"
            >
                {editingId && <p role="status" className="text-xs text-primary-text">{t('tags:editTagMode')}</p>}
                <div className="flex flex-wrap items-end gap-3">
                    <div className="flex min-w-40 flex-1 flex-col gap-1.5">
                        <label htmlFor="tag-name" className="text-[13px] font-medium text-foreground">{t('tags:tagName')}</label>
                        <Input
                            id="tag-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder={t('placeholder.category_example')}
                            className="border-border bg-background"
                        />
                    </div>
                    <label className="flex flex-col gap-1.5">
                        <span className="text-[13px] font-medium text-foreground">{t('tags:color')}</span>
                        <span className="flex h-9 items-center gap-2 rounded-md border border-border bg-background px-2.5">
                            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="size-6 cursor-pointer border-0 bg-transparent p-0" />
                            <span className="w-[7ch] font-mono text-xs uppercase text-muted-foreground">{color}</span>
                        </span>
                    </label>
                    <div className="flex gap-2">
                        <Button type="submit" disabled={!name.trim()}>
                            {!editingId && <Plus className="size-4" />}
                            {editingId ? t('common:common.save') : t('create')}
                        </Button>
                        {editingId && <Button type="button" variant="outline" onClick={clear}>{t('common:common.cancel')}</Button>}
                    </div>
                </div>
            </form>

            <ScrollArea className="min-h-0 flex-1 [&>div>div]:!block">
                {tags.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t('tags:noTagsFound')}</p>
                ) : (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {tags.map(tag => (
                            <li key={tag.id} className="flex min-h-[52px] items-center gap-2.5 rounded-xl border border-border bg-card py-2 pl-4 pr-2">
                                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{tag.name}</span>
                                <Button type="button" size="icon" variant="ghost" title={t('common:common.edit')} onClick={() => edit(tag)} className="size-8 text-muted-foreground">
                                    <Pencil className="size-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" title={t('common:common.delete')} onClick={() => setPending(tag.id)} className="size-8 text-red-400 hover:bg-red-500/10 hover:text-red-400">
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
                description={t('confirmDeleteTagDesc')}
                onCancel={() => setPending(null)}
                onConfirm={remove}
            />
        </div>
    );
}
