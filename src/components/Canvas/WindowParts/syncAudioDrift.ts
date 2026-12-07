/** 播放器內部改了靜音或音量（detectAudioDrift 回報）→ 寫回 store，讓媒體控制與格子圖示顯示實況 */
import { useStreamStore } from '../../../store/useStreamStore';
import { getStreamLevel, setStreamLevel } from '../../../store/audioLevelActions';
import { playerVolume } from '../../../utils/audioLevels';
import { DRIFT_VOLUME_TOLERANCE, type AudioState } from './audioDrift';

/**
 * 每路音量就是播放器的實際音量（2026-12 起），播放器裡拉到多少，那一路就寫成多少；
 * 比總音量還大聲時總音量跟著升上去（setStreamLevel），不會再被拉回。
 * 回傳值保留給呼叫端：一律 true（store 已反映播放器的狀態，不需要把播放器套回設定）。
 */
export function syncAudioDrift(streamId: number, actual: AudioState): boolean {
    const cur = useStreamStore.getState().streams.find(s => s.id === streamId);
    if (!cur) return true;
    const mutedChanged = actual.muted !== (cur.isMuted ?? false);
    if (mutedChanged) {
        // 靜音狀態變了只寫靜音：靜音時我們不設音量，播放器記住的是舊值，剛解除靜音時讀到的也是舊值
        useStreamStore.getState().updateStream(streamId, { isMuted: actual.muted });
        return true;
    }
    if (actual.muted) return true;
    // 跟播放器該有的值（取整、最低 1）差不多就不動，免得取整被當成使用者調整（0.4 播成 1 不能被寫成 1）
    const expected = playerVolume(getStreamLevel(cur));
    if (Math.abs(actual.volume - expected) > DRIFT_VOLUME_TOLERANCE) setStreamLevel(streamId, actual.volume);
    return true;
}
