// 匯入型別錯誤的備份檔：整份拒收，本機資料與同步快照都不動
import { describe, it, expect, beforeEach } from 'vitest';
import { applyImportedBackup } from '../../../src/features/favorites/components/BackupSection';

const fav = { id: 'a', url: 'https://twitch.tv/a', name: 'a', platform: 'twitch' };

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('favoriteStreams', JSON.stringify([fav]));
    localStorage.setItem('ms_cloud_sync:u1', '{}');
});

describe('applyImportedBackup 的格式檢查', () => {
    it.each([
        ['收藏是字串', { version: '1.0', favoriteStreams: 'oops' }],
        ['收藏項目缺欄位', { version: '1.0', favoriteStreams: [{ foo: 1 }] }],
        ['收藏項目是 null', { version: '1.0', favoriteStreams: [null] }],
        ['收藏 id 是物件', { version: '1.0', favoriteStreams: [{ ...fav, id: {} }] }],
        ['分類是物件', { version: '1.0', favoriteStreams: [], favoriteCategories: {} }],
        ['標籤是字串陣列', { version: '1.0', preference_tags: ['x'] }],
        ['設定是字串', { version: '1.0', userSettings: 'dark' }],
        ['沒有 version', { favoriteStreams: [fav] }],
        ['整份是陣列', [fav]],
        ['null', null],
    ])('%s → 丟錯且本機不變', async (_name, data) => {
        await expect(applyImportedBackup(data)).rejects.toThrow('invalid_format');
        expect(JSON.parse(localStorage.getItem('favoriteStreams')!)).toEqual([fav]);
        expect(localStorage.getItem('ms_cloud_sync:u1')).toBe('{}');
    });

    it('舊版備份（少欄位、欄位為 null）仍可匯入，數字 id 轉成字串', async () => {
        const old = { ...fav, id: 1700000000000, categoryId: 7, tagIds: [3] };
        await applyImportedBackup({ version: '1.0', favoriteStreams: [old], favoriteCategories: [{ id: 7, name: 'c' }], userSettings: null, preference_tags: null });
        // 匯入後會自動補平台預設標籤，tagIds 只確認原本的有留下
        const [saved] = JSON.parse(localStorage.getItem('favoriteStreams')!);
        expect(saved).toMatchObject({ ...fav, id: '1700000000000', categoryId: '7' });
        expect(saved.tagIds).toContain('3');
        expect(JSON.parse(localStorage.getItem('favoriteCategories')!)).toEqual([{ id: '7', name: 'c' }]);
    });

    // 這些欄位會直接畫在畫面上，物件值會讓整站白屏
    it('內層欄位型別不對 → 改成空值後匯入', async () => {
        const bad = { ...fav, platform: { x: 1 }, gameName: { x: 1 }, liveTitle: 5, viewerCount: 'many', isLive: 'yes', tagIds: ['t', { x: 1 }] };
        await applyImportedBackup({ version: '1.0', favoriteStreams: [bad], preference_tags: [{ id: 't', name: 'n', color: {}, order: 'x' }] });
        const [saved] = JSON.parse(localStorage.getItem('favoriteStreams')!);
        expect(saved).toMatchObject({ platform: 'other', gameName: null, liveTitle: null, viewerCount: null, isLive: null });
        expect(saved.tagIds).toContain('t');
        expect(saved.tagIds.every((id: unknown) => typeof id === 'string')).toBe(true);
        const tag = JSON.parse(localStorage.getItem('preference_tags')!).find((x: { id: string }) => x.id === 't');
        expect(tag).toEqual({ id: 't', name: 'n', color: '#888888', order: 0 });
    });
});
