/** 播放器內部改了靜音或音量（detectAudioDrift 回報）→ 寫回 store，讓媒體控制與格子圖示顯示實況 */
import { useStreamStore } from '../../../store/useStreamStore';
import { useUIStore } from '../../../store/useUIStore';
import { toStreamVolume, type AudioState } from './audioDrift';

/** 回 false＝不採用（播放器音量超過總音量上限），呼叫端要把播放器拉回目前設定 */
export function syncAudioDrift(streamId: number, actual: AudioState): boolean {
    const cur = useStreamStore.getState().streams.find(s => s.id === streamId);
    if (!cur) return true;
    const patch: { isMuted?: boolean; volume?: number } = {};
    const mutedChanged = actual.muted !== (cur.isMuted ?? false);
    if (mutedChanged) patch.isMuted = actual.muted;
    // 靜音時播放器的音量沒有意義（我們靜音時不會設音量），只在有聲音時換算回每路音量
    if (!actual.muted) {
        const master = useUIStore.getState().masterVolume;
        if (master > 0 && actual.volume > master) {
            // 總音量是上限：播放器被調得比它大，store 表達不了。
            // 同時解除了靜音就照常寫入解除（音量 effect 會用換算後的值把播放器拉回上限內）；只調音量就回 false 讓呼叫端拉回
            if (!mutedChanged) return false;
        } else {
            const v = toStreamVolume(actual.volume, master);
            if (v !== null && v !== (cur.volume ?? 100)) patch.volume = v;
        }
    }
    if (patch.isMuted !== undefined || patch.volume !== undefined) useStreamStore.getState().updateStream(streamId, patch);
    return true;
}
