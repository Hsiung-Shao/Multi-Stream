// 全站彈窗共用骨架：標題列（標題＋說明＋關閉）／內容（超高時只有這一段捲動）／按鈕列。
// 一般彈窗用 Dialog + AppDialogContent；確認框用 AppConfirmDialog。
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { DialogClose, DialogContent, DialogDescription, DialogTitle } from './dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from './alert-dialog';
import { Button } from './button';
import { ScrollArea } from './scroll-area';
import { cn } from './utils';

/** 彈窗外框。寬度用 sm:max-w-* 覆寫（預設 400px） */
export const appDialogSurface =
    'flex max-h-[min(92dvh,56rem)] flex-col gap-0 overflow-hidden rounded-[14px] border-border bg-card p-0 text-left text-foreground shadow-2xl sm:max-w-[400px]';

/** 不可復原動作的按鈕 */
export const dangerButtonClass = 'bg-red-700 text-white hover:bg-red-600';

/** 次要的紅字按鈕（刪除、解除） */
export const dangerGhostClass = 'text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400 dark:hover:text-red-400';

/** 可切換的小籤（分類、標籤、回報原因） */
export const chipClass = (active: boolean) => cn(
    'inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-[13px] text-foreground transition-colors disabled:opacity-50',
    active ? 'border-primary bg-purple-500/15' : 'border-border bg-card hover:bg-muted',
);

/** 下拉選單外框與項目 */
export const appMenuClass = 'rounded-[10px] border-border bg-card p-1 text-foreground shadow-xl';
export const appMenuItemClass = 'min-h-9 gap-2.5 rounded-md px-2 text-[13px]';

export function AppDialogContent({ className, children, ...props }: Omit<React.ComponentProps<typeof DialogContent>, 'showCloseButton'>) {
    return (
        <DialogContent showCloseButton={false} className={cn(appDialogSurface, className)} {...props}>
            {children}
        </DialogContent>
    );
}

const closeButtonClass = 'size-8 shrink-0 text-muted-foreground';

function HeaderFrame({ icon, title, description, close }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; close: ReactNode }) {
    return (
        <div data-slot="app-dialog-header" className="flex shrink-0 items-start gap-3 pl-5 pr-3 pt-4 last:pb-5">
            {icon && <span className="mt-1 flex shrink-0">{icon}</span>}
            <div className="min-w-0 flex-1">
                {title}
                {description}
            </div>
            {close}
        </div>
    );
}

const titleClass = 'mt-0.5 break-words text-base font-semibold leading-6 text-foreground';
const descriptionClass = 'mt-1 break-words text-[13px] leading-5 text-muted-foreground';

/** Dialog 用標題列；沒有 description 時，AppDialogContent 要加 aria-describedby={undefined} */
export function AppDialogHeader({ icon, title, description, hideClose }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; hideClose?: boolean }) {
    const { t } = useTranslation('common');
    return (
        <HeaderFrame
            icon={icon}
            title={<DialogTitle className={titleClass}>{title}</DialogTitle>}
            description={description ? <DialogDescription className={descriptionClass}>{description}</DialogDescription> : undefined}
            close={hideClose ? null : (
                <DialogClose asChild>
                    <Button variant="ghost" size="icon" className={closeButtonClass} aria-label={t('common.close')} title={t('common.close')}>
                        <X className="size-4" />
                    </Button>
                </DialogClose>
            )}
        />
    );
}

/** 內容區。max-h 由外框決定，超出時只有這段捲動 */
export function AppDialogBody({ className, children }: { className?: string; children: ReactNode }) {
    return (
        // [&>div>div]:!block：Radix viewport 的子層預設 display:table，長字串會撐寬、truncate 失效
        <ScrollArea className="flex min-h-0 flex-col [&>[data-radix-scroll-area-viewport]]:h-auto [&>[data-radix-scroll-area-viewport]]:min-h-0 [&>[data-radix-scroll-area-viewport]]:flex-1 [&>[data-radix-scroll-area-viewport]>div]:!block [&:last-child>[data-radix-scroll-area-viewport]>div>div]:pb-5">
            <div className={cn('flex flex-col gap-4 px-5 pb-1 pt-4', className)}>{children}</div>
        </ScrollArea>
    );
}

/** 按鈕列：靠右；要靠左的按鈕自己加 className="mr-auto" */
export function AppDialogFooter({ className, children }: { className?: string; children: ReactNode }) {
    return <div data-slot="app-dialog-footer" className={cn('flex shrink-0 flex-wrap items-center justify-end gap-2 px-5 pb-4 pt-4', className)}>{children}</div>;
}

export interface AppConfirmDialogProps {
    open: boolean;
    title: ReactNode;
    description?: ReactNode;
    confirmLabel: ReactNode;
    /** 預設「取消」 */
    cancelLabel?: ReactNode;
    tone?: 'primary' | 'danger';
    onConfirm: () => void;
    /** 關閉：取消、關閉鈕、Esc；沒有設 keepOpenOnConfirm 時，按確認後也會在 onConfirm 之後呼叫（呼叫端靠它關窗） */
    onCancel: () => void;
    /** 非同步動作：按確認後不自動關閉，由呼叫端在完成後關 */
    keepOpenOnConfirm?: boolean;
    /** 進行中：按鈕停用、不能關閉 */
    pending?: boolean;
    /** 失敗訊息顯示在彈窗內 */
    error?: ReactNode;
    children?: ReactNode;
    className?: string;
}

/** 確認框（Radix AlertDialog：點外面不關、開啟時焦點在「取消」） */
export function AppConfirmDialog({
    open, title, description, confirmLabel, cancelLabel, tone = 'danger', onConfirm, onCancel,
    keepOpenOnConfirm, pending = false, error, children, className,
}: AppConfirmDialogProps) {
    const { t } = useTranslation('common');
    const confirmClass = tone === 'danger' ? dangerButtonClass : '';
    // 關閉動畫期間按鈕還在、點得到：已經關了就不再執行一次
    const confirm = () => { if (open) onConfirm(); };
    // 受控開啟沒有 Trigger，Radix 關閉後不會還焦點：記下開啟前的元素，還在畫面上就還給它
    const openerRef = useRef<Element | null>(null);
    return (
        <AlertDialog open={open} onOpenChange={(v) => { if (!v && !pending) onCancel(); }}>
            <AlertDialogContent
                className={cn(appDialogSurface, className)}
                onEscapeKeyDown={(e) => { if (pending) e.preventDefault(); }}
                onOpenAutoFocus={() => { openerRef.current = document.activeElement; }}
                onCloseAutoFocus={(e) => {
                    const opener = openerRef.current;
                    if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
                        e.preventDefault();
                        opener.focus();
                    }
                }}
                {...(description ? {} : { 'aria-describedby': undefined })}
            >
                <HeaderFrame
                    title={<AlertDialogTitle className={titleClass}>{title}</AlertDialogTitle>}
                    description={description ? <AlertDialogDescription className={descriptionClass}>{description}</AlertDialogDescription> : undefined}
                    close={(
                        <Button variant="ghost" size="icon" className={closeButtonClass} aria-label={t('common.close')} title={t('common.close')} disabled={pending} onClick={onCancel}>
                            <X className="size-4" />
                        </Button>
                    )}
                />
                {(children || error) && (
                    <AppDialogBody>
                        {children}
                        {error && <p role="alert" className="text-[13px] text-red-600 dark:text-red-400">{error}</p>}
                    </AppDialogBody>
                )}
                <AppDialogFooter>
                    <AlertDialogCancel disabled={pending} className="h-8 px-3 text-[13px]">{cancelLabel ?? t('common.cancel')}</AlertDialogCancel>
                    {keepOpenOnConfirm ? (
                        <Button size="sm" className={cn('text-[13px]', confirmClass)} disabled={pending} onClick={confirm}>{confirmLabel}</Button>
                    ) : (
                        <AlertDialogAction className={cn('h-8 px-3 text-[13px]', confirmClass)} onClick={confirm}>{confirmLabel}</AlertDialogAction>
                    )}
                </AppDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
