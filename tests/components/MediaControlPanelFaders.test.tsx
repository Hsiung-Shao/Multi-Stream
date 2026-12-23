// 媒體面板推桿式混音：總音量條、每路一條、選取後的左移/右移/重新整理/移除（只依介面規格撰寫）
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import i18n from '../../src/i18n/i18n';
import { MediaControlPanel } from '../../src/components/Navigation/MediaControlPanel';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';
import type { StreamData } from '../../src/utils/streamUtils';

const mk = (id: number, name: string, extra: Partial<StreamData> = {}): StreamData => ({
    id, platform: 'twitch', channelId: name, videoId: '', originalUrl: `https://twitch.tv/${name}`,
    volume: 100, chatVisible: true, isMuted: false, displayName: name, ...extra,
});
const streams = () => useStreamStore.getState().streams;
const names = () => streams().map(s => s.displayName);

const group = (name: string) => screen.getByRole('group', { name });
const commit = (input: HTMLElement, v: string) => {
    fireEvent.change(input, { target: { value: v } });
    fireEvent.keyDown(input, { key: 'Enter' });
};
const setup = (list: StreamData[]) => {
    useStreamStore.setState({ streams: list });
    render(<MediaControlPanel isExpanded variant="inline" />);
};

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => {
    useUIStore.setState({ masterVolume: 100, masterMuted: false });
});

describe('MediaControlPanel 推桿結構', () => {
    it('總音量條與每路各一個 group，每路有 #序號 名稱 音量數值的數字框與 M 鈕', () => {
        setup([mk(1, 'Alpha'), mk(2, 'Bravo', { isMuted: true })]);
        const master = group('總音量');
        expect(within(master).getByLabelText('總音量數值')).toBeTruthy();
        expect(within(master).getByRole('button', { name: '靜音' }).getAttribute('aria-pressed')).toBe('false');

        const b = group('Bravo');
        expect(within(b).getByLabelText('#2 Bravo 音量數值')).toBeTruthy();
        // 已靜音的那一路 M 鈕標示「取消靜音」且 pressed
        expect(within(b).getByRole('button', { name: '取消靜音' }).getAttribute('aria-pressed')).toBe('true');
        expect(within(group('Alpha')).getByRole('button', { name: '靜音' }).getAttribute('aria-pressed')).toBe('false');
    });

    it('沒選取任何一路時看不到左移/右移/重新整理/移除；點名稱後出現且該名稱 aria-pressed=true', () => {
        setup([mk(1, 'Alpha'), mk(2, 'Bravo')]);
        for (const n of ['左移', '右移', '重新整理', '移除']) expect(screen.queryByRole('button', { name: n })).toBeNull();
        const nameBtn = within(group('Alpha')).getByRole('button', { name: 'Alpha' });
        expect(nameBtn.getAttribute('aria-pressed')).toBe('false');
        fireEvent.click(nameBtn);
        expect(within(group('Alpha')).getByRole('button', { name: 'Alpha' }).getAttribute('aria-pressed')).toBe('true');
        expect(within(group('Bravo')).getByRole('button', { name: 'Bravo' }).getAttribute('aria-pressed')).toBe('false');
        for (const n of ['左移', '右移', '重新整理', '移除']) expect(screen.getByRole('button', { name: n })).toBeTruthy();
    });
});

describe('MediaControlPanel 行為', () => {
    it('M1 某一路數字框輸入 30 按 Enter：只有該路音量變 30，原本靜音的自動取消靜音', () => {
        setup([mk(1, 'Alpha'), mk(2, 'Bravo', { isMuted: true })]);
        commit(within(group('Bravo')).getByLabelText('#2 Bravo 音量數值'), '30');
        const [a, b] = streams();
        expect(b.level).toBe(30);
        expect(b.isMuted).toBe(false);
        expect(a.level).toBe(100);
    });

    it('M2 按某一路的 M：只反轉該路靜音，總靜音不變', () => {
        setup([mk(1, 'Alpha'), mk(2, 'Bravo')]);
        fireEvent.click(within(group('Alpha')).getByRole('button', { name: '靜音' }));
        expect(streams()[0].isMuted).toBe(true);
        expect(streams()[1].isMuted).toBe(false);
        expect(useUIStore.getState().masterMuted).toBe(false);
        fireEvent.click(within(group('Alpha')).getByRole('button', { name: '取消靜音' }));
        expect(streams()[0].isMuted).toBe(false);
        expect(useUIStore.getState().masterMuted).toBe(false);
    });

    it('M3 總音量輸入 0 按 Enter：總靜音，且每一路都靜音', () => {
        setup([mk(1, 'Alpha'), mk(2, 'Bravo'), mk(3, 'Charlie')]);
        commit(within(group('總音量')).getByLabelText('總音量數值'), '0');
        expect(useUIStore.getState().masterMuted).toBe(true);
        expect(streams().every(s => s.isMuted)).toBe(true);
    });

    it('M4 選取 B 按「左移」：順序變 B、A、C', () => {
        setup([mk(1, 'A'), mk(2, 'B'), mk(3, 'C')]);
        fireEvent.click(within(group('B')).getByRole('button', { name: 'B' }));
        fireEvent.click(screen.getByRole('button', { name: '左移' }));
        expect(names()).toEqual(['B', 'A', 'C']);
    });

    it('M4 選取 B 按「右移」：順序變 A、C、B', () => {
        setup([mk(1, 'A'), mk(2, 'B'), mk(3, 'C')]);
        fireEvent.click(within(group('B')).getByRole('button', { name: 'B' }));
        fireEvent.click(screen.getByRole('button', { name: '右移' }));
        expect(names()).toEqual(['A', 'C', 'B']);
    });

    it('M4 選取 B 按「重新整理」：只有 B 的 _reloadKey 加 1', () => {
        setup([mk(1, 'A'), mk(2, 'B'), mk(3, 'C')]);
        fireEvent.click(within(group('B')).getByRole('button', { name: 'B' }));
        fireEvent.click(screen.getByRole('button', { name: '重新整理' }));
        const key = (n: string) => (streams().find(s => s.displayName === n) as StreamData & { _reloadKey?: number })._reloadKey ?? 0;
        expect(key('B')).toBe(1);
        expect(key('A')).toBe(0);
        expect(key('C')).toBe(0);
    });

    it('M4 選取 B 按「移除」：B 不在 streams 裡，A、C 還在', () => {
        setup([mk(1, 'A'), mk(2, 'B'), mk(3, 'C')]);
        fireEvent.click(within(group('B')).getByRole('button', { name: 'B' }));
        fireEvent.click(screen.getByRole('button', { name: '移除' }));
        expect(names()).toEqual(['A', 'C']);
    });
});

// Kick 播放器沒有控制介面：面板不列出它
describe('MediaControlPanel 與 Kick', () => {
    const kick = (id = 2) => mk(id, 'demo_kick', { platform: 'kick', volume: undefined, level: 50 });
    const setupMixed = () => {
        useUIStore.setState({ masterVolume: 50 });
        setup([mk(1, 'demo_channel', { volume: undefined, level: 40 }), kick()]);
    };

    it('不列出 Kick，路數也不算它；總音量旁說明調不到 Kick', () => {
        setupMixed();
        expect(within(group('demo_channel')).getByRole('slider')).toBeTruthy();
        expect(screen.queryByText('demo_kick')).toBeNull();
        expect(screen.getByText('1 路')).toBeTruthy();
        expect(screen.getByText('總音量調不到 Kick（調到 0 會靜音）')).toBeTruthy();
    });

    it('隔著 Kick 按「左移」：排到前一個看得到的直播前面，編號照看得到的算', () => {
        setup([mk(1, 'A'), kick(), mk(3, 'B')]);
        expect(within(group('B')).getByLabelText('#2 B 音量數值')).toBeTruthy();
        fireEvent.click(within(group('B')).getByRole('button', { name: 'B' }));
        fireEvent.click(screen.getByRole('button', { name: '左移' }));
        expect(names()).toEqual(['B', 'A', 'demo_kick']);
    });

    it('右邊只剩 Kick 時不能再右移', () => {
        setupMixed();
        fireEvent.click(within(group('demo_channel')).getByRole('button', { name: 'demo_channel' }));
        expect(screen.getByRole('button', { name: '右移' })).toBeDisabled();
    });

    it('只有 Kick：說明音量在播放器調整，不說「暫無串流」；真的沒有直播才說', () => {
        setup([kick()]);
        expect(screen.getByText('音量請在 Kick 播放器調整')).toBeTruthy();
        expect(screen.queryByText('暫無串流')).toBeNull();
        act(() => useStreamStore.setState({ streams: [] }));
        expect(screen.getByText('暫無串流')).toBeTruthy();
    });

    it('總音量調到 0 時 Kick 跟著靜音，調回時恢復', () => {
        setupMixed();
        const input = within(group('總音量')).getByLabelText('總音量數值');
        commit(input, '0');
        expect(streams()[1].isMuted).toBe(true);
        commit(input, '50');
        expect(streams()[1].isMuted).toBe(false);
    });
});
