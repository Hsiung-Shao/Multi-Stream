/**
 * 收藏管理主區的清單框：高度跟著內容，超過可用高度時只有清單捲動。
 * 加在 ScrollArea 上（外層要是 flex-col 且 min-h-0）。
 * [&>…>div]:!block：Radix viewport 的子層預設 display:table，長名稱會撐寬、truncate 失效。
 */
export const fitScrollClass = 'flex min-h-0 flex-col [&>[data-radix-scroll-area-viewport]]:h-auto [&>[data-radix-scroll-area-viewport]]:min-h-0 [&>[data-radix-scroll-area-viewport]]:flex-1 [&>[data-radix-scroll-area-viewport]>div]:!block';

/** 清單列的刪除圖示鈕：平常灰色，指到才變紅 */
export const rowDeleteClass = 'size-8 text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400';

/** 管理分類／標籤的清單列 */
export const manageRowClass = 'flex min-h-12 items-center gap-3 border-b border-border py-2 pl-4 pr-2 last:border-b-0';
