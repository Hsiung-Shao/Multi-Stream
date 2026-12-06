// 媒體控制 review 第 1 輪回歸：輸入框焦點、自動播放被擋的靜音、手動調超過總音量、回寫分支
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VolumeNumberInput } from '../../src/components/Navigation/VolumeNumberInput';
import { isUserDrift } from '../../src/components/Canvas/WindowParts/audioDrift';
import { syncAudioDrift } from '../../src/components/Canvas/WindowParts/syncAudioDrift';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';

describe('R1 輸入框按 Enter／Esc 後交出焦點', () => {
    const setup = () => {
        const onCommit = vi.fn();
        render(<VolumeNumberInput value={50} onCommit={onCommit} label="音量" />);
        const input = screen.getByLabelText('音量') as HTMLInputElement;
        input.focus();
        return { onCommit, input };
    };

    it('按 Enter 套用後輸入框不再有焦點（面板收起後快捷鍵才能用）', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '30' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        // review 第 2 輪：commit 後 blur 又觸發 onBlur 會套用第二次，總音量會被呼叫兩次全部靜音
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(30);
        expect(document.activeElement).not.toBe(input);
    });

    it('按 Esc 還原、離開輸入框，且事件照常往上傳', () => {
        const { onCommit, input } = setup();
        const seen = vi.fn();
        window.addEventListener('keydown', seen);
        fireEvent.change(input, { target: { value: '80' } });
        fireEvent.keyDown(input, { key: 'Escape' });
        window.removeEventListener('keydown', seen);
        expect(onCommit).not.toHaveBeenCalled();
        expect(document.activeElement).not.toBe(input);
        expect(seen).toHaveBeenCalled();
    });
});

describe('R2 上次套用時頁面還沒被互動過，「變靜音」不算使用者操作', () => {
    const applied = { volume: 50, muted: false };
    it('沒互動過：回報變靜音不採用', () => {
        expect(isUserDrift({ volume: 50, muted: true }, applied, false)).toBe(false);
    });
    it('互動過：回報變靜音採用', () => {
        expect(isUserDrift({ volume: 50, muted: true }, applied, true)).toBe(true);
    });
    it('上次套用時沒互動、現在已互動（使用者在播放器裡按的）：回報變靜音採用', () => {
        // review 第 3 輪：只看套用當下會把使用者在播放器裡按的第一個靜音當成瀏覽器擋的
        expect(isUserDrift({ volume: 50, muted: true }, applied, false, true)).toBe(true);
    });
    it('沒互動過：解除靜音或改音量仍採用', () => {
        expect(isUserDrift({ volume: 50, muted: false }, { volume: 50, muted: true }, false)).toBe(true);
        expect(isUserDrift({ volume: 80, muted: false }, applied, false)).toBe(true);
    });
});

describe('R3 syncAudioDrift 回寫分支', () => {
    const ID = 7;
    beforeEach(() => {
        useStreamStore.setState({ streams: [{ id: ID, platform: 'twitch', channelId: 'x', videoId: '', originalUrl: '', volume: 100, isMuted: false } as never] });
        useUIStore.setState({ masterVolume: 50, masterMuted: false });
    });
    const cur = () => useStreamStore.getState().streams.find(s => s.id === ID)!;

    it('播放器內靜音：寫回 isMuted，音量不動', () => {
        expect(syncAudioDrift(ID, { volume: 10, muted: true })).toBe(true);
        expect(cur().isMuted).toBe(true);
        expect(cur().volume).toBe(100);
    });

    it('總音量 50、播放器 40：每路音量換算成 80', () => {
        expect(syncAudioDrift(ID, { volume: 40, muted: false })).toBe(true);
        expect(cur().volume).toBe(80);
    });

    it('播放器音量調得比總音量高、每路已是 100：store 不變，回 false 讓播放器壓回總音量', () => {
        expect(syncAudioDrift(ID, { volume: 80, muted: false })).toBe(false);
        expect(cur().volume).toBe(100);
    });

    it('播放器音量調得比總音量高、每路不到 100：每路開到 100（調整生效、不退回原值）', () => {
        useStreamStore.getState().updateStream(ID, { volume: 20 });
        expect(syncAudioDrift(ID, { volume: 80, muted: false })).toBe(true);
        expect(cur().volume).toBe(100);
    });

    it('總音量 5、每路 20 播 1%：播放器拉到 4% 換算成每路 80', () => {
        useUIStore.setState({ masterVolume: 5 });
        useStreamStore.getState().updateStream(ID, { volume: 20 });
        // 差 3（>容差 2）才算調整
        expect(syncAudioDrift(ID, { volume: 4, muted: false })).toBe(true);
        expect(cur().volume).toBe(80);
    });

    it('總音量 5、每路 68：讀回取整的 3% 跟設定差不多，不改寫成 60（不會被吸到 20 的倍數）', () => {
        useUIStore.setState({ masterVolume: 5 });
        useStreamStore.getState().updateStream(ID, { volume: 68 });
        expect(syncAudioDrift(ID, { volume: 3, muted: false })).toBe(true);
        expect(cur().volume).toBe(68);
    });

    it('播放器內解除靜音：只寫靜音，不拿播放器記住的舊音量改寫每路音量', () => {
        useUIStore.setState({ masterVolume: 5 });
        useStreamStore.getState().updateStream(ID, { volume: 68, isMuted: true });
        expect(syncAudioDrift(ID, { volume: 1, muted: false })).toBe(true);
        expect(cur().isMuted).toBe(false);
        expect(cur().volume).toBe(68);
    });

    it('總音量 0、播放器被拉出聲音：回 false 壓回無聲', () => {
        useUIStore.setState({ masterVolume: 0 });
        expect(syncAudioDrift(ID, { volume: 30, muted: false })).toBe(false);
        expect(cur().volume).toBe(100);
    });

    it('靜音中、播放器記住的音量比總音量高時解除靜音：照常寫入解除，只略過音量', () => {
        useStreamStore.getState().updateStream(ID, { isMuted: true });
        expect(syncAudioDrift(ID, { volume: 100, muted: false })).toBe(true);
        expect(cur().isMuted).toBe(false);
        expect(cur().volume).toBe(100);
    });

    it('總音量 0 時解除靜音：只寫靜音、不換算音量', () => {
        useStreamStore.getState().updateStream(ID, { isMuted: true });
        useUIStore.setState({ masterVolume: 0 });
        expect(syncAudioDrift(ID, { volume: 30, muted: false })).toBe(true);
        expect(cur().isMuted).toBe(false);
        expect(cur().volume).toBe(100);
    });
});
