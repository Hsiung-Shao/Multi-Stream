/**
 * 清單分頁列：上一頁、頁碼、下一頁；只有一頁時不渲染。/songs 與個人週表頁共用。
 * 到頭／到尾的箭頭用 aria-disabled（不用 disabled）：鍵盤焦點才不會在按到最後一頁時掉到 body。
 */
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../components/ui/utils';
import { pageSlots } from '../lib/pagination';

/** 清單頂端已經捲出 Radix 捲動區上方時捲回去；不用 scrollIntoView（會連 overflow-hidden 的外框一起捲） */
function scrollToListTop(anchor: HTMLElement | null): void {
    const viewport = anchor?.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    if (!anchor || !viewport) return;
    const delta = anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    if (delta < 0) viewport.scrollTop += delta;
}

const buttonClass = 'h-8 min-w-8 rounded-full px-1.5 text-xs tabular-nums aria-disabled:pointer-events-none aria-disabled:opacity-40';

export function Pager({ page, pageCount, onPageChange, anchorRef, className }: {
    /** 1 起算 */
    page: number;
    pageCount: number;
    onPageChange: (page: number) => void;
    /** 清單頂端；換頁時捲回這裡（清單自己有捲動區、用 key 重掛時不必傳） */
    anchorRef?: RefObject<HTMLElement | null>;
    className?: string;
}) {
    const { t } = useTranslation('songs');
    if (pageCount <= 1) return null;
    const go = (next: number) => {
        if (next < 1 || next > pageCount || next === page) return;
        scrollToListTop(anchorRef?.current ?? null);
        onPageChange(next);
    };
    return (
        <nav aria-label={t('pager.label')} className={cn('relative flex flex-wrap items-center justify-center gap-1', className)}>
            <Button type="button" variant="outline" size="sm" className={buttonClass} onClick={() => go(page - 1)} aria-disabled={page <= 1} aria-label={t('pager.prev')} title={t('pager.prev')}>
                <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            {pageSlots(page, pageCount).map((slot, i) => (slot === null ? (
                <span key={`gap-${i}`} className="inline-flex w-8 justify-center text-xs text-muted-foreground" aria-hidden="true">…</span>
            ) : (
                <Button
                    key={slot}
                    type="button"
                    variant={slot === page ? 'default' : 'outline'}
                    size="sm"
                    className={buttonClass}
                    onClick={() => go(slot)}
                    aria-current={slot === page ? 'page' : undefined}
                    aria-label={t('pager.page', { page: slot })}
                >
                    {slot}
                </Button>
            )))}
            <Button type="button" variant="outline" size="sm" className={buttonClass} onClick={() => go(page + 1)} aria-disabled={page >= pageCount} aria-label={t('pager.next')} title={t('pager.next')}>
                <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
            <span className="sr-only left-0 top-0" role="status">{t('pager.status', { page, total: pageCount })}</span>
        </nav>
    );
}
