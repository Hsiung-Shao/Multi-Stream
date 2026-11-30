/** 播放器內部改了靜音或音量（detectAudioDrift 回報）→ 寫回 store，讓媒體控制與格子圖示顯示實況 */
import { useStreamStore } from '../../../store/useStreamStore';
import { useUIStore } from '../../../store/useUIStore';
import { toStreamVolume, type AudioState } from './audioDrift';

export function syncAudioDrift(streamId: number, actual: AudioState): void {
    const cur = useStreamStore.getState().streams.find(s => s.id === streamId);
    if (!cur) return;
    const patch: { isMuted?: boolean; volume?: number } = {};
    if (actual.muted !== (cur.isMuted ?? false)) patch.isMuted = actual.muted;
    // 靜音時播放器的音量沒有意義（我們靜音時不會設音量），只在有聲音時換算回每路音量
    if (!actual.muted) {
        const v = toStreamVolume(actual.volume, useUIStore.getState().masterVolume);
        if (v !== null && v !== (cur.volume ?? 100)) patch.volume = v;
    }
    if (patch.isMuted !== undefined || patch.volume !== undefined) useStreamStore.getState().updateStream(streamId, patch);
}
