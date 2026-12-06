import { useTranslation } from 'react-i18next';
import { backupService } from '../../backup/index';
import { sanitizeCustomLayouts } from '../../backup/customLayoutsBackup';
import { sanitizeBackup } from '../../backup/sanitizeBackup';
import { usePlaylistStore } from '../../songs/store/usePlaylistStore';
import { useStreamStore } from '../../../store/useStreamStore';
import { layoutStorage } from '../../../utils/layoutStorage';
import { favoritesService } from '../FavoritesService';
import { tagsService } from '../TagsService';
import { logEvent } from '../../../utils/analytics';
import { useState } from 'react';
import { forgetSyncSnapshots } from '../cloudSync/syncEngine';
import { listCloudSwitchBackups, mergeBackupInto, type CloudSwitchBackup } from '../cloudSync/switchBackups';

const INVALID_FORMAT = 'invalid_format';

/**
 * 套用匯入的備份內容。格式不對就丟錯、什麼都不動；格式對才先丟掉同步快照再寫入：
 * 下一次同步只聯集，備份裡沒有的收藏不會被當成刪除而連雲端一起刪
 */
export async function applyImportedBackup(raw: unknown): Promise<void> {
    const data: any = sanitizeBackup(raw);
    if (!data) {
        throw new Error(INVALID_FORMAT);
    }
    forgetSyncSnapshots();
    // 恢復邏輯與原版 FavoritesManager.tsx (Line 694-716) 一致
    if (data.userSettings) localStorage.setItem('userSettings', JSON.stringify(data.userSettings));
    if (data.favoriteStreams) favoritesService.saveFavorites(data.favoriteStreams);
    if (data.favoriteCategories) favoritesService.saveCategories(data.favoriteCategories);
    if (data.preference_tags) tagsService.saveTags(data.preference_tags);
    if (data.multiStreamLayout) localStorage.setItem('multiStreamLayout', JSON.stringify(data.multiStreamLayout));
    // 舊版備份檔沒有 customLayouts：保留目前的自訂布局，不清空
    const customLayouts = sanitizeCustomLayouts(data.customLayouts);
    if (customLayouts) {
        useStreamStore.setState({ customLayouts });
        await layoutStorage.saveToBackup(customLayouts);
    }
    usePlaylistStore.getState().importPlaylists(data.songPlaylists);
    tagsService.initializeDefaults();
    if (backupService.isEnabled()) await backupService.backup();
}

interface BackupSectionProps {
    onSuccess: (message: string) => void;
    onError: (message: string) => void;
}

/** 備份的三個動作（下載、匯入、併入換帳號前的備份），給設定的「匯入與備份」用 */
export function useBackupActions({ onSuccess, onError }: BackupSectionProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const [isProcessing, setIsProcessing] = useState(false);
    const [switchBackups] = useState<CloudSwitchBackup[]>(() => listCloudSwitchBackups());

    // 換帳號前的本機備份：只加不刪地併回目前收藏（登入中會照常推上雲端）
    const handleMergeSwitchBackup = (b: CloudSwitchBackup) => {
        const local = { favorites: favoritesService.getFavorites(), categories: favoritesService.getCategories(), tags: tagsService.getAllTags() };
        const { result, added } = mergeBackupInto(local, b.data);
        if (added.categories) favoritesService.saveCategories(result.categories);
        if (added.tags) tagsService.saveTags(result.tags);
        if (added.favorites) favoritesService.saveFavorites(result.favorites);
        logEvent('Favorites', 'merge_switch_backup');
        onSuccess(t('backup.switch_merged', { count: added.favorites }));
    };

    const handleExportJSON = () => {
        try {
            // 自訂布局存在 zustand 的 stream-storage（不在 getAllData 讀的那幾個 localStorage key），另外補進檔案
            const data = { ...backupService.getAllData(), customLayouts: useStreamStore.getState().customLayouts };
            const jsonStr = JSON.stringify(data, null, 2);
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `multistream-backup-${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            logEvent('Favorites', 'export_json');
            onSuccess(t('backup.export_success'));
        } catch (error) {
            onError(t('backup.export_error', { error: error instanceof Error ? error.message : t('backup.unknown_error') }));
        }
    };

    const handleImportJSON = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;

            setIsProcessing(true);
            try {
                const text = await file.text();
                const data = JSON.parse(text);
                await applyImportedBackup(data);

                logEvent('Favorites', 'import_json', 'file_upload');
                onSuccess(t('backup.import_success'));
                setTimeout(() => window.location.reload(), 1000); // 重新啟動以載入全新數據庫
            } catch (error) {
                const msg = error instanceof Error ? (error.message === INVALID_FORMAT ? t('backup.invalid_format') : error.message) : t('backup.unknown_error');
                onError(t('backup.import_error', { error: msg }));
            } finally {
                setIsProcessing(false);
            }
        };
        input.click();
    };

    return { isProcessing, switchBackups, handleMergeSwitchBackup, handleExportJSON, handleImportJSON };
}
