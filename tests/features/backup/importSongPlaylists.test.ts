// 從檔案匯入備份要把歌單帶回來；歌單只存在本機，所以併入而不是整份換掉
import { describe, it, expect, beforeEach } from 'vitest';
import { applyImportedBackup } from '../../../src/features/favorites/components/BackupSection';
import { usePlaylistStore, type Playlist } from '../../../src/features/songs/store/usePlaylistStore';

const list = (id: string, updatedAt: number, codes = ['abcd1234']): Playlist => ({ id, name: id, codes, createdAt: 1, updatedAt });
const stored = (playlists: unknown) => JSON.stringify({ state: { playlists }, version: 1 });
const importFile = (songPlaylists?: unknown) => applyImportedBackup({ version: '1.0', songPlaylists });
const saved = (): Playlist[] => JSON.parse(localStorage.getItem('song-playlists')!).state.playlists;

beforeEach(() => {
    localStorage.clear();
    usePlaylistStore.setState({ playlists: [] });
});

describe('applyImportedBackup 的歌單', () => {
    it('新裝置匯入後歌單出現在 store 與 localStorage', async () => {
        await importFile(stored([list('a', 5)]));
        expect(usePlaylistStore.getState().playlists).toEqual([list('a', 5)]);
        expect(saved()).toEqual([list('a', 5)]);
    });

    it('目前有、檔案沒有的歌單保留；同一份取較新的', async () => {
        usePlaylistStore.setState({ playlists: [list('mine', 5), list('older', 1), list('newer', 9)] });
        await importFile(stored([list('older', 3, ['new00000']), list('newer', 3, ['old00000']), list('added', 2)]));
        expect(saved()).toEqual([list('mine', 5), list('older', 3, ['new00000']), list('newer', 9), list('added', 2)]);
    });

    it('其他分頁剛寫入的歌單不會被蓋掉', async () => {
        localStorage.setItem('song-playlists', stored([list('othertab', 5)]));
        await importFile(stored([list('a', 5)]));
        expect(saved().map((p) => p.id)).toEqual(['othertab', 'a']);
    });

    it('別的分頁寫入後，這個分頁跟著更新', () => {
        localStorage.setItem('song-playlists', stored([list('othertab', 5)]));
        window.dispatchEvent(new StorageEvent('storage', { key: 'song-playlists' }));
        expect(usePlaylistStore.getState().playlists).toEqual([list('othertab', 5)]);
    });

    it.each([
        ['沒有歌單欄位', undefined],
        ['不是字串', { state: { playlists: [] } }],
        ['不是 JSON', '{oops'],
        ['JSON 是 null', 'null'],
        ['歌單清單是空的', stored([])],
        ['歌單項目壞掉', stored([{ id: 'x' }, null])],
    ])('%s → 目前歌單不變', async (_name, songPlaylists) => {
        usePlaylistStore.setState({ playlists: [list('mine', 5)] });
        await importFile(songPlaylists);
        expect(saved()).toEqual([list('mine', 5)]);
    });
});
