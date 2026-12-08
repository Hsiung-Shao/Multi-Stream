// 每路音量＝實際音量、總音量＝整組等比例把手（2026-12 用戶回報「推桿 38、播放器 11%」看不懂後重新設計）
import { describe, it, expect, beforeEach } from 'vitest';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';
import { setMasterLevel, setStreamLevel, __resetAudioLevelMemory } from '../../src/store/audioLevelActions';
import { defaultNewLevel, formatLevel, materializeLevel, parseLevelInput, playerVolume, streamLevel } from '../../src/utils/audioLevels';

const mk = (id: number, extra: Record<string, unknown>) =>
    ({ id, platform: 'twitch', channelId: `c${id}`, videoId: '', originalUrl: '', chatVisible: true, isMuted: false, ...extra }) as never;
const levels = () => useStreamStore.getState().streams.map(s => s.level);
const master = () => useUIStore.getState().masterVolume;

// 使用者舉的例子：總音量 20、A=80、B=2、C=2（舊格式）
const setupLegacy = () => {
    useUIStore.setState({ masterVolume: 20, masterMuted: false });
    useStreamStore.setState({ streams: [mk(1, { volume: 80 }), mk(2, { volume: 2 }), mk(3, { volume: 2 })] });
};

beforeEach(() => { __resetAudioLevelMemory(); });

describe('舊資料換算（聽起來跟改版前一樣）', () => {
    it('總音量 20、A=80、B=2、C=2 → 實際 16、0.4、0.4', () => {
        expect(streamLevel({ volume: 80 }, 20)).toBe(16);
        expect(streamLevel({ volume: 2 }, 20)).toBe(0.4);
    });

    it('轉成新格式：寫 level、拿掉 volume', () => {
        const s = materializeLevel({ id: 1, volume: 80 }, 20);
        expect(s).toEqual({ id: 1, level: 16 });
    });

    it('沒有音量欄位的舊資料當推桿 100', () => {
        expect(streamLevel({}, 30)).toBe(30);
    });
});

describe('拉總音量＝所有路等比例一起變', () => {
    it('20 → 10：16→8、0.4→0.2；拉回 20 完全恢復', () => {
        setupLegacy();
        setMasterLevel(10);
        expect(levels()).toEqual([8, 0.2, 0.2]);
        expect(master()).toBe(10);
        setMasterLevel(20);
        expect(levels()).toEqual([16, 0.4, 0.4]);
    });

    it('來回拉很多次比例不跑掉', () => {
        setupLegacy();
        for (const m of [1, 37, 3, 99, 7, 20]) setMasterLevel(m);
        expect(levels()).toEqual([16, 0.4, 0.4]);
    });

    it('拉到 0：各路數字保留；再拉回 20 照原比例恢復', () => {
        setupLegacy();
        setMasterLevel(0);
        expect(levels()).toEqual([16, 0.4, 0.4]);
        expect(master()).toBe(0);
        setMasterLevel(20);
        expect(levels()).toEqual([16, 0.4, 0.4]);
    });

    it('總音量 0 時重新整理（記憶沒了）：以最大聲那一路為基準恢復比例', () => {
        useUIStore.setState({ masterVolume: 0 });
        useStreamStore.setState({ streams: [mk(1, { level: 16 }), mk(2, { level: 0.4 })] });
        setMasterLevel(32);
        expect(levels()).toEqual([32, 0.8]);
    });
});

describe('單獨調某一路', () => {
    it('A 調到 10：只有 A 變，總音量不動', () => {
        setupLegacy();
        setStreamLevel(1, 10);
        expect(levels()).toEqual([10, 0.4, 0.4]);
        expect(master()).toBe(20);
    });

    it('A 拉到 30（超過總音量 20）：總音量升到 30，B、C 聽到的不變', () => {
        setupLegacy();
        setStreamLevel(1, 30);
        expect(levels()).toEqual([30, 0.4, 0.4]);
        expect(master()).toBe(30);
    });

    it('拉到小數（30.4）時總音量取整往上（31）', () => {
        setupLegacy();
        setStreamLevel(1, 30.4);
        expect(master()).toBe(31);
    });
});

describe('新增一路的預設音量', () => {
    it('不超過目前總音量', () => {
        expect(defaultNewLevel(20)).toBe(20);
        expect(defaultNewLevel(80)).toBe(50);
        expect(defaultNewLevel(0)).toBe(50);
    });
});

describe('每路不可比總音量大聲（套用其他裝置的布局等）', () => {
    it('帶進 level 60、目前總音量 20：總音量升到 60', () => {
        useUIStore.setState({ masterVolume: 20, masterMuted: false });
        useStreamStore.setState({ streams: [mk(1, { level: 60 })] });
        expect(master()).toBe(60);
    });

    it('總音量 0（全部靜音中）不動', () => {
        useUIStore.setState({ masterVolume: 0, masterMuted: true });
        useStreamStore.setState({ streams: [mk(1, { level: 60 })] });
        expect(master()).toBe(0);
    });
});

describe('顯示與輸入', () => {
    it('顯示跟播放器一樣：整數，有聲音至少 1（存的 0.4 顯示 1）', () => {
        expect(formatLevel(0.4)).toBe('1');
        expect(formatLevel(0.02)).toBe('1');
        expect(formatLevel(0)).toBe('0');
        expect(formatLevel(16.8)).toBe('17');
    });

    it('輸入：0.4→1（不會變靜音）、0→0、2.6→3、150→100、abc→null', () => {
        expect(parseLevelInput('0.4')).toBe(1);
        expect(parseLevelInput('0')).toBe(0);
        expect(parseLevelInput('2.6')).toBe(3);
        expect(parseLevelInput('150')).toBe(100);
        expect(parseLevelInput('abc')).toBeNull();
        expect(parseLevelInput(' ')).toBeNull();
    });

    it('播放器收到的值：取整且有聲音至少 1（Twitch 實測 0.4% 會變 0＝沒聲音）', () => {
        expect(playerVolume(0.4)).toBe(1);
        expect(playerVolume(16.6)).toBe(17);
        expect(playerVolume(0)).toBe(0);
    });
});
