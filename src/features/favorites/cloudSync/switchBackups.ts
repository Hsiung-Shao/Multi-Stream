/** 換帳號「改用雲端收藏」前存下的本機備份（backup_cloud_switch_<時間>）：列出與只加不刪地併回 */
import { identity, type SyncData } from './merge';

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

const valid = <T extends { id: string }>(xs: T[]) => xs.filter(x => x && typeof x.id === 'string');

/**
 * 只加不刪：本機已有的保留本機版本。分類依名稱對到本機既有的（雲端 UNIQUE(user_id, name)，同名兩筆會讓整批同步失敗），
 * 收藏依頻道身分對（各裝置的收藏 id 是隨機的，同一頻道 id 不同）；備份收藏的分類改指到本機那個
 */
export function mergeBackupInto(local: SyncData, backup: SyncData) {
    const catIds = new Set(local.categories.map(c => c.id));
    const catByName = new Map(local.categories.map(c => [c.name, c.id]));
    const catMap = new Map<string, string>();
    const newCats = valid(backup.categories).filter(c => {
        if (catIds.has(c.id)) return false;
        const same = catByName.get(c.name);
        if (same !== undefined) { catMap.set(c.id, same); return false; }
        catByName.set(c.name, c.id);
        return true;
    });
    const tagIds = new Set(local.tags.map(t => t.id));
    const newTags = valid(backup.tags).filter(t => !tagIds.has(t.id));
    const favIds = new Set(local.favorites.map(f => f.id));
    const favKeys = new Set(local.favorites.map(identity));
    const newFavs = valid(backup.favorites).filter(f => {
        if (favIds.has(f.id) || favKeys.has(identity(f))) return false;
        favKeys.add(identity(f));
        return true;
    }).map(f => (f.categoryId && catMap.has(f.categoryId) ? { ...f, categoryId: catMap.get(f.categoryId)! } : f));
    return {
        result: { favorites: [...local.favorites, ...newFavs], categories: [...local.categories, ...newCats], tags: [...local.tags, ...newTags] } as SyncData,
        added: { favorites: newFavs.length, categories: newCats.length, tags: newTags.length },
    };
}
