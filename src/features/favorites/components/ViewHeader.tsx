import { type ReactNode } from 'react';

/** 收藏管理主區各畫面的標題列；pr-10 把右上角留給視窗的關閉鈕 */
export function ViewHeader({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
    return (
        <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-3 pr-10">
            <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-medium text-foreground">{title}</h2>
                {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
            </div>
            {children}
        </div>
    );
}
