import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RouteLink } from './RouteLink';
import type { NavItem } from './siteNav';

type TFn = (key: string, options?: Record<string, unknown>) => string;

/** 導覽用的 namespace；i18next 的型別不接受 'ns:key' 字串，沿用專案慣例以 cast 繞過 */
export function useNavText(): TFn {
    const { t } = useTranslation(['common', 'compare', 'schedule', 'status', 'songs', 'reports']);
    return t as unknown as TFn;
}

/** 清單裡的一個連結：站內走 RouteLink（真實 href），外部另開分頁 */
export function NavAnchor({ item, className, current, active, icon, onNavigate }: {
    item: NavItem;
    className?: string;
    /** 就是目前這一頁 */
    current?: boolean;
    /** 目前在這個連結底下的區塊（含子頁） */
    active?: boolean;
    icon?: ReactNode;
    onNavigate?: (id: string) => void;
}) {
    const tx = useNavText();
    if ('href' in item) {
        return (
            <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={() => onNavigate?.(item.label.toLowerCase())}>
                {icon}{item.label}
            </a>
        );
    }
    return (
        <RouteLink
            to={item.to}
            className={className}
            aria-current={current ? 'page' : undefined}
            data-active={active || undefined}
            onClick={() => onNavigate?.(item.to)}
        >
            {icon}{tx(item.labelKey)}
        </RouteLink>
    );
}
