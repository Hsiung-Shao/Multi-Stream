// Kick 播放器：靜音狀態寫在網址上（換新的 iframe 生效），寬度固定至少 800px 再縮放
import { render, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamIframe } from '../../src/components/Canvas/WindowParts/StreamIframe';
import { useUIStore } from '../../src/store/useUIStore';
import type { StreamData } from '../../src/utils/streamUtils';

const stream = { id: 1, platform: 'kick', channelId: 'demo_kick', videoId: '', displayName: 'Demo Kick' } as StreamData;
const frameOf = (container: HTMLElement) => container.querySelector('iframe')!;
const srcOf = (container: HTMLElement) => frameOf(container).getAttribute('src');
const URL_MUTED = 'https://player.kick.com/demo_kick?autoplay=true&muted=true';
const URL_AUDIBLE = 'https://player.kick.com/demo_kick?autoplay=true&muted=false';

let box = { width: 1000, height: 600 };
let notify: (() => void)[] = [];
const resize = (width: number, height: number) => {
    box = { width, height };
    act(() => notify.forEach(cb => cb()));
};
const setActivation = (hasBeenActive: boolean | undefined) => {
    Object.defineProperty(navigator, 'userActivation', {
        value: hasBeenActive === undefined ? undefined : { hasBeenActive },
        configurable: true,
    });
};

beforeEach(() => {
    box = { width: 1000, height: 600 };
    notify = [];
    vi.stubGlobal('ResizeObserver', class {
        constructor(cb: () => void) { notify.push(cb); }
        observe() {}
        unobserve() {}
        disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height);
    setActivation(true);
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setActivation(undefined);
});

describe('Kick 播放器的靜音', () => {
    it('載入官方播放器：網址帶靜音狀態，允許自動播放與全螢幕', () => {
        const { container } = render(<StreamIframe streamData={stream} volume={50} isMuted={false} />);

        expect(srcOf(container)).toBe(URL_AUDIBLE);
        expect(frameOf(container).getAttribute('allow')).toBe('autoplay; fullscreen');
        expect(frameOf(container).getAttribute('title')).toBe('Kick: Demo Kick');
    });

    it('切換靜音換一個新的 iframe，舊的網址不被改寫', () => {
        const { container, rerender } = render(<StreamIframe streamData={stream} volume={50} isMuted={false} />);
        const before = frameOf(container);

        rerender(<StreamIframe streamData={stream} volume={50} isMuted={true} />);

        expect(srcOf(container)).toBe(URL_MUTED);
        expect(frameOf(container)).not.toBe(before);
        expect(before.getAttribute('src')).toBe(URL_AUDIBLE);
        expect(container.querySelectorAll('iframe')).toHaveLength(1);
    });

    it('進入總靜音時，已標成靜音的也換新的（使用者可能在播放器裡開了聲音）；解除時不動', () => {
        const { container } = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        const before = frameOf(container);

        act(() => useUIStore.getState().setMasterMuted(true));
        const silenced = frameOf(container);
        expect(silenced).not.toBe(before);
        expect(srcOf(container)).toBe(URL_MUTED);

        act(() => useUIStore.getState().setMasterMuted(false));
        expect(frameOf(container)).toBe(silenced);
    });

    it('音量改變不重新載入', () => {
        const { container, rerender } = render(<StreamIframe streamData={stream} volume={50} isMuted={false} />);
        const before = frameOf(container);

        rerender(<StreamIframe streamData={stream} volume={10} isMuted={false} />);

        expect(frameOf(container)).toBe(before);
    });

    it('媒體控制的重新整理（_reloadKey）換一個新的 iframe', () => {
        const { container, rerender } = render(<StreamIframe streamData={stream} volume={50} isMuted={false} />);
        const before = frameOf(container);

        rerender(<StreamIframe streamData={{ ...stream, _reloadKey: 1 }} volume={50} isMuted={false} />);

        expect(frameOf(container)).not.toBe(before);
    });

    it('頁面還沒被互動過：先靜音，第一次點擊後設定為有聲的才開聲音', () => {
        setActivation(false);
        const audible = render(<StreamIframe streamData={stream} volume={50} isMuted={false} />);
        const silent = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        const silentFrame = frameOf(silent.container);
        expect(srcOf(audible.container)).toBe(URL_MUTED);

        // 不算互動的事件（觸控的 pointerdown 之後才放開、Esc）：繼續等
        act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
        expect(srcOf(audible.container)).toBe(URL_MUTED);

        setActivation(true);
        act(() => { window.dispatchEvent(new Event('pointerup')); });

        expect(srcOf(audible.container)).toBe(URL_AUDIBLE);
        expect(frameOf(silent.container)).toBe(silentFrame);
    });
});

describe('Kick 播放器的縮放', () => {
    const style = (container: HTMLElement) => {
        const { width, height, transform } = frameOf(container).style;
        return { width, height, transform };
    };

    it.each([
        [320, 180, { width: '800px', height: '450px', transform: 'scale(0.4)' }],
        [800, 450, { width: '800px', height: '450px', transform: 'scale(1)' }],
        [1200, 675, { width: '1200px', height: '675px', transform: 'scale(1)' }],
    ])('視窗 %i×%i', (width, height, expected) => {
        box = { width, height };
        const { container } = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        expect(style(container)).toEqual(expected);
    });

    it('拖小再放大：只改 style，不重新載入', () => {
        const { container } = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        const frame = frameOf(container);

        resize(400, 225);
        expect(style(container)).toEqual({ width: '800px', height: '450px', transform: 'scale(0.5)' });
        resize(1000, 600);
        expect(style(container)).toEqual({ width: '1000px', height: '600px', transform: 'scale(1)' });
        expect(frameOf(container)).toBe(frame);
    });

    it('視窗寬度變成 0（暫時隱藏）時維持原尺寸', () => {
        const { container } = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        resize(400, 225);

        resize(0, 0);

        expect(style(container)).toEqual({ width: '800px', height: '450px', transform: 'scale(0.5)' });
    });

    it('切換靜音換上的新 iframe 沿用目前的縮放', () => {
        const { container, rerender } = render(<StreamIframe streamData={stream} volume={50} isMuted={true} />);
        resize(400, 225);

        rerender(<StreamIframe streamData={stream} volume={50} isMuted={false} />);

        expect(style(container)).toEqual({ width: '800px', height: '450px', transform: 'scale(0.5)' });
    });
});
