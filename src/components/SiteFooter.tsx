// 全站共用頁尾（畫布以外的頁面）。
// 這裡把「站內導覽 + 外部連結 + 版權/免責」收成單一元件,新頁面掛上就齊全,爬蟲從任一頁都走得完全站。
// 連結清單與導覽列共用（Navigation/siteNav.ts）。不放意見回饋（右下角 FeedbackFAB 已是全站）。

import { NavAnchor, useNavText } from './Navigation/NavAnchor';
import { FOOTER_GROUPS, navItemId } from './Navigation/siteNav';
import { logEvent } from '../utils/analytics';
import { cn } from './ui/utils';

interface SiteFooterProps {
    className?: string;
    /** GA 事件 category,沿用各頁既有命名以維持報表連續性 */
    analyticsCategory?: string;
}

const LINK_CLS = 'text-xs sm:text-sm text-muted-foreground hover:text-foreground transition-colors';

export function SiteFooter({ className, analyticsCategory = 'SiteFooter' }: SiteFooterProps) {
    const tx = useNavText();
    const track = (label: string) => logEvent(analyticsCategory, 'footer_click', label);

    return (
        <footer className={cn('mt-16 border-t border-border py-10 text-center text-sm text-muted-foreground', className)}>
            <div className="container mx-auto flex flex-col gap-8 px-4">
                <nav
                    aria-label={tx('common:landing.footer.nav')}
                    className="mx-auto grid w-full max-w-4xl grid-cols-2 gap-x-4 gap-y-8 text-left sm:gap-x-10 md:grid-cols-4"
                >
                    {FOOTER_GROUPS.map((g) => (
                        <div key={g.id} className="min-w-0">
                            {/* 用 <p> 不用 <h2>：頁尾分組標題不該進頁面的標題大綱（影響 SEO 的 H2 結構） */}
                            <p id={`footer-group-${g.id}`} className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-foreground sm:text-xs">
                                {tx(g.titleKey)}
                            </p>
                            <ul aria-labelledby={`footer-group-${g.id}`} className="flex flex-col gap-2.5">
                                {g.items.map((item) => (
                                    <li key={navItemId(item)}>
                                        <NavAnchor item={item} className={LINK_CLS} onNavigate={track} />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </nav>

                <div className="flex flex-col gap-2">
                    <p>{tx('common:landing.footer.copyright')}</p>
                    <p className="mx-auto max-w-2xl text-xs">{tx('common:landing.footer.disclaimer')}</p>
                </div>
            </div>
        </footer>
    );
}
