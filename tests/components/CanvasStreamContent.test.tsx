import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../src/i18n/i18n';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';
import { selectMainStreamItemId } from '../../src/utils/canvasItemOps';
import { CanvasStreamContent } from '../../src/components/Pages/CanvasStreamContent';
import type { WindowRenderProps } from '../../src/components/Canvas';
import type { StreamData } from '../../src/utils/streamUtils';

vi.mock('../../src/components/StreamChat', () => ({
    StreamChat: () => <div data-testid="stream-chat">Stream Chat Content</div>,
}));

vi.mock('../../src/features/chat/MergedChat', () => ({
    MergedChat: () => <div data-testid="merged-chat">Merged Chat</div>,
}));

vi.mock('../../src/components/Canvas/WindowParts/StreamIframe', () => ({
    StreamIframe: () => <div data-testid="stream-iframe">Stream Iframe Content</div>,
}));

const stream: StreamData = {
    id: 1,
    platform: 'twitch',
    channelId: 'test_channel',
    videoId: '',
    originalUrl: 'https://twitch.tv/test_channel',
    volume: 100,
    chatVisible: true,
    isMuted: false,
    displayName: 'Test Channel',
};

const renderProps: WindowRenderProps = {
    dragHandlers: {
        onPointerDown: vi.fn(),
        onPointerMove: vi.fn(),
        onPointerUp: vi.fn(),
        onPointerCancel: vi.fn(),
        onLostPointerCapture: vi.fn(),
    },
    isDragging: false,
    isResizing: false,
    gridW: 4,
    gridH: 6,
    onRemove: vi.fn(),
};

describe('CanvasStreamContent', () => {
    it('does not overlay the toolbar on top of chat iframe content', () => {
        render(<CanvasStreamContent stream={stream} windowType="chat" renderProps={renderProps} />);

        const toolbar = screen.getByText('Test Channel').closest('[data-window-toolbar]');

        expect(screen.getByTestId('stream-chat')).toBeInTheDocument();
        expect(toolbar).toHaveAttribute('data-window-toolbar', 'chat');
        expect(toolbar).not.toHaveClass('absolute');
        expect(toolbar).toHaveClass('relative');
    });

    it('keeps stream controls floating over video windows', () => {
        render(<CanvasStreamContent stream={stream} windowType="stream" renderProps={renderProps} />);

        const toolbar = screen.getByText('Test Channel').closest('[data-window-toolbar]');

        expect(screen.getByTestId('stream-iframe')).toBeInTheDocument();
        expect(toolbar).toHaveAttribute('data-window-toolbar', 'stream');
        expect(toolbar).toHaveClass('absolute');
    });
});

// 版面重設計（2026-09）：放大／設為主畫面按鈕、共用聊天室分頁。
// 讀真的 store（不 mock），因為按鈕是否出現取決於畫布上的 item。
describe('CanvasStreamContent 工具列：放大、設為主畫面、共用聊天室分頁', () => {
    const L = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
    const mk = (id: number, name: string): StreamData => ({ ...stream, id, channelId: name, displayName: name });

    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        useUIStore.setState({ theaterWindowId: null });
        useStreamStore.setState({
            streams: [mk(1, 'Alpha'), mk(2, 'Bravo'), mk(3, 'Charlie')],
            canvasItems: [
                { i: 'w1', type: 'stream', contentId: 1, layout: L(0, 0, 10, 10) },
                { i: 'w2', type: 'stream', contentId: 2, layout: L(10, 0, 10, 10) },
                { i: 'w3', type: 'stream', contentId: 3, layout: L(0, 10, 10, 10) },
                { i: 'chat', type: 'chat', contentId: 1, layout: L(20, 0, 4, 24) },
            ],
        });
    });

    it('放大鈕切換劇院模式（與快捷鍵 T 同一個 theaterWindowId）', () => {
        render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={renderProps} windowId="w2" />);
        fireEvent.click(screen.getByTitle('放大（T）'));
        expect(useUIStore.getState().theaterWindowId).toBe('w2');
        fireEvent.click(screen.getByTitle('還原（T／Esc）'));
        expect(useUIStore.getState().theaterWindowId).toBeNull();
    });

    it('主畫面本身不顯示「設為主畫面」；其他視窗按下後與主畫面互換位置', () => {
        const { unmount } = render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="stream" renderProps={renderProps} windowId="w1" />);
        expect(screen.queryByTitle('設為主畫面')).toBeNull();
        unmount();

        render(<CanvasStreamContent stream={mk(3, 'Charlie')} windowType="stream" renderProps={renderProps} windowId="w3" />);
        fireEvent.click(screen.getByTitle('設為主畫面'));
        const items = useStreamStore.getState().canvasItems;
        expect(items.find(i => i.i === 'w3')!.layout).toEqual(L(0, 0, 10, 10));
        expect(items.find(i => i.i === 'w1')!.layout).toEqual(L(0, 10, 10, 10));
    });

    // Radix Select 在 jsdom 需要的 API
    const polyfillSelect = () => {
        Element.prototype.hasPointerCapture ??= () => false;
        Element.prototype.releasePointerCapture ??= () => {};
        Element.prototype.scrollIntoView ??= () => {};
    };
    const openSelect = () => {
        const trigger = screen.getByRole('combobox');
        fireEvent.keyDown(trigger, { key: 'ArrowDown' });
        return trigger;
    };

    it('共用聊天室合併開著（預設）：顯示合併聊天室，只有開關、沒有下拉選單', () => {
        useUIStore.setState({ chatMerge: true });
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        expect(screen.getByTestId('merged-chat')).toBeInTheDocument();
        expect(screen.queryByTestId('stream-chat')).toBeNull();
        expect(screen.queryByRole('combobox')).toBeNull();
        expect(screen.getByRole('switch', { name: '合併 Twitch 聊天室' })).toHaveAttribute('aria-checked', 'true');
    });

    it('關掉合併：各頻道分頁，選另一路只改聊天室的 contentId（i 不變）', () => {
        useUIStore.setState({ chatMerge: false });
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        expect(screen.getByTestId('stream-chat')).toBeInTheDocument();
        const tabs = within(screen.getByRole('group', { name: '聊天室顯示哪一路' })).getAllByRole('button');
        expect(tabs.map(b => b.textContent)).toEqual(['Alpha', 'Bravo', 'Charlie']);

        fireEvent.click(tabs[2]);
        const chat = useStreamStore.getState().canvasItems.find(i => i.type === 'chat')!;
        expect(chat).toMatchObject({ i: 'chat', contentId: 3 });
    });

    it('混合平台、合併開著：YouTube 在旁邊的分頁，點「合併」回到 Twitch', () => {
        useUIStore.setState({ chatMerge: true });
        useStreamStore.setState({ streams: [mk(1, 'Alpha'), { ...mk(2, 'Bravo'), platform: 'youtube' }, mk(3, 'Charlie')] });
        useStreamStore.getState().updateCanvasItem('chat', { contentId: 2 });
        const { rerender } = render(<CanvasStreamContent stream={{ ...mk(2, 'Bravo'), platform: 'youtube' }} windowType="chat" renderProps={renderProps} windowId="chat" />);
        const tabs = within(screen.getByRole('group', { name: '聊天室顯示哪一路' })).getAllByRole('button');
        expect(tabs.map(b => b.textContent)).toEqual(['合併', 'Bravo']);
        expect(screen.getByTestId('stream-chat')).toBeInTheDocument();

        fireEvent.click(tabs[0]);
        expect(useStreamStore.getState().canvasItems.find(i => i.i === 'chat')!.contentId).toBe(1);
        rerender(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        expect(screen.getByTestId('merged-chat')).toBeInTheDocument();
    });

    it('每路各一聊天室的版面也能用選單切換', () => {
        polyfillSelect();
        useStreamStore.setState({
            canvasItems: [
                { i: 'w1', type: 'stream', contentId: 1, layout: L(0, 0, 8, 12) },
                { i: 'c1', type: 'chat', contentId: 1, layout: L(8, 0, 4, 12) },
                { i: 'w2', type: 'stream', contentId: 2, layout: L(12, 0, 8, 12) },
                { i: 'c2', type: 'chat', contentId: 2, layout: L(20, 0, 4, 12) },
            ],
        });
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="c1" />);
        openSelect();
        expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Alpha', 'Bravo']);
        fireEvent.click(screen.getAllByRole('option')[1]);
        expect(useStreamStore.getState().canvasItems.find(i => i.i === 'c1')!.contentId).toBe(2);
    });

    it('聊天室顯示的那一路不在畫布上時，仍列在選單裡（不會變成空白）', () => {
        polyfillSelect();
        useStreamStore.setState({
            canvasItems: [
                { i: 'w2', type: 'stream', contentId: 2, layout: L(0, 0, 20, 24) },
                { i: 'chat', type: 'chat', contentId: 1, layout: L(20, 0, 4, 24) },
            ],
        });
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        expect(openSelect()).toHaveTextContent('Alpha');
        expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Alpha', 'Bravo']);
    });
});

// 聊天室欄寬與收合（階段 3 後半）
describe('CanvasStreamContent 工具列：聊天室寬度與收合', () => {
    const L = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
    const mk = (id: number, name: string): StreamData => ({ ...stream, id, channelId: name, displayName: name });

    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        useStreamStore.setState({
            streams: [mk(1, 'Alpha'), mk(2, 'Bravo')],
            chatColumnWidth: 4,
            canvasItems: [
                { i: 'w1', type: 'stream', contentId: 1, layout: L(0, 0, 20, 12) },
                { i: 'w2', type: 'stream', contentId: 2, layout: L(0, 12, 20, 12) },
                { i: 'chat', type: 'chat', contentId: 1, layout: L(20, 0, 4, 24), sharedChat: true },
            ],
        });
    });

    // Radix DropdownMenu 靠 pointerdown／Enter 開啟，fireEvent.click 打不開
    const openMenu = () => fireEvent.keyDown(screen.getByTitle('聊天室寬度與收合'), { key: 'Enter' });

    it('寬度選單：目前段位打勾，選「寬」改成 6 欄並重排', () => {
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        openMenu();
        expect(screen.getByRole('menuitemradio', { name: '標準' })).toHaveAttribute('aria-checked', 'true');
        fireEvent.click(screen.getByRole('menuitemradio', { name: '寬' }));
        expect(useStreamStore.getState().chatColumnWidth).toBe(6);
        expect(useStreamStore.getState().canvasItems.find(i => i.i === 'chat')!.layout).toEqual(L(18, 0, 6, 24));
    });

    it('選單的「收合」：聊天室寬 0、串流填滿全寬', () => {
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="chat" />);
        openMenu();
        fireEvent.click(screen.getByRole('menuitem', { name: '收合聊天室（畫面讓給直播）' }));
        const items = useStreamStore.getState().canvasItems;
        expect(items.find(i => i.i === 'chat')!.layout.w).toBe(0);
        expect(items.filter(i => i.type === 'stream').every(i => i.layout.w === 24)).toBe(true);
    });

    it('串流視窗沒有這個選單', () => {
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="stream" renderProps={renderProps} windowId="w1" />);
        expect(screen.queryByTitle('聊天室寬度與收合')).toBeNull();
    });

    it('收合後的右緣標籤：點一下展開並恢復偏好寬度', async () => {
        const { ChatCollapsedTab } = await import('../../src/components/Canvas/ChatCollapsedTab');
        useStreamStore.getState().setChatColumnWidth(6);
        useStreamStore.getState().collapseChats();
        render(<ChatCollapsedTab />);
        fireEvent.click(screen.getByRole('button', { name: '展開聊天室' }));
        expect(useStreamStore.getState().canvasItems.find(i => i.i === 'chat')!.layout).toEqual(L(18, 0, 6, 24));
    });
});

// 房間模式外殼：不顯示工具列／拖曳提示、候場視窗有「放上舞台」遮罩
describe('CanvasStreamContent 房間模式', () => {
    const L = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
    const mk = (id: number, name: string): StreamData => ({ ...stream, id, channelId: name, displayName: name });
    const stageBtn = (name: string) => screen.queryByRole('button', { name: `把 ${name} 放上舞台` });

    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        useUIStore.setState({ theaterWindowId: null, islandStyle: 'room', roomMode: 'stage' });
        useStreamStore.setState({
            streams: [mk(1, 'Alpha'), mk(2, 'Bravo'), mk(3, 'Charlie')],
            canvasItems: [
                { i: 'w1', type: 'stream', contentId: 1, layout: L(0, 0, 18, 24) },
                { i: 'w2', type: 'stream', contentId: 2, layout: L(18, 0, 6, 12) },
                { i: 'w3', type: 'stream', contentId: 3, layout: L(18, 12, 6, 12) },
            ],
        });
    });

    afterEach(() => useUIStore.setState({ islandStyle: 'original', roomMode: 'stage' }));

    it('候場顯示放上舞台遮罩，點了該視窗成為主畫面', () => {
        render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={renderProps} windowId="w2" />);
        fireEvent.click(screen.getByRole('button', { name: '把 Bravo 放上舞台' }));
        expect(selectMainStreamItemId(useStreamStore.getState().canvasItems)).toBe('w2');
    });

    it('候場遮罩旁有移除鈕，點了移除該視窗而不是上舞台', () => {
        const onRemove = vi.fn();
        render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={{ ...renderProps, onRemove }} windowId="w2" />);
        fireEvent.click(screen.getByRole('button', { name: '移除 Bravo' }));
        expect(onRemove).toHaveBeenCalledTimes(1);
        expect(selectMainStreamItemId(useStreamStore.getState().canvasItems)).toBe('w1');
    });

    it('房間模式的聊天室標頭保留寬度與收合選單', () => {
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="chat" renderProps={renderProps} windowId="c1" />);
        expect(screen.getByTitle('聊天室寬度與收合')).not.toBeNull();
    });

    it('舞台模式的主畫面不加遮罩', () => {
        render(<CanvasStreamContent stream={mk(1, 'Alpha')} windowType="stream" renderProps={renderProps} windowId="w1" />);
        expect(stageBtn('Alpha')).toBeNull();
    });

    // 2026-11-27 起每格都有懸浮工具（含「放上舞台」），但不能有蓋滿整格、會擋住播放器點擊的遮罩
    it('平分模式的非主畫面不加蓋滿整格的遮罩', () => {
        useUIStore.setState({ roomMode: 'grid' });
        const { container } = render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={renderProps} windowId="w2" />);
        const fullCover = [...container.querySelectorAll('button')].filter(b => b.className.includes('inset-0'));
        expect(fullCover).toHaveLength(0);
    });

    it('房間模式不顯示視窗工具列與拖曳提示，原始外殼則有工具列', () => {
        const { container, unmount } = render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={renderProps} windowId="w2" />);
        expect(container.querySelector('[data-window-toolbar]')).toBeNull();
        expect(container.querySelector('[data-hover-hint]')).toBeNull();
        unmount();

        useUIStore.setState({ islandStyle: 'original' });
        const r2 = render(<CanvasStreamContent stream={mk(2, 'Bravo')} windowType="stream" renderProps={renderProps} windowId="w2" />);
        expect(r2.container.querySelector('[data-window-toolbar]')).not.toBeNull();
    });
});

// Kick 條款不准遮住播放器：工具列、名稱都排在播放器上方的一列，hover／閒置都不改變排版
describe('CanvasStreamContent 的 Kick 視窗', () => {
    const kick: StreamData = { ...stream, id: 9, platform: 'kick', channelId: 'demo_kick', displayName: 'demo_kick' };
    const L = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
    const show = () => render(<CanvasStreamContent stream={kick} windowType="stream" renderProps={renderProps} windowId="w1" />);
    /** a 排在 b 前面，且 b 不在 a 裡（分在兩列） */
    const isAbove = (a: Element, b: Element) =>
        !a.contains(b) && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    beforeEach(async () => {
        await i18n.changeLanguage('zh-TW');
        useUIStore.setState({ theaterWindowId: null, islandStyle: 'original', roomIdle: false, canvasHintsLearned: false, roomMode: 'grid' });
        useStreamStore.setState({ streams: [kick], canvasItems: [{ i: 'w1', type: 'stream', contentId: 9, layout: L(0, 0, 24, 24) }] });
    });

    it.each(['original', 'room'] as const)('%s：播放器下方一直有音量提示，Twitch 視窗沒有', (islandStyle) => {
        useUIStore.setState({ islandStyle });
        const { unmount } = show();
        expect(isAbove(screen.getByTestId('stream-iframe'), screen.getByText('音量請在 Kick 播放器調整'))).toBe(true);
        unmount();
        render(<CanvasStreamContent stream={{ ...kick, platform: 'twitch' }} windowType="stream" renderProps={renderProps} windowId="w1" />);
        expect(screen.queryByText('音量請在 Kick 播放器調整')).toBeNull();
    });

    it('一般畫布：工具列一直顯示在播放器上方，沒有操作提示', () => {
        const { container } = show();
        const toolbar = container.querySelector('[data-window-toolbar="stream"]')!;

        expect(isAbove(toolbar, screen.getByTestId('stream-iframe'))).toBe(true);
        expect(toolbar).not.toHaveClass('absolute');
        expect(toolbar).not.toHaveClass('opacity-0');
        expect(container.querySelector('[data-hover-hint]')).toBeNull();
        expect(container.querySelector('#stream-container-9')).not.toBeNull();
        for (const title of ['放大（T）', '重新載入（R）', '移除']) {
            expect(within(toolbar as HTMLElement).getByTitle(title)).toBeInTheDocument();
        }
    });

    it('房間模式：名稱、靜音狀態與工具按鈕在同一列，閒置也不收起', () => {
        useUIStore.setState({ islandStyle: 'room', roomIdle: true });
        const { container } = show();
        const row = container.querySelector<HTMLElement>('[data-room-tools="row"]')!;

        expect(isAbove(row, screen.getByTestId('stream-iframe'))).toBe(true);
        expect(row).not.toHaveClass('absolute');
        expect(row).not.toHaveClass('opacity-0');
        expect(within(row).getByText('demo_kick')).toBeInTheDocument();
        expect(within(row).getByText(i18n.t('common:room.tool_audio_on'))).toBeInTheDocument();
        expect(within(row).getByRole('button', { name: i18n.t('common:room.tool_mute') })).toBeInTheDocument();
        expect(container.querySelectorAll('[data-room-tools]')).toHaveLength(1);
        // 名稱只出現在那一列，沒有另外疊在播放器上的左下角標籤
        expect(screen.getAllByText('demo_kick')).toHaveLength(1);
    });

    it('閒置與切換房間模式都不換掉播放器節點', () => {
        const { rerender } = show();
        const player = screen.getByTestId('stream-iframe');
        const again = () => rerender(<CanvasStreamContent stream={kick} windowType="stream" renderProps={{ ...renderProps }} windowId="w1" />);

        act(() => useUIStore.setState({ islandStyle: 'room' }));
        again();
        act(() => useUIStore.setState({ roomIdle: true }));
        act(() => useUIStore.setState({ islandStyle: 'original', roomIdle: false }));
        again();

        expect(screen.getByTestId('stream-iframe')).toBe(player);
    });
});
