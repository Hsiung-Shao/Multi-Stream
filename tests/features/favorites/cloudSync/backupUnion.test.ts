// 換帳號備份併回 × 匯入前清快照（R1–R5，只依介面規格撰寫）：只 mock remote，合併邏輯用真的
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FavoriteCategory, FavoriteStream, Tag } from '../../../../src/features/favorites/types';
import type { SyncData } from '../../../../src/features/favorites/cloudSync/merge';

vi.mock('../../../../src/features/favorites/cloudSync/remote', () => ({
    fetchAll: vi.fn(),
    applyChanges: vi.fn(),
    needsMfa: vi.fn(),
    verifyMfa: vi.fn(),
}));

import { fetchAll, applyChanges, needsMfa } from '../../../../src/features/favorites/cloudSync/remote';
import * as engine from '../../../../src/features/favorites/cloudSync/syncEngine';
import { syncNow, notifyLocalChange, useSyncStatus } from '../../../../src/features/favorites/cloudSync/syncEngine';
import { useAuthStore } from '../../../../src/features/auth/authStore';

// switchBackups.ts 還不存在：延後到各測試內才載入，讓 R1/R2 不因整檔 import 失敗而連坐
const loadBackups = () => import(/* @vite-ignore */ ['../../../../src/features/favorites/cloudSync', 'switchBackups'].join('/')) as Promise<{
    listCloudSwitchBackups: () => { key: string; savedAt: number; data: SyncData; favoritesCount: number }[];
    mergeBackupInto: (local: SyncData, backup: SyncData) => { result: SyncData; added: { favorites: number; categories: number; tags: number } };
}>;
const forget = () => (engine as unknown as { forgetSyncSnapshots: () => void }).forgetSyncSnapshots();

const fav = (id: string, name = `name-${id}`): FavoriteStream => ({
    id, url: `https://twitch.tv/${id}`, name, platform: 'twitch', channelId: id,
    videoId: null, categoryId: null, tagIds: [], addedAt: '2026-01-01T00:00:00.000Z',
});
const cat = (id: string, name = `cat-${id}`): FavoriteCategory => ({ id, name, createdAt: '2026-01-01T00:00:00.000Z' });
const tag = (id: string, name = `tag-${id}`): Tag => ({ id, name, color: '#fff', order: 0 });
const empty: SyncData = { favorites: [], categories: [], tags: [] };
const SNAP = 'ms_cloud_sync:u1';

const login = () => useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'U', providers: [] } });
const setLocal = (d: SyncData) => {
    localStorage.setItem('favoriteStreams', JSON.stringify(d.favorites));
    localStorage.setItem('favoriteCategories', JSON.stringify(d.categories));
    localStorage.setItem('preference_tags', JSON.stringify(d.tags));
};
const readIds = (key: string) => (JSON.parse(localStorage.getItem(key) ?? '[]') as { id: string }[]).map(x => x.id).sort();
const ids = (xs: { id: string }[]) => xs.map(x => x.id).sort();

beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAll).mockReset();
    vi.mocked(applyChanges).mockReset();
    vi.mocked(applyChanges).mockResolvedValue(true);
    vi.mocked(needsMfa).mockReset();
    vi.mocked(needsMfa).mockResolvedValue(false);
    useSyncStatus.setState({ state: 'idle' });
});
afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    useAuthStore.setState({ status: 'anon', user: null });
    useSyncStatus.setState({ state: 'idle' });
    localStorage.clear();
});

describe('匯入前清快照', () => {
    it('R1 登入時匯入舊備份不刪雲端', async () => {
        login();
        const both = { ...empty, favorites: [fav('A'), fav('B')] };
        localStorage.setItem(SNAP, JSON.stringify(both));
        localStorage.setItem('ms_cloud_sync_owner', 'u1');
        vi.mocked(fetchAll).mockResolvedValue(both);

        forget();
        setLocal({ ...empty, favorites: [fav('A')] });
        expect(await syncNow()).toBe(true);

        for (const call of vi.mocked(applyChanges).mock.calls) {
            expect(call[2]).toEqual({ favorites: [], categories: [], tags: [] });
        }
        expect(readIds('favoriteStreams')).toEqual(['A', 'B']);
    });

    it('R2 匯入前清掉所有帳號的同步快照', () => {
        localStorage.setItem('ms_cloud_sync:u1', '{}');
        localStorage.setItem('ms_cloud_sync:u2', '{}');
        localStorage.setItem('ms_cloud_sync_owner', 'u1');

        forget();

        expect(localStorage.getItem('ms_cloud_sync:u1')).toBeNull();
        expect(localStorage.getItem('ms_cloud_sync:u2')).toBeNull();
        expect(localStorage.getItem('ms_cloud_sync_owner')).toBe('u1');
    });
});

describe('換帳號前的備份', () => {
    it('R3 列出換帳號前的備份（新到舊、略過壞檔）', async () => {
        const { listCloudSwitchBackups } = await loadBackups();
        localStorage.setItem('backup_cloud_switch_1000', JSON.stringify({ ...empty, favorites: [fav('A')] }));
        localStorage.setItem('backup_cloud_switch_2000', JSON.stringify({ ...empty, favorites: [fav('B'), fav('C')] }));
        localStorage.setItem('backup_cloud_switch_3000', '{壞掉的 json');

        const list = listCloudSwitchBackups();

        expect(list.map(b => b.savedAt)).toEqual([2000, 1000]);
        expect(list.map(b => b.favoritesCount)).toEqual([2, 1]);
        expect(list[0].key).toBe('backup_cloud_switch_2000');
        expect(ids(list[0].data.favorites)).toEqual(['B', 'C']);
    });

    it('R4 併入備份只加不刪，同 id 保留本機版本', async () => {
        const { mergeBackupInto } = await loadBackups();
        const local: SyncData = { favorites: [fav('A'), fav('B', '本機B')], categories: [cat('c1', '本機分類')], tags: [tag('t1', '本機標籤')] };
        const backup: SyncData = {
            favorites: [fav('B', '備份B'), fav('C')],
            categories: [cat('c1', '備份分類'), cat('c2')],
            tags: [tag('t1', '備份標籤'), tag('t2')],
        };

        const { result, added } = mergeBackupInto(local, backup);

        expect(ids(result.favorites)).toEqual(['A', 'B', 'C']);
        expect(result.favorites.find(f => f.id === 'B')!.name).toBe('本機B');
        expect(ids(result.categories)).toEqual(['c1', 'c2']);
        expect(result.categories.find(c => c.id === 'c1')!.name).toBe('本機分類');
        expect(ids(result.tags)).toEqual(['t1', 't2']);
        expect(result.tags.find(t => t.id === 't1')!.name).toBe('本機標籤');
        expect(added).toEqual({ favorites: 1, categories: 1, tags: 1 });
    });

    it('R5 併入後同步只推新增、不刪任何東西', async () => {
        const { mergeBackupInto } = await loadBackups();
        login();
        const base = { ...empty, favorites: [fav('A'), fav('B')] };
        localStorage.setItem(SNAP, JSON.stringify(base));
        localStorage.setItem('ms_cloud_sync_owner', 'u1');
        setLocal(base);
        const { result } = mergeBackupInto(base, { ...empty, favorites: [fav('C')] });
        setLocal(result);

        vi.useFakeTimers();
        notifyLocalChange();
        await vi.advanceTimersByTimeAsync(3100);

        expect(applyChanges).toHaveBeenCalledTimes(1);
        const [, upsert, remove] = vi.mocked(applyChanges).mock.calls[0];
        expect(ids(upsert.favorites)).toContain('C');
        expect(remove).toEqual({ favorites: [], categories: [], tags: [] });
    });
});

describe('review 第 1 輪：競態與去重', () => {
    const deferred = <T,>() => { let resolve!: (v: T) => void; const p = new Promise<T>(r => { resolve = r; }); return { p, resolve }; };

    it('R7 同步讀雲端時被清快照，合併改用聯集不刪', async () => {
        login();
        localStorage.setItem('ms_cloud_sync_owner', 'u1');
        localStorage.setItem(SNAP, JSON.stringify({ ...empty, favorites: [fav('A'), fav('B')] }));
        setLocal({ ...empty, favorites: [fav('A'), fav('B')] });
        const remote = deferred<SyncData>();
        vi.mocked(fetchAll).mockReturnValue(remote.p);
        const run = syncNow();
        await Promise.resolve(); await Promise.resolve();
        forget();
        setLocal({ ...empty, favorites: [fav('A')] });
        remote.resolve({ ...empty, favorites: [fav('A'), fav('B')] });
        await run;
        for (const call of vi.mocked(applyChanges).mock.calls) expect(call[2]).toEqual({ favorites: [], categories: [], tags: [] });
        expect(readIds('favoriteStreams')).toEqual(['A', 'B']);
    });

    it('R8 推送進行中被清快照，結束後不把舊快照寫回', async () => {
        login();
        localStorage.setItem('ms_cloud_sync_owner', 'u1');
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(fetchAll).mockResolvedValue({ ...empty, favorites: [fav('A')] });
        const push = deferred<boolean>();
        vi.mocked(applyChanges).mockReturnValue(push.p);
        const run = syncNow();
        await vi.waitFor(() => expect(applyChanges).toHaveBeenCalled());
        forget();
        push.resolve(true);
        await run;
        expect(localStorage.getItem(SNAP)).toBeNull();
    });

    it('R9 併入時同名分類沿用本機的 id', async () => {
        const { mergeBackupInto } = await loadBackups();
        const x = { ...fav('X'), categoryId: 'c9' };
        const { result, added } = mergeBackupInto({ ...empty, categories: [cat('c1', 'VTuber')] }, { ...empty, categories: [cat('c9', 'VTuber')], favorites: [x] });
        expect(ids(result.categories)).toEqual(['c1']);
        expect(result.favorites.find(f => f.id === 'X')?.categoryId).toBe('c1');
        expect(added.categories).toBe(0);
    });

    it('R10 併入時同一個頻道（id 不同）不重複', async () => {
        const { mergeBackupInto } = await loadBackups();
        const local = { ...fav('a1'), channelId: 'kspksp' };
        const backup = { ...fav('b9'), channelId: 'KSPKSP' };
        const { result, added } = mergeBackupInto({ ...empty, favorites: [local] }, { ...empty, favorites: [backup] });
        expect(ids(result.favorites)).toEqual(['a1']);
        expect(added.favorites).toBe(0);
    });
});
