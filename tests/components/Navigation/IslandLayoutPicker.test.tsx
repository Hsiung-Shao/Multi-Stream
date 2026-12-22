import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import i18n from '../../../src/i18n/i18n';
import { IslandLayoutPicker } from '../../../src/components/Navigation/IslandLayoutPicker';
import { useStreamStore } from '../../../src/store/useStreamStore';
import { useUIStore } from '../../../src/store/useUIStore';
import { presetsFor } from '../../../src/utils/layoutCatalog';
import type { StreamData } from '../../../src/utils/streamUtils';

// 提醒是另一條路（chatMerge.test 驗條件），這裡只要知道清單有沒有叫它
const reminder = vi.hoisted(() => vi.fn());
vi.mock('../../../src/features/chat/chatMerge', async importOriginal => ({
    ...(await importOriginal<typeof import('../../../src/features/chat/chatMerge')>()),
    showMergeReminder: reminder,
}));

const mk = (id: number, platform: 'twitch' | 'youtube'): StreamData => ({
    id, platform, channelId: `ch${id}`, videoId: '', originalUrl: '', volume: 100, chatVisible: true, isMuted: false,
});

const setWindow = (w: number, h: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};

const renderPicker = (props: Partial<React.ComponentProps<typeof IslandLayoutPicker>> = {}) =>
    render(<IslandLayoutPicker isExpanded onOpenSettings={vi.fn()} {...props} />);

const presetIds = (root: HTMLElement) => [...root.querySelectorAll('[data-preset]')].map(el => el.getAttribute('data-preset'));
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('IslandLayoutPicker', () => {
    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        reminder.mockClear();
        setWindow(1920, 1080);
        useUIStore.setState({ chatMerge: true });
        useStreamStore.setState({ streams: [mk(1, 'twitch'), mk(2, 'twitch'), mk(3, 'twitch')], canvasItems: [], customLayouts: [], chatColumnWidth: 4 });
    });

    it('收合時不可點', () => {
        const { container } = renderPicker({ isExpanded: false });
        expect(container.firstChild).toHaveClass('opacity-0', 'pointer-events-none');
    });

    it('inline 形態沒有彈出定位', () => {
        const { container } = renderPicker({ isExpanded: false, variant: 'inline' });
        expect(container.firstChild).not.toHaveClass('absolute');
        expect(container.firstChild).not.toHaveClass('opacity-0');
    });

    it('預設：目前螢幕方向、僅串流、直播數跟著目前路數', () => {
        const { container } = renderPicker();
        expect(screen.getByRole('button', { name: /橫式螢幕/ })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: '僅串流' })).toHaveAttribute('aria-pressed', 'true');
        expect(presetIds(container)).toEqual(presetsFor('L', 'v', 3).map(p => p.id));
    });

    it('直式螢幕預設直式版型，也能手動切回橫式', () => {
        setWindow(1080, 1920);
        const { container } = renderPicker();
        expect(presetIds(container)).toEqual(presetsFor('P', 'v', 3).map(p => p.id));
        click(/橫式螢幕/);
        expect(presetIds(container)).toEqual(presetsFor('L', 'v', 3).map(p => p.id));
    });

    it('7+ 列出多路網格', () => {
        const { container } = renderPicker();
        click('7 路以上');
        expect(presetIds(container)).toEqual([7, 8, 9, 12, 16].flatMap(n => presetsFor('L', 'v', n).map(p => p.id)));
    });

    it('點版型：套到畫布、標成套用中', () => {
        const { container } = renderPicker();
        fireEvent.click(container.querySelector('[data-preset="LV3a"]')!);
        expect(useStreamStore.getState().canvasItems.filter(i => i.type === 'stream')).toHaveLength(3);
        expect(container.querySelector('[data-preset="LV3a"]')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('目前 3 路直播・剛好放滿')).toBeInTheDocument();
    });

    it('狀態列跟著游標所在的版型', () => {
        const { container } = renderPicker();
        click('5 路');
        fireEvent.mouseEnter(container.querySelector('[data-preset="LV5a"]')!);
        expect(screen.getByText('目前 3 路直播・套用後多 2 個空視窗')).toBeInTheDocument();
        click('2 路');
        fireEvent.mouseEnter(container.querySelector('[data-preset="LV2a"]')!);
        expect(screen.getByText('目前 3 路直播・只排前 2 路，其餘 1 路這次不放上畫布')).toBeInTheDocument();
    });

    it('含聊天室：共用（合併）在前、每路各一個在後；套用共用版型會跳提醒', () => {
        const { container } = renderPicker();
        click('含聊天室');
        const merged = screen.getByText('合併聊天室（一個視窗）');
        const perStream = screen.getByText('每路各一個聊天室');
        expect(merged.compareDocumentPosition(perStream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(presetIds(container)).toEqual([...presetsFor('L', 's', 3), ...presetsFor('L', 'e', 3)].map(p => p.id));
        fireEvent.click(container.querySelector('[data-preset="LS3a"]')!);
        expect(useStreamStore.getState().canvasItems.filter(i => i.type === 'chat')).toHaveLength(1);
        expect(reminder).toHaveBeenCalled();
    });

    it('合併開關：關掉後群組改成分頁切換', () => {
        renderPicker();
        click('含聊天室');
        const sw = screen.getByRole('switch');
        expect(sw).toHaveAttribute('aria-checked', 'true');
        fireEvent.click(sw);
        expect(useUIStore.getState().chatMerge).toBe(false);
        expect(screen.getByText('共用聊天室（分頁切換）')).toBeInTheDocument();
    });

    it('沒有 Twitch 或只有 1 路時開關停用', () => {
        useStreamStore.setState({ streams: [mk(1, 'youtube'), mk(2, 'youtube')] });
        renderPicker();
        click('含聊天室');
        const sw = screen.getByRole('switch');
        expect(sw).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(sw);
        expect(useUIStore.getState().chatMerge).toBe(true);
        expect(screen.getByText('沒有 Twitch 直播，無法合併')).toBeInTheDocument();
    });

    it('混合平台：YT 另開改列兩個聊天室的版型，套用中的版型直接換過去', () => {
        useStreamStore.setState({ streams: [mk(1, 'twitch'), mk(2, 'youtube'), mk(3, 'twitch')] });
        const { container } = renderPicker();
        click('含聊天室');
        fireEvent.click(container.querySelector('[data-preset="LS3a"]')!);
        click('YT 另開');
        expect(container.querySelector('[data-preset="LM3a"]')).toHaveAttribute('aria-pressed', 'true');
        expect(useStreamStore.getState().canvasItems.filter(i => i.type === 'chat').map(c => c.chatRole)).toEqual(['twitch', 'other']);
    });

    it('自定義清單：列出名稱與內容摘要，點選套用', () => {
        useStreamStore.setState({
            customLayouts: [{ id: 'c1', name: '四人聯動', createdAt: 1, slots: [
                { x: 0, y: 0, w: 10, h: 24, type: 'stream' }, { x: 10, y: 0, w: 10, h: 24, type: 'stream' }, { x: 20, y: 0, w: 4, h: 24, type: 'chat', sharedChat: true },
            ] }],
        });
        renderPicker();
        click('自定義清單');
        expect(screen.getByText('2 路直播・共用聊天室')).toBeInTheDocument();
        fireEvent.click(screen.getByText('四人聯動'));
        expect(useStreamStore.getState().canvasItems.some(i => i.type === 'chat')).toBe(true);
    });

    it('自定義清單空狀態', () => {
        renderPicker();
        click('自定義清單');
        expect(screen.getByText('尚無自定布局')).toBeInTheDocument();
    });

    it('儲存對話框開啟時上拋，讓動態島釘住', () => {
        const onSaveDialogOpenChange = vi.fn();
        renderPicker({ onSaveDialogOpenChange });
        click('自定義清單');
        click('儲存目前布局');
        expect(within(screen.getByRole('dialog')).getByText('儲存目前布局')).toBeInTheDocument();
        expect(onSaveDialogOpenChange).toHaveBeenCalledWith(true);
    });

    it('管理按鈕', () => {
        const onOpenSettings = vi.fn();
        renderPicker({ onOpenSettings });
        click('管理');
        expect(onOpenSettings).toHaveBeenCalled();
    });
});

// 「Twitch 一邊、其他平台一邊」的預覽與文字，Kick 也算另一邊
describe('IslandLayoutPicker 有 Kick 時', () => {
    const streamsOf = (...platforms: StreamData['platform'][]) =>
        useStreamStore.setState({ streams: platforms.map((p, i) => ({ ...mk(i + 1, 'twitch'), platform: p })) });
    const stripes = (root: HTMLElement, preset: string) =>
        [...root.querySelectorAll(`[data-preset="${preset}"] [data-platform]`)].map(el => el.getAttribute('data-platform'));

    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        setWindow(1920, 1080);
        useUIStore.setState({ chatMerge: true });
        useStreamStore.setState({ canvasItems: [], customLayouts: [], chatColumnWidth: 4 });
    });

    it('Twitch＋Kick：兩個聊天室的版型、分頁色線與合併說明都把 Kick 算在另一邊', () => {
        streamsOf('twitch', 'kick', 'twitch');
        const { container } = renderPicker();
        click('含聊天室');

        // 直播格各自的平台色；共用聊天室的色線同時標出兩個平台
        expect(stripes(container, 'LS3a')).toEqual(['twitch', 'kick', 'twitch', 'twitch kick']);
        expect(screen.getByText('只合併 Twitch，其他平台用原生聊天室')).toBeInTheDocument();

        fireEvent.click(container.querySelector('[data-preset="LS3a"]')!);
        click('其他另開');
        expect(container.querySelector('[data-preset="LM3a"]')).toHaveAttribute('aria-pressed', 'true');
        expect(stripes(container, 'LM3a').slice(-2)).toEqual(['twitch', 'kick']);
    });

    it('三個平台：另一邊的色線同時有 YouTube 與 Kick', () => {
        streamsOf('twitch', 'youtube', 'kick');
        const { container } = renderPicker();
        click('含聊天室');

        expect(stripes(container, 'LS3a').at(-1)).toBe('twitch youtube kick');
        click('其他另開');
        expect(stripes(container, 'LM3a').slice(-2)).toEqual(['twitch', 'youtube kick']);
    });
});
