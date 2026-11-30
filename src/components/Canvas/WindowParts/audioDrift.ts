/**
 * 播放器內部改了靜音或音量（使用者點 Twitch／YouTube 自己的按鈕）時，偵測出來回寫 store。
 * Twitch、YouTube 嵌入 API 都沒有音量變更事件，只能定時讀快取值比對「上次套用的值」。
 */

export interface AudioState { volume: number; muted: boolean }
export interface DriftState { applied: AudioState; appliedAt: number; pending: AudioState | null }

/** 套用後這段時間內的讀值不算：Twitch 一律先靜音建立、就緒後才開聲音，套用也是非同步生效 */
export const DRIFT_GRACE_MS = 1500;
/** 音量差在這以內視為相同，避免四捨五入來回 */
export const DRIFT_VOLUME_TOLERANCE = 2;

const same = (a: AudioState, b: AudioState) =>
    a.muted === b.muted && Math.abs(a.volume - b.volume) <= DRIFT_VOLUME_TOLERANCE;

/** 連續兩次讀到相同的差異才回報，避免讀到過渡值而閃動 */
export function detectAudioDrift(state: DriftState, read: AudioState, now: number): { report: AudioState | null; next: DriftState } {
    if (now - state.appliedAt < DRIFT_GRACE_MS || same(read, state.applied)) {
        return { report: null, next: { ...state, pending: null } };
    }
    if (state.pending && same(read, state.pending)) {
        return { report: read, next: { applied: read, appliedAt: state.appliedAt, pending: null } };
    }
    return { report: null, next: { ...state, pending: read } };
}

/** 播放器實際音量 → store 的每路音量（播放器音量＝每路音量 × 總音量 ÷ 100）；總音量 0 時無法換算 */
export function toStreamVolume(actual: number, master: number): number | null {
    if (master <= 0) return null;
    return Math.max(0, Math.min(100, Math.round((actual * 100) / master)));
}

/**
 * 「變靜音」要頁面被使用者互動過才算使用者操作：沒互動過的頁面，瀏覽器會擋自動播放聲音，
 * 播放器被迫維持靜音，不能當成使用者按的（否則會寫進 store 並存檔，之後解除全部靜音也救不回）。
 * 使用者在播放器 iframe 裡點擊，互動狀態也會傳到上層頁面，所以真的在播放器裡按的靜音不受影響。
 */
export function isUserDrift(report: AudioState, applied: AudioState, appliedActivated: boolean, nowActivated = false): boolean {
    // 「現在已互動」也算：頁面上的互動會先重新套用（StreamIframe 的首次互動監聽），
    // 走到這裡還「現在已互動」的，互動只會來自播放器 iframe 內，也就是使用者自己在播放器裡按的
    if (report.muted && !applied.muted) return appliedActivated || nowActivated;
    return true;
}
