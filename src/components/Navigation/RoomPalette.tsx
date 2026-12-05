import { useCallback, useEffect } from 'react';
import { Loader2, Twitch as TwitchIcon, Youtube as YoutubeIcon, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { useStreamSearch } from './useStreamSearch';
import { SearchResultsList } from './SearchResultsList';
import { Kbd } from './Kbd';

export interface RoomCommand {
    id: string;
    label: string;
    icon: LucideIcon;
    hint?: string;
    run: () => void;
}

interface RoomPaletteProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    commands: RoomCommand[];
}

/** 房間模式的 Ctrl K 面板：上方搜尋／貼網址（與其他搜尋框共用 useStreamSearch），沒輸入時列出指令 */
export function RoomPalette({ open, onOpenChange, commands }: RoomPaletteProps) {
    const { t } = useTranslation(['common', 'navbar']);
    const close = useCallback(() => onOpenChange(false), [onOpenChange]);
    const onError = useCallback((message: string) => {
        import('sonner').then(m => m.toast.error(message)).catch(() => { /* 模組載入失敗就不提示 */ });
    }, []);
    // respondToGlobalFocus：全域 Ctrl K 會設「聚焦搜尋框」旗標，房間模式由這裡消化；
    // 不消化的話切回舊外殼時島上的搜尋框會搶焦點（本元件常駐掛載，與監聽順序無關）
    const s = useStreamSearch({ onError, onAdded: close, respondToGlobalFocus: true });

    useEffect(() => {
        if (!open) s.clear();
        // 只在開關時清空；s 每次 render 都是新物件
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const showCommands = s.query.trim() === '';
    const hasResults = s.showResults && s.results.length > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                aria-describedby={undefined}
                className="dark top-[14vh] translate-y-0 grid-cols-[minmax(0,1fr)] sm:max-w-[620px] p-0 gap-0 overflow-hidden rounded-xl border-border bg-card text-foreground shadow-2xl"
                onOpenAutoFocus={(e) => { e.preventDefault(); s.inputRef.current?.focus(); }}
            >
                <DialogTitle className="sr-only">{t('room.palette_label')}</DialogTitle>
                <div className="border-b border-border p-3">
                    <form
                        onSubmit={(e) => { e.preventDefault(); void s.submit(); }}
                        className="flex h-11 items-center gap-2 rounded-lg border border-border bg-background pl-1 pr-3 focus-within:border-primary"
                    >
                        <button
                            type="button"
                            onClick={s.togglePlatform}
                            className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-muted"
                            title={s.platform === 'twitch' ? t('navbar:twitch') : t('navbar:youtube')}
                            aria-label={s.platform === 'twitch' ? t('navbar:twitch') : t('navbar:youtube')}
                        >
                            {s.platform === 'twitch'
                                ? <TwitchIcon size={16} className="text-[#b58bff]" />
                                : <YoutubeIcon size={16} className="text-[#ff6b6b]" />}
                        </button>
                        <input
                            ref={s.inputRef}
                            value={s.query}
                            onChange={(e) => s.changeQuery(e.target.value)}
                            onKeyDown={s.handleKeyDown}
                            placeholder={t('room.palette_placeholder')}
                            aria-label={t('room.palette_placeholder')}
                            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                        />
                        {(s.isSearching || s.isSubmitting) && <Loader2 className="shrink-0 animate-spin text-muted-foreground" size={16} />}
                    </form>
                </div>

                <div ref={s.containerRef} className="min-w-0">
                    {hasResults && (
                        <SearchResultsList
                            appearance="palette"
                            results={s.results}
                            selectedIndex={s.selectedIndex}
                            onSelect={s.selectResult}
                            onHover={s.setSelectedIndex}
                            heightClass="[&>[data-radix-scroll-area-viewport]]:max-h-72 [&>[data-radix-scroll-area-viewport]>div]:!block"
                        />
                    )}
                    {showCommands && (
                        <div className="p-2">
                            <div className="px-2 py-1 text-xs text-muted-foreground">{t('room.palette_commands')}</div>
                            {commands.map(({ id, label, hint, icon: Icon, run }) => (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => { close(); run(); }}
                                    className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] outline-none hover:bg-muted focus-visible:bg-muted"
                                >
                                    <Icon aria-hidden className="size-4 shrink-0" strokeWidth={1.5} />
                                    <span className="min-w-0 flex-1">{label}</span>
                                    {hint && <Kbd>{hint}</Kbd>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
                    <Kbd>Enter</Kbd><span>{t('room.palette_hint_add')}</span>
                    <Kbd className="ml-2">Esc</Kbd><span>{t('common.close')}</span>
                </div>
            </DialogContent>
        </Dialog>
    );
}
