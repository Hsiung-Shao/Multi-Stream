import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { RouteLink } from '../Navigation/RouteLink';
import { SettingsSections, SETTINGS_SECTION_IDS, type SettingsSectionId } from '../../features/settings/SettingsSections';
import { cn } from '../ui/utils';

const NAV_KEY: Record<SettingsSectionId, string> = {
    account: 'favorites:settingsPage.nav_account',
    appearance: 'favorites:settingsPage.nav_appearance',
    playback: 'favorites:settingsPage.nav_playback',
    data: 'favorites:settingsPage.nav_data',
    about: 'favorites:settingsPage.nav_about',
};

/** /settings：全域設定獨立頁。桌機左側導覽＋右側區塊；手機導覽改成頂端橫向區塊籤 */
export function SettingsPage() {
    const { t } = useTranslation(['favorites', 'common']);
    const tx = t as unknown as (key: string) => string;
    const [active, setActive] = useState<SettingsSectionId>('account');

    // 捲到哪一區就高亮哪一個導覽：頂端已過視窗 30% 的最後一區；捲到底時選最後一區（短區塊到不了上方）
    useEffect(() => {
        const onScroll = () => {
            let current: SettingsSectionId = SETTINGS_SECTION_IDS[0];
            for (const id of SETTINGS_SECTION_IDS) {
                const el = document.getElementById(id);
                if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.3) current = id;
            }
            if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = SETTINGS_SECTION_IDS[SETTINGS_SECTION_IDS.length - 1];
            setActive(current);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    return (
        <div className="min-h-svh bg-background text-foreground">
            <header className="flex items-center justify-between h-14 px-4 md:px-8 border-b border-border">
                <div className="flex items-center gap-3 min-w-0">
                    <RouteLink to="canvas" className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
                        <ArrowLeft className="size-4" />
                        {tx('favorites:settingsPage.back_to_canvas')}
                    </RouteLink>
                    <span aria-hidden="true" className="text-muted-foreground/50">/</span>
                    <span className="text-sm">{tx('favorites:settingsPage.title')}</span>
                </div>
                <RouteLink to="home" className="text-[15px] font-medium hidden sm:inline">MultiStream</RouteLink>
            </header>

            <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 px-4 py-6 md:flex-row md:gap-12 md:px-8 md:py-10">
                <nav aria-label={tx('favorites:settingsPage.nav')} className="md:w-[220px] md:shrink-0">
                    <h1 className="mb-4 text-2xl font-medium md:ml-3">{tx('favorites:settingsPage.title')}</h1>
                    <div className="sticky top-4 flex gap-1 overflow-x-auto md:flex-col md:gap-0.5 md:overflow-visible">
                        {SETTINGS_SECTION_IDS.map(id => (
                            <a
                                key={id}
                                href={`#${id}`}
                                aria-current={active === id ? 'location' : undefined}
                                onClick={() => setActive(id)}
                                className={cn(
                                    'flex h-9 shrink-0 items-center rounded-lg px-3 text-sm transition-colors',
                                    active === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                )}
                            >
                                {tx(NAV_KEY[id])}
                            </a>
                        ))}
                    </div>
                </nav>
                <main className="min-w-0 flex-1 pb-16">
                    <SettingsSections variant="page" />
                </main>
            </div>
        </div>
    );
}
