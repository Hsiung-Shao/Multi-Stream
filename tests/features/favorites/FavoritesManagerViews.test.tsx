// 收藏管理主區改版：表格列的狀態與標籤收合、管理頁的收藏數、布局預覽的格子與計數
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';
import type { FavoriteStream, Tag } from '../../../src/features/favorites/types';
import type { LayoutSlot } from '../../../src/types/canvas';
import { FavoriteListItem } from '../../../src/features/favorites/components/FavoriteListItem';
import { FavoritesManagerMain } from '../../../src/features/favorites/components/FavoritesManagerMain';
import { CategoryManagerView } from '../../../src/features/favorites/components/CategoryManagerView';
import { TagManagerView } from '../../../src/features/favorites/components/TagManagerView';
import { AddFavoriteDialog } from '../../../src/features/favorites/components/AddFavoriteDialog';
import { LayoutManagerSection } from '../../../src/features/favorites/components/LayoutManagerSection';
import { LayoutPreview } from '../../../src/components/Layout/LayoutPreview';
import { useStreamStore } from '../../../src/store/useStreamStore';

const fav = (id: string, name: string, extra: Partial<FavoriteStream> = {}): FavoriteStream => ({
    id, name, url: `https://www.twitch.tv/${id}`, platform: 'twitch', channelId: id, addedAt: '2026-01-01', ...extra,
});
const tag = (id: string, name: string): Tag => ({ id, name, color: '#3b82f6' });
const noop = () => { };

const row = (favorite: FavoriteStream, tags: Tag[] = []) => render(
    <FavoriteListItem favorite={favorite} categories={[]} tags={tags} isSelected={false}
        onSelect={noop} onStartEdit={noop} onDelete={noop} onLoad={noop} />,
);

/** 兩個直播格＋拆開的兩個共用聊天室 */
const splitSlots: LayoutSlot[] = [
    { x: 0, y: 0, w: 18, h: 12, type: 'stream' },
    { x: 0, y: 12, w: 18, h: 12 },
    { x: 18, y: 0, w: 6, h: 12, type: 'chat', sharedChat: true, chatRole: 'twitch' },
    { x: 18, y: 12, w: 6, h: 12, type: 'chat', sharedChat: true, chatRole: 'other' },
];

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => { localStorage.clear(); });

describe('收藏表格列', () => {
    it.each([
        [true, 'favorites:live'],
        [false, 'favorites:offline'],
    ] as const)('isLive=%s 顯示對應的狀態點', (isLive, key) => {
        row(fav('a', '甲', { isLive }));
        expect(screen.getByRole('img', { name: i18n.t(key) })).toBeTruthy();
    });

    it('狀態未知時不顯示直播中或離線', () => {
        row(fav('a', '甲'));
        expect(screen.queryByRole('img', { name: i18n.t('favorites:live') })).toBeNull();
        expect(screen.queryByRole('img', { name: i18n.t('favorites:offline') })).toBeNull();
    });

    it('超過兩個標籤時收成 +N，名稱仍讀得到', () => {
        const tags = ['t1', 't2', 't3', 't4'].map(id => tag(id, `標籤${id}`));
        row(fav('a', '甲', { tagIds: tags.map(x => x.id) }), tags);
        expect(screen.getByText('+2')).toBeTruthy();
        expect(screen.getByText('標籤t3, 標籤t4')).toBeTruthy();
    });
});

describe('收藏清單標題列', () => {
    it('顯示筆數與直播中數量，並只有一顆視窗關閉鈕', async () => {
        localStorage.setItem('favoriteStreams', JSON.stringify([fav('a', '甲'), fav('b', '乙')]));
        localStorage.setItem('favoriteCategories', '[]');
        localStorage.setItem('preference_tags', '[]');
        render(<FavoritesManagerMain theme="dark" onClose={noop} />);
        expect(await screen.findByText(i18n.t('favorites:listMeta', { count: 2, live: 0 }))).toBeTruthy();
        expect(screen.getAllByRole('button', { name: i18n.t('common:common.close') })).toHaveLength(1);
    });
});

describe('管理分類／標籤', () => {
    const favorites = [
        fav('a', '甲', { categoryId: 'c1', tagIds: ['t1'] }),
        fav('b', '乙', { categoryId: 'c1' }),
    ];
    const countIn = (name: string) => within(screen.getByText(name).closest('li')!);

    it('分類列顯示收藏數', () => {
        render(<CategoryManagerView categories={[{ id: 'c1', name: '常看' }, { id: 'c2', name: '歌回' }]} favorites={favorites} onChanged={noop} onDeleted={noop} />);
        expect(countIn('常看').getByText(i18n.t('favorites:itemCount', { count: 2 }))).toBeTruthy();
        expect(countIn('歌回').getByText(i18n.t('favorites:itemCount', { count: 0 }))).toBeTruthy();
    });

    it('標籤列顯示收藏數；按編輯後按鈕變成「儲存」並出現「取消」', () => {
        render(<TagManagerView tags={[tag('t1', '雜談')]} favorites={favorites} onChanged={noop} onDeleted={noop} />);
        expect(countIn('雜談').getByText(i18n.t('favorites:itemCount', { count: 1 }))).toBeTruthy();
        fireEvent.click(countIn('雜談').getByRole('button', { name: i18n.t('common:common.edit') }));
        expect(screen.getByRole('status').textContent).toBe(i18n.t('tags:editTagMode'));
        expect(screen.getByRole('button', { name: i18n.t('common:common.save') })).toBeTruthy();
        expect(screen.getByRole('button', { name: i18n.t('common:common.cancel') })).toBeTruthy();
    });
});

describe('布局管理', () => {
    it('預覽：直播格依序編號（含沒有 type 的舊存檔），聊天格保留角色', () => {
        const { container } = render(<LayoutPreview slots={splitSlots} />);
        expect([...container.querySelectorAll('[data-preview="stream"]')].map(e => e.textContent)).toEqual(['1', '2']);
        expect([...container.querySelectorAll('[data-preview="chat"]')].map(e => e.getAttribute('data-chat-role'))).toEqual(['twitch', 'other']);
    });

    it('卡片說明列出直播與聊天室數量', () => {
        const before = useStreamStore.getState();
        useStreamStore.setState({
            customLayouts: [{ id: 'l1', name: '四人聯動', createdAt: 0, slots: splitSlots }],
            loadCustomLayoutsFromBackup: async () => { },
        });
        try {
            render(<LayoutManagerSection />);
            expect(screen.getByText(i18n.t('common:layout.custom_meta_chats', { n: 2, chats: 2 }))).toBeTruthy();
            expect(screen.getByRole('button', { name: i18n.t('favorites:layout_manager.apply') })).toBeTruthy();
        } finally {
            useStreamStore.setState({ customLayouts: before.customLayouts, loadCustomLayoutsFromBackup: before.loadCustomLayoutsFromBackup });
        }
    });
});

describe('新增收藏的標籤選擇', () => {
    it('浮層勾選後框內出現可移除的標籤；Esc 只關浮層，不關對話框', async () => {
        const onOpenChange = vi.fn();
        render(<AddFavoriteDialog open onOpenChange={onOpenChange} onSubmit={noop} categories={[]} allTags={[tag('t1', '雜談')]} />);
        const trigger = screen.getByRole('button', { name: i18n.t('favorites:tagWellPlaceholder') });
        fireEvent.click(trigger);
        const option = await screen.findByRole('button', { name: '雜談' });
        fireEvent.click(option);
        expect(option.getAttribute('aria-pressed')).toBe('true');

        fireEvent.keyDown(option, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('button', { name: '雜談' })).toBeNull());
        expect(onOpenChange).not.toHaveBeenCalled();

        const remove = screen.getByRole('button', { name: `${i18n.t('common:common.remove')} 雜談` });
        fireEvent.click(remove);
        expect(screen.queryByRole('button', { name: `${i18n.t('common:common.remove')} 雜談` })).toBeNull();
    });
});
