// 媒體面板總音量數字輸入（V6，只依介面規格撰寫）：讀真的 store，不 mock
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from '../../src/i18n/i18n';
import { MediaControlPanel } from '../../src/components/Navigation/MediaControlPanel';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';
import type { StreamData } from '../../src/utils/streamUtils';

const mk = (id: number, name: string): StreamData => ({
    id,
    platform: 'twitch',
    channelId: name,
    videoId: '',
    originalUrl: `https://twitch.tv/${name}`,
    volume: 100,
    chatVisible: true,
    isMuted: false,
    displayName: name,
});

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    useStreamStore.setState({ streams: [mk(1, 'Alpha'), mk(2, 'Bravo')] });
    useUIStore.setState({ masterVolume: 100, masterMuted: false });
});

// 精確比對「總音量數值」，避開 Switch 的 aria-label「總音量」
const masterInput = () => screen.getByLabelText(/^(總音量數值|Master volume value)$/) as HTMLInputElement;
const commit = (v: string) => {
    const input = masterInput();
    fireEvent.change(input, { target: { value: v } });
    fireEvent.keyDown(input, { key: 'Enter' });
};

describe('MediaControlPanel 總音量數字輸入', () => {
    it('V6 輸入 0 按 Enter：總音量靜音且每一路串流靜音', () => {
        render(<MediaControlPanel isExpanded variant="inline" />);
        commit('0');
        expect(useUIStore.getState().masterMuted).toBe(true);
        expect(useUIStore.getState().masterVolume).toBe(0);
        expect(useStreamStore.getState().streams.every(s => s.isMuted)).toBe(true);
    });

    it('V6 先靜音再輸入 30 按 Enter：總音量恢復 30 且每一路串流取消靜音', () => {
        render(<MediaControlPanel isExpanded variant="inline" />);
        commit('0');
        commit('30');
        expect(useUIStore.getState().masterMuted).toBe(false);
        expect(useUIStore.getState().masterVolume).toBe(30);
        expect(useStreamStore.getState().streams.every(s => !s.isMuted)).toBe(true);
    });

    it('V6 未靜音時輸入 60 按 Enter：只改總音量，不動串流靜音', () => {
        render(<MediaControlPanel isExpanded variant="inline" />);
        commit('60');
        expect(useUIStore.getState().masterVolume).toBe(60);
        expect(useUIStore.getState().masterMuted).toBe(false);
        expect(useStreamStore.getState().streams.every(s => !s.isMuted)).toBe(true);
    });
});
