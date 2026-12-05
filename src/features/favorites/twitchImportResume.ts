/** 重新授權 Twitch 會整頁跳轉；回來後靠這個旗標把匯入畫面打開。零 import：App 首屏會讀它 */
const RESUME_KEY = 'ms_twitch_import_resume';

/** 記下授權前的本站帳號：回來後比對有沒有換到別的帳號 */
export function markTwitchImportResume(userId: string): void {
    try { sessionStorage.setItem(RESUME_KEY, userId); } catch { /* 無痕模式：回來後自己點進匯入 */ }
}

/** 授權前的帳號 id；沒有旗標回 null */
export function takeTwitchImportResume(): string | null {
    try {
        const v = sessionStorage.getItem(RESUME_KEY);
        if (v) sessionStorage.removeItem(RESUME_KEY);
        return v || null;
    } catch {
        return null;
    }
}
