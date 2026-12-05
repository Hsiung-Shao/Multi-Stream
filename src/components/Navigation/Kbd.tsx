import type { ReactNode } from 'react';
import { cn } from '../ui/utils';

/** 按鍵小方塊：加入直播面板與快捷鍵說明共用 */
export function Kbd({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <kbd className={cn('inline-flex h-[22px] min-w-6 shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-b-2 border-border bg-background px-1.5 font-mono text-[11px] leading-none text-muted-foreground', className)}>
            {children}
        </kbd>
    );
}
