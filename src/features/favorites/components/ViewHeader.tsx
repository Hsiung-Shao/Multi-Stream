import { type ReactNode } from 'react';

/**
 * 收藏管理主區各畫面的標題列：標題＋數量／說明＋動作，下方分隔線。
 * 視窗關閉鈕由 FavoritesManagerMain 放在 top-4 right-4（32px，中心與本列第一行對齊）；
 * md 以上用 pr-14 留位置給它，手機的關閉鈕在上一列（開側欄鈕那列）。
 */
export function ViewHeader({ title, meta, children }: { title: string; meta?: string; children?: ReactNode }) {
    return (
        <div className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-[15px] md:pl-6 md:pr-14">
            <div className="flex min-h-8 min-w-36 flex-1 flex-wrap content-center items-baseline gap-x-3">
                <h2 title={title} className="max-w-60 truncate text-lg font-semibold text-foreground">{title}</h2>
                {meta && <p className="text-xs tabular-nums text-muted-foreground">{meta}</p>}
            </div>
            {children}
        </div>
    );
}
