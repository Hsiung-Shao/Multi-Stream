import { useEffect, useMemo, useRef, useState } from 'react';
import { useStreamStore } from '../../../store/useStreamStore';
import { LayoutPreview } from '../../../components/Layout/LayoutPreview';
import { summarizeSlots } from '../../../components/Navigation/layoutPickerModel';
import { Button } from '../../../components/ui/button';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Trash2, LayoutGrid, MoreVertical, Pencil, RefreshCw } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../../components/ui/dropdown-menu';
import { AppConfirmDialog, appMenuClass, appMenuItemClass } from '../../../components/ui/app-dialog';
import { cn } from '../../../components/ui/utils';
import { Input } from '../../../components/ui/input';
import { useTranslation } from 'react-i18next';
import { useLastValue } from '../../../hooks/useLastValue';
import { ViewHeader } from './ViewHeader';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';

export const LayoutManagerSection = () => {
    const { t } = useTranslation(['common', 'favorites']);
    const customLayouts = useStreamStore(state => state.customLayouts);
    const deleteCustomLayout = useStreamStore(state => state.deleteCustomLayout);
    const applyCustomLayout = useStreamStore(state => state.applyCustomLayout);
    const renameCustomLayout = useStreamStore(state => state.renameCustomLayout);
    const updateCustomLayoutFromCurrent = useStreamStore(state => state.updateCustomLayoutFromCurrent);
    const loadCustomLayoutsFromBackup = useStreamStore(state => state.loadCustomLayoutsFromBackup);

    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const [pending, setPending] = useState<{ kind: 'update' | 'delete'; id: string; name: string } | null>(null);
    const shown = useLastValue(pending);
    // 選了「重新命名」：選單關閉時不要把焦點搶回觸發鈕
    const renaming = useRef(false);

    useEffect(() => {
        loadCustomLayoutsFromBackup();
    }, [loadCustomLayoutsFromBackup]);

    const cards = useMemo(
        () => (customLayouts ?? []).map(layout => ({ layout, summary: summarizeSlots(layout.slots) })),
        [customLayouts],
    );

    const startEditing = (id: string, currentName: string) => {
        renaming.current = true;
        setEditingId(id);
        setEditName(currentName);
    };

    // 改名結束後把焦點還給那張卡的「更多」鈕（輸入框消失後焦點會掉到整個視窗上）
    const refocusId = useRef<string | null>(null);
    const listRef = useRef<HTMLUListElement>(null);
    useEffect(() => {
        if (editingId !== null || !refocusId.current) return;
        listRef.current?.querySelector<HTMLElement>(`[data-layout-menu="${CSS.escape(refocusId.current)}"]`)?.focus();
        refocusId.current = null;
    }, [editingId]);

    const cancelEditing = () => {
        refocusId.current = editingId;
        setEditingId(null);
        setEditName('');
    };

    const saveEditing = async (id: string) => {
        const name = editName.trim();
        cancelEditing();
        if (name) await renameCustomLayout(id, name);
    };

    const runPending = async () => {
        if (!pending) return;
        const { kind, id } = pending;
        setPending(null);
        if (kind === 'delete') await deleteCustomLayout(id);
        else await updateCustomLayoutFromCurrent(id);
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <ViewHeader
                title={t('common.manage_layouts')}
                meta={cards.length > 0 ? t('favorites:layout_manager.no_layouts_desc') : undefined}
            />

            <ScrollArea className="min-h-0 flex-1 [&>[data-radix-scroll-area-viewport]>div]:!block">
                <div className="px-4 pb-6 pt-5 md:px-6">
                    {cards.length === 0 ? (
                        <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
                            <LayoutGrid className="size-8" />
                            <p className="text-sm text-foreground">{t('favorites:layout_manager.no_layouts')}</p>
                            <p className="text-xs">{t('favorites:layout_manager.no_layouts_desc')}</p>
                        </div>
                    ) : (
                        <ul ref={listRef} className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
                            {cards.map(({ layout, summary }) => {
                                const n = summary.streams.length;
                                const chats = summary.chats.length;
                                return (
                                    <li key={layout.id} className="flex min-w-0 flex-col gap-2">
                                        <LayoutPreview slots={layout.slots} />

                                        {editingId === layout.id ? (
                                            <div className="flex min-h-[38px] items-center gap-2">
                                                <Input
                                                    aria-label={t('favorites:layout_manager.rename')}
                                                    // Esc 只取消改名，不要連收藏管理視窗一起關掉（FavoritesManagerMain 會看這個標記）
                                                    data-esc-local=""
                                                    value={editName}
                                                    onChange={(e) => setEditName(e.target.value)}
                                                    className="h-8 min-w-0 flex-1 border-border bg-background px-2 text-sm"
                                                    autoFocus
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) void saveEditing(layout.id);
                                                        if (e.key === 'Escape') cancelEditing();
                                                    }}
                                                />
                                                <Button size="sm" className="text-[13px]" onClick={() => { void saveEditing(layout.id); }}>
                                                    {t('common.save')}
                                                </Button>
                                                <Button size="sm" variant="ghost" className="text-[13px]" onClick={cancelEditing}>
                                                    {t('common.cancel')}
                                                </Button>
                                            </div>
                                        ) : (
                                            <div className="flex min-h-[38px] items-center gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <p title={layout.name} className="truncate text-sm font-medium text-foreground">{layout.name}</p>
                                                    <p className="text-xs tabular-nums text-muted-foreground">
                                                        {chats > 0 ? t('layout.custom_meta_chats', { n, chats }) : t('layout.custom_meta_video', { n })}
                                                    </p>
                                                </div>
                                                <Button size="sm" variant="outline" className="text-[13px]" onClick={() => applyCustomLayout(layout.id)}>
                                                    {t('favorites:layout_manager.apply')}
                                                </Button>
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <Button data-layout-menu={layout.id} size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={t('favorites:layout_manager.more', { name: layout.name })}>
                                                            <MoreVertical className="size-4" />
                                                        </Button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent
                                                        side="top"
                                                        align="end"
                                                        className={cn(appMenuClass, 'w-60')}
                                                        onCloseAutoFocus={(e: Event) => { if (renaming.current) { e.preventDefault(); renaming.current = false; } }}
                                                    >
                                                        <DropdownMenuItem onSelect={() => startEditing(layout.id, layout.name)} className={appMenuItemClass}>
                                                            <Pencil className="size-4" />
                                                            {t('favorites:layout_manager.rename')}
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem onSelect={() => setPending({ kind: 'update', id: layout.id, name: layout.name })} className={cn(appMenuItemClass, 'items-start py-1.5')}>
                                                            <RefreshCw className="mt-0.5 size-4" />
                                                            <span>
                                                                {t('favorites:layout_manager.update_from_current')}
                                                                <span className="block text-xs text-muted-foreground">{t('favorites:layout_manager.update_from_current_desc')}</span>
                                                            </span>
                                                        </DropdownMenuItem>
                                                        <DropdownMenuSeparator className="mx-2" />
                                                        <DropdownMenuItem onSelect={() => setPending({ kind: 'delete', id: layout.id, name: layout.name })} className={cn(appMenuItemClass, 'text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400')}>
                                                            <Trash2 className="size-4 text-red-600 dark:text-red-400" />
                                                            {t('common.delete')}
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </ScrollArea>

            <ConfirmDeleteDialog
                open={pending?.kind === 'delete'}
                title={t('favorites:layout_manager.delete_layout')}
                description={t('favorites:layout_manager.delete_layout_desc')}
                onCancel={() => setPending(null)}
                onConfirm={() => { void runPending(); }}
            />
            <AppConfirmDialog
                open={pending?.kind === 'update'}
                tone="primary"
                title={t('favorites:layout_manager.update_from_current')}
                description={t('favorites:layout_manager.confirm_update', { name: shown?.name ?? '' })}
                confirmLabel={t('common.confirm')}
                onCancel={() => setPending(null)}
                onConfirm={() => { void runPending(); }}
            />
        </div>
    );
};
