import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Download, LayoutGrid, MessageSquare, Monitor } from 'lucide-react';
import { useUIStore } from '../../store/useUIStore';
import { ScrollArea } from '../../components/ui/scroll-area';
import { cn } from '../../components/ui/utils';
import { useAuthStore, PROVIDERS } from '../auth/authStore';
import { ExitLagCard } from '../favorites/components/ExitLagCard';
import { SETTINGS_NAV_KEY, type SettingsSectionId } from './settingsCategories';

function CategoryRow({ icon, label, sub, current, onClick }: {
    icon: ReactNode;
    label: string;
    sub: string;
    current: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            aria-current={current ? 'true' : undefined}
            onClick={onClick}
            className={cn(
                'flex min-h-14 w-full items-center gap-2.5 rounded-[10px] p-2 text-left transition-colors',
                current ? 'bg-purple-500/15 ring-1 ring-inset ring-purple-500/35' : 'hover:bg-muted',
            )}
        >
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">{label}</span>
                <span className="block truncate text-xs text-muted-foreground">{sub}</span>
            </span>
        </button>
    );
}

/** 收藏管理進入設定時，整個側欄換成設定分類 */
export function SettingsSidebar({ section, onSection, onBack, className }: {
    section: SettingsSectionId;
    onSection: (id: SettingsSectionId) => void;
    onBack: () => void;
    className?: string;
}) {
    const { t } = useTranslation(['favorites', 'common']);
    const tx = t as unknown as (key: string, opts?: Record<string, unknown>) => string;
    const status = useAuthStore(s => s.status);
    const user = useAuthStore(s => s.user);
    const theme = useUIStore(s => s.theme);
    const islandStyle = useUIStore(s => s.islandStyle);
    const switchesOn = useUIStore(s => Number(s.autoMuteNewStream) + Number(s.youtubeRiskWarning) + Number(s.bgLiveDetect));

    const islandKey = { original: 'island_style_original', edgeDock: 'island_style_edge_dock', room: 'island_style_room' }[islandStyle];
    const providers = PROVIDERS.filter(p => user?.providers.includes(p.id)).map(p => p.label).join(' / ');
    const accountName = user?.displayName || tx(SETTINGS_NAV_KEY.account);
    const accountSub = user
        ? (providers ? tx('common:auth.signed_in_via', { providers }) : user.email ?? '')
        : tx(status === 'mfa' ? 'favorites:settingsNav.mfa' : 'favorites:settingsNav.signed_out');

    const rows: { id: SettingsSectionId; icon: ReactNode; sub: string }[] = [
        { id: 'appearance', icon: <Monitor className="size-4" />, sub: `${tx(`favorites:theme_${theme}`)} · ${tx(`favorites:${islandKey}`)}` },
        { id: 'playback', icon: <LayoutGrid className="size-4" />, sub: tx('favorites:settingsNav.playback_sub', { count: switchesOn }) },
        { id: 'data', icon: <Download className="size-4" />, sub: tx('favorites:settingsNav.data_sub') },
        { id: 'about', icon: <MessageSquare className="size-4" />, sub: tx('favorites:settingsNav.about_sub', { version: __APP_VERSION__ }) },
    ];

    return (
        <div className={cn('flex h-full w-full shrink-0 flex-col gap-3 border-border bg-background p-3 md:w-64 md:border-r', className)}>
            <button
                type="button"
                onClick={onBack}
                className="flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
                <ArrowLeft className="size-4" />
                {tx('favorites:favoritesManager')}
            </button>
            <h2 className="shrink-0 px-3 text-xl font-medium text-foreground">{tx('favorites:settings')}</h2>
            <ScrollArea className="min-h-0 flex-1 [&>div>div]:!block">
                <nav aria-label={tx('favorites:settingsPage.nav')} className="flex flex-col gap-1">
                    <CategoryRow
                        icon={
                            <span className="flex size-8 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-medium text-foreground">
                                {user?.avatarUrl
                                    ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
                                    : Array.from(accountName)[0]?.toUpperCase()}
                            </span>
                        }
                        label={accountName}
                        sub={accountSub}
                        current={section === 'account'}
                        onClick={() => onSection('account')}
                    />
                    <span aria-hidden="true" className="mx-3 my-1 border-t border-border" />
                    {rows.map(r => (
                        <CategoryRow
                            key={r.id}
                            icon={r.icon}
                            label={tx(SETTINGS_NAV_KEY[r.id])}
                            sub={r.sub}
                            current={section === r.id}
                            onClick={() => onSection(r.id)}
                        />
                    ))}
                </nav>
            </ScrollArea>
            <ExitLagCard />
        </div>
    );
}
