/** 每路音量與總音量的寫入動作（規則見 utils/audioLevels 檔頭）。面板、播放器回寫、手機版共用 */
import { useStreamStore } from './useStreamStore';
import { useUIStore } from './useUIStore';
import { materializeLevel, roundStoredLevel, scaleLevels, streamLevel } from '../utils/audioLevels';
import type { StreamData } from '../utils/streamUtils';

// 總音量拉到 0 前的值：從 0 拉回來時照這個比例恢復（重新整理後沒有，就以最大聲那一路當基準）
let lastNonZeroMaster: number | null = null;

/** 設定某一路的實際音量；比總音量還大聲時總音量跟著升上去，其他路聽到的不變 */
export function setStreamLevel(streamId: number, level: number): void {
    const master = useUIStore.getState().masterVolume;
    const target = roundStoredLevel(level);
    const streams = useStreamStore.getState().streams;
    if (!streams.some(s => s.id === streamId)) return;
    const next = streams.map(s => (s.id === streamId
        ? { ...materializeLevel(s, master), level: target }
        : materializeLevel(s, master)) as StreamData);
    useStreamStore.setState({ streams: next });
    if (target > master) useUIStore.getState().setMasterVolume(Math.min(100, Math.ceil(target)));
}

/** 拉總音量：所有路等比例一起變。拉到 0 各路數字保留（靜音由呼叫端處理），從 0 拉回照靜音前的比例恢復 */
export function setMasterLevel(newMaster: number): void {
    const ui = useUIStore.getState();
    const old = ui.masterVolume;
    const to = Math.max(0, Math.min(100, newMaster));
    const streams = useStreamStore.getState().streams.map(s => materializeLevel(s, old) as StreamData);
    let next = streams;
    if (to > 0) {
        const levels = streams.map(s => s.level ?? 0);
        const ref = old > 0 ? old : (lastNonZeroMaster ?? Math.max(0, ...levels));
        if (ref > 0) {
            const scaled = scaleLevels(levels, ref, to);
            next = streams.map((s, i) => ({ ...s, level: scaled[i] }));
        }
        lastNonZeroMaster = null;
    } else if (old > 0) {
        lastNonZeroMaster = old;
    }
    useStreamStore.setState({ streams: next });
    ui.setMasterVolume(to);
}

/** 目前某一路的實際音量（舊資料自動換算） */
export function getStreamLevel(stream: { level?: number; volume?: number }): number {
    return streamLevel(stream, useUIStore.getState().masterVolume);
}

/** 測試用：清掉「拉到 0 前的總音量」記憶 */
export function __resetAudioLevelMemory(): void {
    lastNonZeroMaster = null;
}
