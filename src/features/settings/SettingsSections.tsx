import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { switchLanguage, languageItemHandlers } from '../../i18n/switchLanguage';
import { RouteLink } from '../../components/Navigation/RouteLink';
import { useUIStore, type IslandStyle } from '../../store/useUIStore';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import { Button } from '../../components/ui/button';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { ScrollArea } from '../../components/ui/scroll-area';
import { cn } from '../../components/ui/utils';
import { Sun, Moon, Monitor, Github, Coffee, HeartHandshake, MessageSquare, ArrowUpRight } from 'lucide-react';
import { CONSENT_CHANGE_EVENT, isTrackingEnabled, logEvent, setTrackingConsent, track } from '../../utils/analytics';
import { loadAdSense } from '../../utils/adsense';
import { AccountSection } from '../auth/AccountSection';
import { useBackupActions } from '../favorites/components/BackupSection';
import { applyRoomLayout, leaveRoomLayout } from '../../components/Navigation/roomActions';
import { GITHUB_REPO_URL, DISCORD_URL, X_URL, COFFEE_URL, PATREON_URL } from '../../config/links';

// 品牌 icon(lucide 無 Discord / X 品牌標誌,沿用收藏管理舊版自繪 SVG)
const DiscordIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.8943 4.34383C17.5238 3.69396 16.0595 3.21852 14.5367 2.94635C14.5126 2.94273 14.4883 2.95663 14.4754 2.97869C14.2882 3.32832 14.0839 3.79951 13.9452 4.14856C12.3364 3.9037 10.7388 3.9037 9.15579 4.14856C9.01826 3.79951 8.81273 3.32832 8.62678 2.97869C8.61386 2.95663 8.58957 2.94273 8.56543 2.94635C7.03893 3.21852 5.57583 3.69396 4.20531 4.34383C4.19323 4.35035 4.18478 4.36122 4.18055 4.3739C1.39659 8.75678 0.635817 13.0645 1.00942 17.3323C1.01185 17.3582 1.02634 17.3823 1.04808 17.3986C2.88392 18.8344 4.66428 19.7067 6.41703 20.2796C6.44047 20.2878 6.46581 20.2818 6.48273 20.2638C6.90308 19.6706 7.28198 19.0396 7.61051 18.3754C7.625 18.346 7.61051 18.3116 7.5791 18.2989C6.96348 18.0541 6.37792 17.7651 5.81971 17.4357C5.77502 17.4098 5.77139 17.3458 5.81367 17.3115C5.93448 17.2166 6.05286 17.1189 6.16763 17.0187C6.18333 17.0048 6.20507 17.0012 6.2238 17.0102C9.65487 18.6657 13.4616 18.6657 16.867 17.0102C16.8857 17.0006 16.9075 17.0048 16.9232 17.0187C17.0392 17.1195 17.1576 17.2172 17.2796 17.3115C17.3219 17.3458 17.3183 17.4086 17.2736 17.4357C16.7142 17.7645 16.1287 18.0535 15.5119 18.2989C15.4805 18.3116 15.466 18.346 15.4805 18.3754C15.8102 19.0396 16.1891 19.6706 16.6083 20.2638C16.6252 20.2818 16.6506 20.2872 16.674 20.2796C18.428 19.7067 20.2084 18.8344 22.0454 17.3986C22.0671 17.3823 22.0816 17.3582 22.084 17.3323C22.5273 12.636 21.3651 8.35821 18.91 4.3739C18.9051 4.36122 18.8979 4.35035 18.8943 4.34383ZM7.67451 14.1504C6.65787 14.1504 5.81971 13.1558 5.81971 11.9366C5.81971 10.7175 6.63371 9.72288 7.67451 9.72288C8.72753 9.72288 9.55375 10.7296 9.52959 11.9366C9.52959 13.1558 8.71545 14.1504 7.67451 14.1504ZM15.426 14.1504C14.4094 14.1504 13.5712 13.1558 13.5712 11.9366C13.5712 10.7175 14.3852 9.72288 15.426 9.72288C16.479 9.72288 17.3052 10.7296 17.281 11.9366C17.281 13.1558 16.467 14.1504 15.426 14.1504Z" />
    </svg>
);

const XIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
        <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
    </svg>
);

/** 設定頁五個區塊（id 供 /settings 左側導覽跳轉） */
export const SETTINGS_SECTION_IDS = ['account', 'appearance', 'playback', 'data', 'about'] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

// 區塊：標題＋一張卡片，卡片裡一列一列用細線分隔
function Block({ id, title, children, padded }: { id: SettingsSectionId; title: string; children: ReactNode; padded?: boolean }) {
    return (
        <section id={id} aria-labelledby={`settings-${id}`} className="flex flex-col gap-3 scroll-mt-6">
            <h2 id={`settings-${id}`} className="text-lg font-medium text-foreground">{title}</h2>
            <div className={cn('rounded-2xl border border-border bg-card', padded ? 'p-5' : 'divide-y divide-border')}>
                {children}
            </div>
        </section>
    );
}

// 一列設定：左 label(+ 說明),右控制項;窄螢幕控制項換行到下方
function Row({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 min-h-16 px-5 py-3">
            <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm text-foreground">{label}</div>
                {desc && <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>}
            </div>
            <div className="shrink-0">{children}</div>
        </div>
    );
}

// 分段切換鈕(主題、動態島樣式/大小/停靠邊共用)
function SegmentedControl<T extends string>({
    value,
    options,
    onChange,
    label,
}: {
    value: T;
    options: { id: T; label: string; Icon?: ComponentType<{ className?: string }> }[];
    onChange: (id: T) => void;
    label: string;
}) {
    return (
        <div role="group" aria-label={label} className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-lg border border-border bg-background">
            {options.map(({ id, label: optLabel, Icon }) => (
                <button
                    key={id}
                    type="button"
                    onClick={() => onChange(id)}
                    aria-pressed={value === id}
                    className={cn(
                        'inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[13px] transition-colors',
                        value === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {Icon && <Icon className="size-4" />}
                    {optLabel}
                </button>
            ))}
        </div>
    );
}

// 「清除所有資料」(隱私權政策承諾的一鍵刪除):確認後清 localStorage + IndexedDB 備份,重新載入
function ClearAllDataRow() {
    const { t } = useTranslation(['common', 'favorites']);
    const [open, setOpen] = useState(false);
    const [clearing, setClearing] = useState(false);

    const handleConfirm = async (e: React.MouseEvent) => {
        e.preventDefault(); // 清除完成前不要讓 AlertDialogAction 關閉對話框
        setClearing(true);
        logEvent('FavoritesSettings', 'clear_all_data');
        try {
            const { clearAllSiteData } = await import('../../utils/clearAllData');
            await clearAllSiteData();
        } finally {
            window.location.reload();
        }
    };

    return (
        <Row label={t('favorites:settings.clear_all_data')} desc={t('favorites:settings.clear_all_data_desc')}>
            <AlertDialog open={open} onOpenChange={(v) => { if (!clearing) setOpen(v); }}>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOpen(true)}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                    {t('favorites:settings.clear_all_data_button')}
                </Button>
                <AlertDialogContent className="bg-card border-border text-foreground">
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('favorites:settings.clear_all_data_confirm_title')}</AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground">
                            {t('favorites:settings.clear_all_data_confirm_desc')}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={clearing}>{t('common:common.cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirm}
                            disabled={clearing}
                            className="bg-destructive hover:bg-destructive/90 text-white"
                        >
                            {t('favorites:settings.clear_all_data_button')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Row>
    );
}

// 資料與備份：下載/匯入一列、換帳號前的備份各一列（只加不刪地併回）
/** 分析與廣告 Cookie 的同意：跟 Cookie 橫幅同一份設定，隨時可改 */
function CookieRow() {
    const { t } = useTranslation('common');
    const [on, setOn] = useState(isTrackingEnabled);
    useEffect(() => {
        const sync = () => setOn(isTrackingEnabled());
        window.addEventListener(CONSENT_CHANGE_EVENT, sync);
        return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
    }, []);
    return (
        <Row label={t('cookie.settings_label')} desc={t('cookie.settings_desc')}>
            <Switch
                aria-label={t('cookie.settings_label')}
                checked={on}
                onCheckedChange={(v: boolean) => { setTrackingConsent(v); if (v) loadAdSense(); }}
            />
        </Row>
    );
}

function BackupRows() {
    const { t } = useTranslation(['favorites', 'common']);
    const { isProcessing, switchBackups, handleMergeSwitchBackup, handleExportJSON, handleImportJSON } = useBackupActions({
        onSuccess: (m) => toast.success(m),
        onError: (m) => toast.error(m),
    });
    return (
        <>
            <Row label={t('favorites:settingsPage.backup_file')} desc={t('favorites:settingsPage.backup_desc')}>
                <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={handleExportJSON}>{t('favorites:export')}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleImportJSON} disabled={isProcessing}>
                        {isProcessing ? t('favorites:backup.processing') : t('favorites:import')}
                    </Button>
                </div>
            </Row>
            {switchBackups.map(b => (
                <Row
                    key={b.key}
                    label={t('favorites:backup.switch_title')}
                    desc={`${new Date(b.savedAt).toLocaleString()} · ${t('favorites:backup.switch_count', { count: b.favoritesCount })}`}
                >
                    <Button type="button" variant="outline" size="sm" onClick={() => handleMergeSwitchBackup(b)}>
                        {t('favorites:backup.switch_merge')}
                    </Button>
                </Row>
            ))}
        </>
    );
}

/**
 * 全域設定的五個區塊。page＝/settings 獨立頁（文件捲動）；modal＝畫布上收藏管理視窗的設定分頁
 * （自己捲動，頂端附「在獨立頁面開啟」：同分頁切過去，會離開畫布）
 */
export function SettingsSections({ variant }: { variant: 'modal' | 'page' }) {
    const { t, i18n } = useTranslation(['common', 'favorites']);

    const theme = useUIStore(s => s.theme);
    const setTheme = useUIStore(s => s.setTheme);
    const islandStyle = useUIStore(s => s.islandStyle);
    const setIslandStyle = useUIStore(s => s.setIslandStyle);
    const islandEdgeSize = useUIStore(s => s.islandEdgeSize);
    const setIslandEdgeSize = useUIStore(s => s.setIslandEdgeSize);
    const islandEdgeSide = useUIStore(s => s.islandEdgeSide);
    const setIslandEdgeSide = useUIStore(s => s.setIslandEdgeSide);
    const autoMuteNewStream = useUIStore(s => s.autoMuteNewStream);
    const setAutoMuteNewStream = useUIStore(s => s.setAutoMuteNewStream);
    const youtubeRiskWarning = useUIStore(s => s.youtubeRiskWarning);
    const setYoutubeRiskWarning = useUIStore(s => s.setYoutubeRiskWarning);
    const bgLiveDetect = useUIStore(s => s.bgLiveDetect);
    const setBgLiveDetect = useUIStore(s => s.setBgLiveDetect);
    const closeWindowMode = useUIStore(s => s.closeWindowMode);
    const setCloseWindowMode = useUIStore(s => s.setCloseWindowMode);

    // 意見回饋:在收藏管理視窗裡先關掉它,避免兩個 modal 疊在一起
    const openModal = useUIStore(s => s.openModal);
    const closeModal = useUIStore(s => s.closeModal);
    const handleFeedbackClick = () => {
        logEvent('FavoritesSettings', 'click_social', 'feedback');
        closeModal('favorites');
        openModal('feedback');
    };

    const linkBtnClass = 'inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted transition-colors text-[13px] text-foreground';

    // 社群外連(event 為 GA label,沿用既有值避免事件斷層)
    const socialLinks = [
        { key: 'github', url: GITHUB_REPO_URL, Icon: Github, label: 'GitHub', event: 'github' },
        { key: 'discord', url: DISCORD_URL, Icon: DiscordIcon, label: 'Discord', event: 'discord' },
        { key: 'x', url: X_URL, Icon: XIcon, label: 'X (Twitter)', event: 'twitter' },
        { key: 'coffee', url: COFFEE_URL, Icon: Coffee, label: t('favorites:settings.sponsor'), event: 'coffee' },
        { key: 'patreon', url: PATREON_URL, Icon: HeartHandshake, label: 'Patreon', event: 'patreon' },
    ];

    const themeOptions = [
        { id: 'light' as const, Icon: Sun, label: t('favorites:theme_light') },
        { id: 'dark' as const, Icon: Moon, label: t('favorites:theme_dark') },
        { id: 'system' as const, Icon: Monitor, label: t('favorites:theme_system') },
    ];
    const islandStyleOptions = [
        { id: 'original' as const, label: t('favorites:island_style_original') },
        { id: 'edgeDock' as const, label: t('favorites:island_style_edge_dock') },
        { id: 'room' as const, label: t('favorites:island_style_room') },
    ];
    const changeIslandStyle = (next: IslandStyle) => {
        if (next !== islandStyle) track.canvasShellSwitch(islandStyle, next, 'settings');
        if (islandStyle === 'room' && next !== 'room') leaveRoomLayout();
        setIslandStyle(next);
        if (next !== islandStyle && next === 'room') applyRoomLayout();
    };
    const islandSizeOptions = [
        { id: 'sm' as const, label: t('favorites:island_size_sm') },
        { id: 'md' as const, label: t('favorites:island_size_md') },
        { id: 'lg' as const, label: t('favorites:island_size_lg') },
    ];
    const islandSideOptions = [
        { id: 'left' as const, label: t('favorites:island_side_left') },
        { id: 'right' as const, label: t('favorites:island_side_right') },
    ];

    const body = (
        <div className="flex flex-col gap-10">
            <Block id="account" title={t('favorites:settingsPage.nav_account')} padded>
                <AccountSection />
            </Block>

            <Block id="appearance" title={t('favorites:settingsPage.nav_appearance')}>
                <Row label={t('favorites:theme')}>
                    <SegmentedControl label={t('favorites:theme')} value={theme} options={themeOptions} onChange={setTheme} />
                </Row>
                <Row label={t('favorites:island_style')} desc={t('favorites:island_style_desc')}>
                    <SegmentedControl label={t('favorites:island_style')} value={islandStyle} options={islandStyleOptions} onChange={changeIslandStyle} />
                </Row>
                {islandStyle === 'edgeDock' && (
                    <>
                        <Row label={t('favorites:island_size')}>
                            <SegmentedControl label={t('favorites:island_size')} value={islandEdgeSize} options={islandSizeOptions} onChange={setIslandEdgeSize} />
                        </Row>
                        <Row label={t('favorites:island_side')}>
                            <SegmentedControl label={t('favorites:island_side')} value={islandEdgeSide} options={islandSideOptions} onChange={setIslandEdgeSide} />
                        </Row>
                    </>
                )}
                <Row label={t('favorites:language')}>
                    <Select value={i18n.language} onValueChange={switchLanguage}>
                        <SelectTrigger className="w-40" aria-label={t('favorites:language')}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="zh-TW" {...languageItemHandlers('zh-TW')}>繁體中文</SelectItem>
                            <SelectItem value="zh-CN" {...languageItemHandlers('zh-CN')}>简体中文</SelectItem>
                            <SelectItem value="en" {...languageItemHandlers('en')}>English</SelectItem>
                            <SelectItem value="ja" {...languageItemHandlers('ja')}>日本語</SelectItem>
                            <SelectItem value="ko" {...languageItemHandlers('ko')}>한국어</SelectItem>
                        </SelectContent>
                    </Select>
                </Row>
            </Block>

            <Block id="playback" title={t('favorites:settingsPage.nav_playback')}>
                <Row label={t('favorites:auto_mute_new')} desc={t('favorites:auto_mute_new_desc')}>
                    <Switch aria-label={t('favorites:auto_mute_new')} checked={autoMuteNewStream} onCheckedChange={setAutoMuteNewStream} />
                </Row>
                <Row label={t('favorites:yt_risk_warn')} desc={t('favorites:yt_risk_warn_desc')}>
                    <Switch aria-label={t('favorites:yt_risk_warn')} checked={youtubeRiskWarning} onCheckedChange={setYoutubeRiskWarning} />
                </Row>
                <Row label={t('favorites:bg_live_detect')} desc={t('favorites:bg_live_detect_desc')}>
                    <Switch aria-label={t('favorites:bg_live_detect')} checked={bgLiveDetect} onCheckedChange={setBgLiveDetect} />
                </Row>
                <Row label={t('favorites:settings.close_window_mode')} desc={t('favorites:settings.close_window_mode_desc')}>
                    <Select value={closeWindowMode} onValueChange={(val: 'remove' | 'empty') => setCloseWindowMode(val)}>
                        <SelectTrigger className="w-40" aria-label={t('favorites:settings.close_window_mode')}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="remove">{t('favorites:settings.mode_remove')}</SelectItem>
                            <SelectItem value="empty">{t('favorites:settings.mode_empty')}</SelectItem>
                        </SelectContent>
                    </Select>
                </Row>
            </Block>

            <Block id="data" title={t('favorites:settingsPage.nav_data')}>
                <CookieRow />
                <BackupRows />
                <ClearAllDataRow />
            </Block>

            <Block id="about" title={t('favorites:settingsPage.nav_about')}>
                <Row label={t('favorites:settingsPage.version')}>
                    <span className="font-mono text-[13px] tabular-nums text-muted-foreground">v{__APP_VERSION__}</span>
                </Row>
                <div className="px-5 py-4 space-y-3">
                    <p className="text-sm text-muted-foreground leading-relaxed">{t('favorites:settings.about_desc')}</p>
                    <div className="flex flex-wrap gap-2">
                        {socialLinks.map(({ key, url, Icon, label, event }) => (
                            <a
                                key={key}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => logEvent('FavoritesSettings', 'click_social', event)}
                                className={linkBtnClass}
                            >
                                <Icon className="size-4 text-muted-foreground" />
                                <span>{label}</span>
                            </a>
                        ))}
                        <button type="button" onClick={handleFeedbackClick} className={linkBtnClass}>
                            <MessageSquare className="size-4 text-muted-foreground" />
                            <span>{t('favorites:settings.feedback')}</span>
                        </button>
                    </div>
                </div>
            </Block>
        </div>
    );

    if (variant === 'page') return body;

    return (
        <ScrollArea className="flex-1 h-full">
            <div className="flex flex-col gap-6 max-w-2xl mx-auto w-full py-4 px-2 pr-4">
                <div className="flex items-center justify-between gap-4 px-1">
                    <h2 className="text-xl font-medium text-foreground">{t('favorites:settings')}</h2>
                    {/* 同分頁切過去（串流留在記憶體，回畫布會接著播）；不開新分頁：兩個分頁會互相覆寫收藏、版面與設定 */}
                    <RouteLink
                        to="settings"
                        onClick={() => closeModal('favorites')}
                        title={t('favorites:settingsPage.open_page_hint')}
                        className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
                    >
                        {t('favorites:settingsPage.open_page')}
                        <ArrowUpRight className="size-3.5" />
                    </RouteLink>
                </div>
                {body}
            </div>
        </ScrollArea>
    );
}
