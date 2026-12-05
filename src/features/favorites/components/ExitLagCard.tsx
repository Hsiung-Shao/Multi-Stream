import { ArrowUpRight, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { logEvent } from '../../../utils/analytics';
import { EXITLAG_AFFILIATE_URL } from '../../../config/links';

/** 收藏管理側欄底部的 ExitLag 聯盟推廣（收藏與設定兩種側欄共用；rel=sponsored＋點擊埋點） */
export function ExitLagCard() {
    const { t } = useTranslation('favorites');
    return (
        <a
            href={EXITLAG_AFFILIATE_URL}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={() => logEvent('FavoritesSidebar', 'click_affiliate', 'exitlag')}
            className="flex shrink-0 items-center gap-2.5 rounded-[10px] border border-border bg-card px-3 py-2 transition-colors hover:bg-muted"
        >
            <Zap className="size-4 shrink-0 text-orange-400" />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] leading-[18px] text-foreground">{t('exitlag_title')}</span>
                <span className="block truncate text-[11px] leading-4 text-muted-foreground">{t('exitlag_subtitle')}</span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
        </a>
    );
}
