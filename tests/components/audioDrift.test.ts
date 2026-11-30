// 播放器內音量／靜音偏移偵測（D1–D4，只依介面規格撰寫）
import { describe, it, expect } from 'vitest';
import {
    detectAudioDrift,
    toStreamVolume,
    DRIFT_GRACE_MS,
    DRIFT_VOLUME_TOLERANCE,
    type DriftState,
} from '../../src/components/Canvas/WindowParts/audioDrift';

const base = (volume: number, appliedAt = 0): DriftState => ({
    applied: { volume, muted: false },
    appliedAt,
    pending: null,
});

describe('detectAudioDrift', () => {
    it('常數：寬限 1500ms、音量容差 2', () => {
        expect(DRIFT_GRACE_MS).toBe(1500);
        expect(DRIFT_VOLUME_TOLERANCE).toBe(2);
    });

    it('D1 播放器內靜音：第一次讀到不回報，連兩次才回報並更新 applied', () => {
        const r1 = detectAudioDrift(base(50), { volume: 50, muted: true }, 5000);
        expect(r1.report).toBeNull();
        expect(r1.next.pending).toEqual({ volume: 50, muted: true });

        const r2 = detectAudioDrift(r1.next, { volume: 50, muted: true }, 6000);
        expect(r2.report).toEqual({ volume: 50, muted: true });
        expect(r2.next.applied).toEqual({ volume: 50, muted: true });
        expect(r2.next.pending).toBeNull();
    });

    it('D1 兩次讀值不一致：不回報，pending 換成最新讀值', () => {
        const r1 = detectAudioDrift(base(50), { volume: 50, muted: true }, 5000);
        const r2 = detectAudioDrift(r1.next, { volume: 70, muted: false }, 6000);
        expect(r2.report).toBeNull();
        expect(r2.next.pending).toEqual({ volume: 70, muted: false });
    });

    it('D1 中途讀回與 applied 相同：pending 被清掉，之後要重新連讀兩次', () => {
        const r1 = detectAudioDrift(base(50), { volume: 50, muted: true }, 5000);
        const r2 = detectAudioDrift(r1.next, { volume: 50, muted: false }, 6000);
        expect(r2.report).toBeNull();
        expect(r2.next.pending).toBeNull();
        const r3 = detectAudioDrift(r2.next, { volume: 50, muted: true }, 7000);
        expect(r3.report).toBeNull();
    });

    it('D2 套用後 1.5 秒內讀到不同值：不回報且 pending 清成 null', () => {
        const state: DriftState = { ...base(50, 1000), pending: { volume: 50, muted: true } };
        const r = detectAudioDrift(state, { volume: 50, muted: true }, 2000);
        expect(r.report).toBeNull();
        expect(r.next.pending).toBeNull();
    });

    it('D2 剛好滿 1.5 秒：不再算寬限，開始累計 pending', () => {
        const r = detectAudioDrift(base(50, 1000), { volume: 50, muted: true }, 2500);
        expect(r.report).toBeNull();
        expect(r.next.pending).toEqual({ volume: 50, muted: true });
    });

    it('D3 音量差 1 不算偏移：連讀兩次 51 都不回報', () => {
        const r1 = detectAudioDrift(base(50), { volume: 51, muted: false }, 5000);
        expect(r1.report).toBeNull();
        expect(r1.next.pending).toBeNull();
        const r2 = detectAudioDrift(r1.next, { volume: 51, muted: false }, 6000);
        expect(r2.report).toBeNull();
    });

    it('D3 音量差剛好 2 仍不算偏移', () => {
        const r1 = detectAudioDrift(base(50), { volume: 52, muted: false }, 5000);
        const r2 = detectAudioDrift(r1.next, { volume: 52, muted: false }, 6000);
        expect(r1.report).toBeNull();
        expect(r2.report).toBeNull();
    });

    it('D3 音量差超過容差：連讀兩次 60 時第二次回報', () => {
        const r1 = detectAudioDrift(base(50), { volume: 60, muted: false }, 5000);
        expect(r1.report).toBeNull();
        const r2 = detectAudioDrift(r1.next, { volume: 60, muted: false }, 6000);
        expect(r2.report).toEqual({ volume: 60, muted: false });
        expect(r2.next.applied).toEqual({ volume: 60, muted: false });
    });
});

describe('toStreamVolume', () => {
    it('D4 實際 40、總音量 50：換算成 80', () => {
        expect(toStreamVolume(40, 50)).toBe(80);
    });

    it('D4 總音量 0：無法換算回 null', () => {
        expect(toStreamVolume(40, 0)).toBeNull();
    });

    it('D4 實際 90、總音量 50：超過上限夾成 100', () => {
        expect(toStreamVolume(90, 50)).toBe(100);
    });
});
