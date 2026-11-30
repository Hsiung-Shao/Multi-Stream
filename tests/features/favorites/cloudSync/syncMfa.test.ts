// 收藏雲端同步 × 2FA（M1–M5，只依介面規格撰寫）：只 mock remote，合併邏輯用真的
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FavoriteStream } from '../../../../src/features/favorites/types';
import type { SyncData } from '../../../../src/features/favorites/cloudSync/merge';

vi.mock('../../../../src/features/favorites/cloudSync/remote', () => ({
    fetchAll: vi.fn(),
    applyChanges: vi.fn(),
    needsMfa: vi.fn(),
    verifyMfa: vi.fn(),
}));

import { fetchAll, applyChanges, needsMfa, verifyMfa } from '../../../../src/features/favorites/cloudSync/remote';
import { syncNow, notifyLocalChange, useSyncStatus, verifyMfaAndSync } from '../../../../src/features/favorites/cloudSync/syncEngine';
import { useAuthStore } from '../../../../src/features/auth/authStore';

const fav = (id: string): FavoriteStream => ({
    id, url: `https://twitch.tv/${id}`, name: `name-${id}`, platform: 'twitch', channelId: id,
    videoId: null, categoryId: null, tagIds: [], addedAt: '2026-01-01T00:00:00.000Z',
});
const empty: SyncData = { favorites: [], categories: [], tags: [] };
const SNAP = 'ms_cloud_sync:u1';

const login = () => useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'U', providers: [] } });
const setLocal = (d: SyncData) => {
    localStorage.setItem('favoriteStreams', JSON.stringify(d.favorites));
    localStorage.setItem('favoriteCategories', JSON.stringify(d.categories));
    localStorage.setItem('preference_tags', JSON.stringify(d.tags));
};
const readIds = (key: string) => (JSON.parse(localStorage.getItem(key) ?? '[]') as { id: string }[]).map(x => x.id).sort();
const status = () => useSyncStatus.getState().state as string;

beforeEach(() => {
    localStorage.clear();
    vi.mocked(fetchAll).mockReset();
    vi.mocked(applyChanges).mockReset();
    vi.mocked(applyChanges).mockResolvedValue(true);
    vi.mocked(needsMfa).mockReset();
    vi.mocked(needsMfa).mockResolvedValue(false);
    vi.mocked(verifyMfa).mockReset();
    useSyncStatus.setState({ state: 'idle' });
});
afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    useAuthStore.setState({ status: 'anon', user: null });
    useSyncStatus.setState({ state: 'idle' });
    localStorage.clear();
});

describe('syncEngine × 2FA', () => {
    it('M1 需要 2FA 時不讀寫雲端並標記 needs_mfa', async () => {
        login();
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(true);

        expect(await syncNow()).toBe(false);

        expect(fetchAll).not.toHaveBeenCalled();
        expect(applyChanges).not.toHaveBeenCalled();
        expect(status()).toBe('needs_mfa');
        expect(readIds('favoriteStreams')).toEqual(['A']);
    });

    it('M7 查不出要不要 2FA 時不讀雲端、標記失敗', async () => {
        login();
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(null);

        expect(await syncNow()).toBe(false);

        expect(fetchAll).not.toHaveBeenCalled();
        expect(applyChanges).not.toHaveBeenCalled();
        expect(status()).toBe('error');
        expect(readIds('favoriteStreams')).toEqual(['A']);
    });

    it('M2 不需要 2FA 照舊同步', async () => {
        login();
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(false);
        vi.mocked(fetchAll).mockResolvedValue({ ...empty, favorites: [fav('B')] });

        expect(await syncNow()).toBe(true);

        expect(readIds('favoriteStreams')).toEqual(['A', 'B']);
        expect(applyChanges).toHaveBeenCalledTimes(1);
        expect(status()).toBe('ok');
    });

    it('M3 驗證成功後立即同步', async () => {
        login();
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(true);
        await syncNow();
        expect(status()).toBe('needs_mfa');

        vi.mocked(verifyMfa).mockResolvedValue(true);
        vi.mocked(needsMfa).mockResolvedValue(false);
        vi.mocked(fetchAll).mockResolvedValue({ ...empty, favorites: [fav('B')] });

        expect(await verifyMfaAndSync('123456')).toBe(true);

        expect(verifyMfa).toHaveBeenCalledWith('123456');
        expect(fetchAll).toHaveBeenCalledTimes(1);
        expect(readIds('favoriteStreams')).toEqual(['A', 'B']);
        expect(status()).toBe('ok');
    });

    it('M4 驗證失敗不同步', async () => {
        login();
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(true);
        await syncNow();

        vi.mocked(verifyMfa).mockResolvedValue(false);

        expect(await verifyMfaAndSync('000000')).toBe(false);

        expect(verifyMfa).toHaveBeenCalledWith('000000');
        expect(fetchAll).not.toHaveBeenCalled();
        expect(status()).toBe('needs_mfa');
    });

    it('M8 同步失敗後的本機改動改走完整同步、重新判斷 2FA', async () => {
        login();
        localStorage.setItem(SNAP, JSON.stringify({ ...empty, favorites: [fav('A'), fav('B')] }));
        setLocal({ ...empty, favorites: [fav('A'), fav('B')] });
        vi.mocked(needsMfa).mockResolvedValue(null);
        await syncNow();
        expect(status()).toBe('error');

        vi.mocked(needsMfa).mockResolvedValue(true);
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.useFakeTimers();
        notifyLocalChange();
        await vi.advanceTimersByTimeAsync(3100);

        expect(applyChanges).not.toHaveBeenCalled();
        expect(status()).toBe('needs_mfa');
    });

    it('M9 同步失敗後本機沒有實質改動時不重新下載', async () => {
        login();
        localStorage.setItem(SNAP, JSON.stringify({ ...empty, favorites: [fav('A')] }));
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(null);
        await syncNow();
        expect(status()).toBe('error');
        vi.mocked(fetchAll).mockClear();
        vi.mocked(needsMfa).mockClear();

        vi.useFakeTimers();
        notifyLocalChange();
        await vi.advanceTimersByTimeAsync(3100);

        expect(needsMfa).not.toHaveBeenCalled();
        expect(fetchAll).not.toHaveBeenCalled();
        expect(applyChanges).not.toHaveBeenCalled();
    });

    it('M5 needs_mfa 時本機改動不推', async () => {
        login();
        localStorage.setItem(SNAP, JSON.stringify({ ...empty, favorites: [fav('A')] }));
        setLocal({ ...empty, favorites: [fav('A')] });
        vi.mocked(needsMfa).mockResolvedValue(true);
        await syncNow();
        expect(status()).toBe('needs_mfa');

        setLocal({ ...empty, favorites: [fav('A'), fav('N')] });
        vi.useFakeTimers();
        notifyLocalChange();
        await vi.advanceTimersByTimeAsync(3100);

        expect(applyChanges).not.toHaveBeenCalled();
    });
});
