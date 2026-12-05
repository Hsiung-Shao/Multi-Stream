import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Switch } from '../../components/ui/switch';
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
import { CONSENT_CHANGE_EVENT, isTrackingEnabled, logEvent, setTrackingConsent } from '../../utils/analytics';
import { loadAdSense } from '../../utils/adsense';
import { useFavorites } from '../../hooks/useFavorites';
import { useBackupActions } from '../favorites/components/BackupSection';
import { BatchImportSection } from '../favorites/components/BatchImportSection';
import { TwitchImportPanel } from '../favorites/components/TwitchImportPanel';
import { Card, Group, Row, SegmentedControl } from './settingsUi';
import type { ImportSource } from './settingsCategories';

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

/** 「清除所有資料」（隱私權政策承諾的一鍵刪除）：確認後清 localStorage + IndexedDB 備份，重新載入 */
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
                <AlertDialogContent className="border-border bg-card text-foreground">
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
                            className="bg-destructive text-white hover:bg-destructive/90"
                        >
                            {t('favorites:settings.clear_all_data_button')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Row>
    );
}

interface DataPaneProps {
    source: ImportSource;
    onSource: (source: ImportSource) => void;
    onImported?: () => void;
    autoLoadFollows: boolean;
}

/** 匯入與備份：匯入收藏（三種來源擇一）、匯出與還原、這台裝置的資料 */
export function DataPane({ source, onSource, onImported, autoLoadFollows }: DataPaneProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const { categories } = useFavorites();
    const { isProcessing, switchBackups, handleMergeSwitchBackup, handleExportJSON, handleImportJSON } = useBackupActions({
        onSuccess: (m) => toast.success(m),
        onError: (m) => toast.error(m),
    });

    return (
        <div className="flex flex-col gap-6">
            <Group title={t('favorites:io.import_title')}>
                <div className="mb-1">
                    <SegmentedControl
                        label={t('favorites:io.source')}
                        value={source}
                        onChange={onSource}
                        options={[
                            { id: 'twitch', label: t('favorites:io.src_twitch') },
                            { id: 'url', label: t('favorites:io.src_url') },
                            { id: 'file', label: t('favorites:io.src_file') },
                        ]}
                    />
                </div>
                {source === 'twitch' && <TwitchImportPanel autoLoad={autoLoadFollows} onImported={onImported} />}
                {source === 'url' && (
                    <BatchImportSection
                        categories={categories}
                        onSuccess={() => {
                            toast.success(t('favorites:batchImportDone'));
                            onImported?.();
                        }}
                    />
                )}
                {source === 'file' && (
                    <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-4">
                        <p className="text-sm text-foreground">{t('favorites:backup.import_desc')}</p>
                        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[13px] leading-relaxed text-foreground">
                            {t('favorites:backup.import_warning_detail')}
                        </p>
                        <Button type="button" variant="outline" size="sm" onClick={handleImportJSON} disabled={isProcessing}>
                            {isProcessing ? t('favorites:backup.processing') : t('favorites:backup.select_file')}
                        </Button>
                    </div>
                )}
            </Group>

            <Group title={t('favorites:io.export_title')}>
                <Card>
                    <Row label={t('favorites:export')} desc={t('favorites:backup.export_desc')}>
                        <Button type="button" variant="outline" size="sm" onClick={handleExportJSON}>{t('favorites:export')}</Button>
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
                </Card>
            </Group>

            <Group title={t('favorites:io.device_title')}>
                <Card>
                    <CookieRow />
                    <ClearAllDataRow />
                </Card>
            </Group>
        </div>
    );
}
