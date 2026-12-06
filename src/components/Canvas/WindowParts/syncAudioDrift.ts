/** 播放器內部改了靜音或音量（detectAudioDrift 回報）→ 寫回 store，讓媒體控制與格子圖示顯示實況 */
import { useStreamStore } from '../../../store/useStreamStore';
import { useUIStore } from '../../../store/useUIStore';
import { DRIFT_VOLUME_TOLERANCE, toStreamVolume, type AudioState } from './audioDrift';

/**
 * 總音量是「壓制」：播放器實際音量＝每路音量 × 總音量 ÷ 100。播放器只有一個音量旋鈕，顯示的是壓完的值，
 * 所以使用者在播放器裡拉的音量要換算回每路音量（總音量 5 時拉到 4% ＝ 每路 80）。
 * 拉得比總音量還高：每路音量開到 100（壓制後就是總音量），調整照樣生效，不退回原值（2026-12 使用者回報「調了又跑回去」）。
 *
 * 回 false＝store 沒變、但播放器不是設定該有的音量，呼叫端要把播放器套回目前設定。
 */
export function syncAudioDrift(streamId: number, actual: AudioState): boolean {
    const cur = useStreamStore.getState().streams.find(s => s.id === streamId);
    if (!cur) return true;
    const master = useUIStore.getState().masterVolume;
    const curVolume = cur.volume ?? 100;
    const patch: { isMuted?: boolean; volume?: number } = {};
    const mutedChanged = actual.muted !== (cur.isMuted ?? false);
    if (mutedChanged) patch.isMuted = actual.muted;
    // 只有「有聲音且靜音沒變」才看音量：靜音時我們不設音量，播放器記住的是舊值；
    // 剛解除靜音時它也是舊值（例如靜音期間改過總音量），交給音量 effect 用設定值重新套用
    let overCap = false;
    if (!actual.muted && !mutedChanged) {
        const expected = (curVolume * master) / 100;
        // 跟設定換算出的實際音量差不多就不動：總音量很低時換算誤差大（總音量 5 時 1% ＝ 每路 20），不能拿來改寫
        if (Math.abs(actual.volume - expected) > DRIFT_VOLUME_TOLERANCE) {
            overCap = actual.volume > master;
            const v = toStreamVolume(actual.volume, master);
            if (v !== null && v !== curVolume) patch.volume = v;
        }
    }
    if (patch.isMuted !== undefined || patch.volume !== undefined) useStreamStore.getState().updateStream(streamId, patch);
    // 超過總音量而每路已經是 100（或總音量 0 換算不了）：store 沒變、音量 effect 不會跑，要呼叫端把播放器壓回總音量
    return !(overCap && patch.volume === undefined);
}
