/**
 * 部署後還開著的舊分頁：HTML 與已載入的程式是舊版，切頁時去抓舊檔名的 chunk，新部署已經沒有 → 動態 import 失敗。
 * 沒處理的話 React 會卸掉整棵樹留下黑畫面（2026-12-11 升 vite 8 後所有檔名一起換掉，使用者在隱私權頁碰到）。
 * 這類錯誤重新整理一次就好：拿到新版 HTML 就會引用新檔名。
 */

const RELOAD_KEY = 'ms_stale_chunk_reload_at';
/** 這段時間內已經為此重整過，就不再自動重整（新版也載不到時避免無限重整） */
const RELOAD_GUARD_MS = 10_000;

/** 各瀏覽器的動態 import 失敗訊息：Chrome／Edge、Safari、Firefox，以及 CSS 預載失敗 */
const CHUNK_ERROR_PATTERN =
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

export function isChunkLoadError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? '');
    return CHUNK_ERROR_PATTERN.test(message);
}

/** 重整並回傳 true；最近才為此重整過（或儲存被封鎖）就不動作、回傳 false，交給呼叫端顯示錯誤畫面 */
export function reloadForStaleChunk(now: number = Date.now()): boolean {
    try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (now - last < RELOAD_GUARD_MS) return false;
        sessionStorage.setItem(RELOAD_KEY, String(now));
    } catch {
        return false;
    }
    window.location.reload();
    return true;
}

/** vite 的預載失敗事件：能重整就攔下錯誤，不讓它往上丟 */
export function installStaleChunkReload(): void {
    window.addEventListener('vite:preloadError', (event) => {
        if (reloadForStaleChunk()) event.preventDefault();
    });
}
