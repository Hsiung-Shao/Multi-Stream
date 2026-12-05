import { useTranslation } from 'react-i18next';
import { Github, Coffee, HeartHandshake, MessageSquare } from 'lucide-react';
import { useUIStore } from '../../store/useUIStore';
import { logEvent } from '../../utils/analytics';
import { GITHUB_REPO_URL, DISCORD_URL, X_URL, COFFEE_URL, PATREON_URL } from '../../config/links';
import { VersionHistorySection } from '../favorites/components/VersionHistorySection';
import { Card, Row } from './settingsUi';

// 品牌 icon（lucide 無 Discord / X 品牌標誌，沿用收藏管理舊版自繪 SVG）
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

const LINK_CLASS = 'inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-3 text-[13px] text-foreground transition-colors hover:bg-muted';

/** 關於：版本、說明、社群與贊助連結、版本紀錄 */
export function AboutPane() {
    const { t } = useTranslation('favorites');
    const openModal = useUIStore(s => s.openModal);
    const closeModal = useUIStore(s => s.closeModal);

    // 意見回饋：在收藏管理視窗裡先關掉它，避免兩個 modal 疊在一起
    const handleFeedbackClick = () => {
        logEvent('FavoritesSettings', 'click_social', 'feedback');
        closeModal('favorites');
        openModal('feedback');
    };

    // 社群外連（event 為 GA label，沿用既有值避免事件斷層）
    const socialLinks = [
        { key: 'github', url: GITHUB_REPO_URL, Icon: Github, label: 'GitHub', event: 'github' },
        { key: 'discord', url: DISCORD_URL, Icon: DiscordIcon, label: 'Discord', event: 'discord' },
        { key: 'x', url: X_URL, Icon: XIcon, label: 'X (Twitter)', event: 'twitter' },
        { key: 'coffee', url: COFFEE_URL, Icon: Coffee, label: t('settings.sponsor'), event: 'coffee' },
        { key: 'patreon', url: PATREON_URL, Icon: HeartHandshake, label: 'Patreon', event: 'patreon' },
    ];

    return (
        <div className="flex flex-col gap-6">
            <Card>
                <Row label={t('settingsPage.version')}>
                    <span className="text-[13px] tabular-nums text-muted-foreground">v{__APP_VERSION__}</span>
                </Row>
                <div className="space-y-3 p-4">
                    <p className="text-sm leading-relaxed text-muted-foreground">{t('settings.about_desc')}</p>
                    <div className="flex flex-wrap gap-2">
                        {socialLinks.map(({ key, url, Icon, label, event }) => (
                            <a
                                key={key}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => logEvent('FavoritesSettings', 'click_social', event)}
                                className={LINK_CLASS}
                            >
                                <Icon className="size-4 text-muted-foreground" />
                                <span>{label}</span>
                            </a>
                        ))}
                        <button type="button" onClick={handleFeedbackClick} className={LINK_CLASS}>
                            <MessageSquare className="size-4 text-muted-foreground" />
                            <span>{t('settings.feedback')}</span>
                        </button>
                    </div>
                </div>
            </Card>
            <VersionHistorySection />
        </div>
    );
}
