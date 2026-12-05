import { useEffect, useRef, useState } from 'react';
import { useStreamStore } from '../../../store/useStreamStore';
import { LayoutPreview } from '../../../components/Layout/LayoutPreview';
import { Button } from '../../../components/ui/button';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Trash2, LayoutGrid, MoreVertical, Pencil, Check, X, RefreshCw } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../../components/ui/dropdown-menu';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../../components/ui/alert-dialog';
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
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-6 pt-5 md:px-8">
            <ViewHeader title={t('common.manage_layouts')} note={t('favorites:layout_manager.no_layouts_desc')} />

            <ScrollArea className="min-h-0 flex-1 [&>div>div]:!block">
                {(!customLayouts || customLayouts.length === 0) ? (
                    <div className="flex min-h-60 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">
                        <LayoutGrid className="size-6" />
                        <p className="text-sm text-foreground">{t('favorites:layout_manager.no_layouts')}</p>
                        <p className="text-xs">{t('favorites:layout_manager.no_layouts_desc')}</p>
                    </div>
                ) : (
                    <ul ref={listRef} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {customLayouts.map(layout => (
                            <li key={layout.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-2">
                                <LayoutPreview slots={layout.slots} />

                                <div className="flex h-8 items-center gap-1">
                                    {editingId === layout.id ? (
                                        <>
                                            <Input
                                                aria-label={t('favorites:layout_manager.rename')}
                                                // Esc 只取消改名，不要連收藏管理視窗一起關掉（FavoritesManagerMain 會看這個標記）
                                                data-esc-local=""
                                                value={editName}
                                                onChange={(e) => setEditName(e.target.value)}
                                                className="h-8 min-w-0 flex-1 px-2 text-sm"
                                                autoFocus
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) void saveEditing(layout.id);
                                                    if (e.key === 'Escape') cancelEditing();
                                                }}
                                            />
                                            <Button size="icon" variant="ghost" className="size-8 text-emerald-500" title={t('common.save')} onClick={() => { void saveEditing(layout.id); }}>
                                                <Check className="size-4" />
                                            </Button>
                                            <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" title={t('common.cancel')} onClick={cancelEditing}>
                                                <X className="size-4" />
                                            </Button>
                                        </>
                                    ) : (
                                        <>
                                            <span className="min-w-0 flex-1 truncate pl-1 text-sm font-medium text-foreground" title={layout.name}>{layout.name}</span>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button data-layout-menu={layout.id} size="icon" variant="ghost" className="size-8 text-muted-foreground" aria-label={t('favorites:layout_manager.more', { name: layout.name })}>
                                                        <MoreVertical className="size-4" />
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent
                                                    align="end"
                                                    className="w-56"
                                                    onCloseAutoFocus={(e: Event) => { if (renaming.current) { e.preventDefault(); renaming.current = false; } }}
                                                >
                                                    <DropdownMenuItem onSelect={() => startEditing(layout.id, layout.name)}>
                                                        <Pencil className="size-4" />
                                                        {t('favorites:layout_manager.rename')}
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onSelect={() => setPending({ kind: 'update', id: layout.id, name: layout.name })} className="items-start">
                                                        <RefreshCw className="mt-0.5 size-4" />
                                                        <span>
                                                            {t('favorites:layout_manager.update_from_current')}
                                                            <span className="block text-xs text-muted-foreground">{t('favorites:layout_manager.update_from_current_desc')}</span>
                                                        </span>
                                                    </DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem onSelect={() => setPending({ kind: 'delete', id: layout.id, name: layout.name })} className="text-red-400 focus:text-red-400">
                                                        <Trash2 className="size-4 text-red-400" />
                                                        {t('common.delete')}
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </>
                                    )}
                                </div>

                                <Button size="sm" variant="secondary" className="w-full" onClick={() => applyCustomLayout(layout.id)}>
                                    {t('favorites:layout_manager.apply')}
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </ScrollArea>

            <ConfirmDeleteDialog
                open={pending?.kind === 'delete'}
                title={t('favorites:layout_manager.delete_layout')}
                description={t('favorites:layout_manager.delete_layout_desc')}
                onCancel={() => setPending(null)}
                onConfirm={() => { void runPending(); }}
            />
            <AlertDialog open={pending?.kind === 'update'} onOpenChange={(v) => { if (!v) setPending(null); }}>
                <AlertDialogContent className="border-border bg-card text-foreground">
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('favorites:layout_manager.update_from_current')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('favorites:layout_manager.confirm_update', { name: shown?.name ?? '' })}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { void runPending(); }}>{t('common.confirm')}</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
