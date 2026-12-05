// 彈窗表單的共用樣式與小元件：欄位、可複選小籤、提示框、開啟時的焦點位置。搭配 app-dialog.tsx。
import { type ComponentProps, type ReactNode } from 'react';
import { Checkbox } from './checkbox';
import { chipClass } from './app-dialog';
import { cn } from './utils';

/** Input／Textarea／SelectTrigger 的外觀。手機維持元件預設的 16px 字（避免 iOS 聚焦時放大） */
export const fieldClass = 'rounded-lg border-border bg-background text-foreground dark:bg-background md:text-[13px]';
export const fieldLabelClass = 'text-[13px] font-medium leading-5 text-foreground';

/** 可複選的小籤：外觀是籤、語意仍是 checkbox（鍵盤與螢幕閱讀器行為不變） */
export function ChipCheckbox({ checked, onCheckedChange, children }: { checked: boolean; onCheckedChange: (checked: boolean) => void; children: ReactNode }) {
    return (
        <label className={cn(chipClass(checked), 'relative cursor-pointer py-1 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50')}>
            <Checkbox className="sr-only left-0 top-0" checked={checked} onCheckedChange={(c: boolean | 'indeterminate') => onCheckedChange(c === true)} />
            {children}
        </label>
    );
}

const noteTone = {
    amber: 'border-amber-500/40 bg-amber-500/10 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400',
    red: 'border-red-500/40 bg-red-500/10 [&>svg]:text-red-600 dark:[&>svg]:text-red-400',
};

/** 有底色的提示框：圖示＋文字 */
export function NoteBox({ tone, icon, children, className, ...props }: ComponentProps<'div'> & { tone: keyof typeof noteTone; icon: ReactNode }) {
    return (
        <div className={cn('flex gap-2 rounded-lg border p-3 text-[13px] leading-5 text-foreground [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0', noteTone[tone], className)} {...props}>
            {icon}
            <span className="min-w-0 break-words">{children}</span>
        </div>
    );
}

/**
 * 給 onOpenAutoFocus：焦點放到內容區第一個可操作元素。
 * 標題列的關閉鈕在 DOM 最前面，不指定的話會由它拿到焦點（自動彈出的視窗按一下 Enter 就關掉了）。
 */
export function focusBodyOnOpen(event: Event) {
    const first = (event.target as HTMLElement | null)?.querySelector<HTMLElement>(
        '[data-radix-scroll-area-viewport] button:not([disabled]), [data-radix-scroll-area-viewport] input:not([aria-hidden="true"]), [data-radix-scroll-area-viewport] textarea',
    );
    if (!first) return;
    event.preventDefault();
    first.focus();
}
