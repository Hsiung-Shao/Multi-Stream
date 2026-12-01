/** 換帳號「改用雲端收藏」前存下的本機備份（backup_cloud_switch_<時間>）：列出與只加不刪地併回 */
import type { SyncData } from './merge';

export const SWITCH_BACKUP_PREFIX = 'backup_cloud_switch_';

export interface CloudSwitchBackup { key: string; savedAt: number; data: SyncData; favoritesCount: number }

const isList = (v: unknown): v is unknown[] => Array.isArray(v);

/** 新到舊；JSON 壞掉或格式不對的略過 */
export function listCloudSwitchBackups(): CloudSwitchBackup[] {
    const out: CloudSwitchBackup[] = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(SWITCH_BACKUP_PREFIX)) continue;
        const savedAt = Number(key.slice(SWITCH_BACKUP_PREFIX.length));
        try {
            const raw = JSON.parse(localStorage.getItem(key) ?? '');
            if (!Number.isFinite(savedAt) || !raw || !isList(raw.favorites)) continue;
            const data: SyncData = {
                favorites: raw.favorites,
                categories: isList(raw.categories) ? raw.categories : [],
                tags: isList(raw.tags) ? raw.tags : [],
            };
            out.push({ key, savedAt, data, favoritesCount: data.favorites.length });
        } catch { /* 壞掉的備份略過 */ }
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
}

function addMissing<T extends { id: string }>(local: T[], backup: T[]): { list: T[]; added: number } {
    const have = new Set(local.map(x => x.id));
    const extra = backup.filter(x => x && typeof x.id === 'string' && !have.has(x.id));
    return { list: [...local, ...extra], added: extra.length };
}

/** 依 id 只加不刪：本機已有的（同 id）保留本機版本 */
export function mergeBackupInto(local: SyncData, backup: SyncData) {
    const f = addMissing(local.favorites, backup.favorites);
    const c = addMissing(local.categories, backup.categories);
    const t = addMissing(local.tags, backup.tags);
    return {
        result: { favorites: f.list, categories: c.list, tags: t.list } as SyncData,
        added: { favorites: f.added, categories: c.added, tags: t.added },
    };
}
