// 收藏管理「編輯收藏」對話框的刪除鈕：先確認，確認後刪除並關閉；取消則不變
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';
import type { FavoriteStream } from '../../../src/features/favorites/types';
import { AddFavoriteDialog } from '../../../src/features/favorites/components/AddFavoriteDialog';
import { FavoritesManagerMain } from '../../../src/features/favorites/components/FavoritesManagerMain';

const fav = (id: string, name: string): FavoriteStream => ({
    id, name, url: `https://www.twitch.tv/${id}`, platform: 'twitch', channelId: id, addedAt: '2026-01-01',
});
const storedIds = () =>
    (JSON.parse(localStorage.getItem('favoriteStreams') || '[]') as FavoriteStream[]).map(f => f.id);

// 開啟「甲頻道」的編輯對話框，回傳該對話框
const openEditDialog = async () => {
    render(<FavoritesManagerMain theme="dark" onClose={() => { }} />);
    // 從名稱往上找，找到含編輯鈕的那一列
    const editName = i18n.t('common:common.edit');
    let row: HTMLElement | null = await screen.findByText('甲頻道');
    while (row && !within(row).queryByRole('button', { name: editName })) row = row.parentElement;
    if (!row) throw new Error('找不到「甲頻道」的編輯鈕');
    fireEvent.click(within(row).getByRole('button', { name: editName }));
    return screen.findByRole('dialog', { name: i18n.t('favorites:editFavorite') });
};
const deleteButton = (dialog: HTMLElement) =>
    within(dialog).getByRole('button', { name: i18n.t('common:common.delete') });
// 按刪除後跳出的站內確認框
const answer = async (key: 'common:common.delete' | 'common:common.cancel') => {
    const confirmBox = await screen.findByRole('alertdialog', { name: i18n.t('favorites:confirmDelete') });
    fireEvent.click(within(confirmBox).getByRole('button', { name: i18n.t(key) }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
};

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('favoriteStreams', JSON.stringify([fav('a', '甲頻道'), fav('b', '乙頻道')]));
    localStorage.setItem('favoriteCategories', '[]');
    localStorage.setItem('preference_tags', '[]');
});

describe('批次刪除', () => {
    it('只刪看得到的勾選：被搜尋藏起來的保留', async () => {
        render(<FavoritesManagerMain theme="dark" onClose={() => { }} />);
        const check = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name: i18n.t('favorites:selectItem', { name }) }));
        await screen.findByText('甲頻道');
        check('甲頻道');
        fireEvent.change(screen.getByRole('textbox', { name: i18n.t('favorites:placeholder.search_url') }), { target: { value: '乙' } });
        check('乙頻道');

        expect(screen.getByText(i18n.t('favorites:selectedCount', { count: 1 }))).toBeTruthy();
        // 每一列也有同名的刪除鈕（用 title），批次那顆是有文字的
        const batchDelete = screen.getAllByRole('button', { name: i18n.t('favorites:delete') }).filter(b => !b.title);
        expect(batchDelete).toHaveLength(1);
        fireEvent.click(batchDelete[0]);
        const confirmBox = await screen.findByRole('alertdialog', { name: i18n.t('favorites:confirmDeleteCount', { count: 1 }) });
        fireEvent.click(within(confirmBox).getByRole('button', { name: i18n.t('common:common.delete') }));

        expect(storedIds()).toEqual(['a']);
    });
});

describe('編輯收藏對話框的刪除鈕', () => {
    it('確認刪除：收藏移除、清單更新、對話框關閉', async () => {
        const dialog = await openEditDialog();

        fireEvent.click(deleteButton(dialog));
        expect(storedIds()).toEqual(['a', 'b']);
        await answer('common:common.delete');

        expect(storedIds()).toEqual(['b']);
        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: i18n.t('favorites:editFavorite') })).toBeNull();
        });
        expect(screen.queryByText('甲頻道')).toBeNull();
        expect(screen.getByText('乙頻道')).toBeTruthy();
    });

    it('取消確認：收藏保留、對話框維持開啟', async () => {
        const dialog = await openEditDialog();

        fireEvent.click(deleteButton(dialog));
        await answer('common:common.cancel');

        expect(storedIds()).toEqual(['a', 'b']);
        expect(screen.getByRole('dialog', { name: i18n.t('favorites:editFavorite') })).toBe(dialog);
    });

    it('呼叫端沒有提供刪除處理時，不顯示刪除鈕', () => {
        render(
            <AddFavoriteDialog
                open
                onOpenChange={() => { }}
                onSubmit={() => { }}
                categories={[]}
                allTags={[]}
                initialData={fav('a', '甲頻道')}
            />,
        );
        expect(screen.queryByRole('button', { name: i18n.t('common:common.delete') })).toBeNull();
    });
});
