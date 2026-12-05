/**
 * Twitch 授權用的是瀏覽器當下登入的 Twitch 帳號：跟原本不同的話，回來會是另一個本站帳號。
 * 擋不掉（登入在 Twitch 那邊完成），回來後講清楚。
 */
import { toast } from 'sonner';
import i18n from '../../i18n/i18n';
import { useAuthStore } from '../auth/authStore';

export function checkResumeAccount(previousUserId: string): void {
    // 登入狀態定下來才比得出結果；等驗證碼時還不知道是誰
    const check = (): boolean => {
        const { status, user } = useAuthStore.getState();
        if (status === 'unknown' || status === 'mfa') return false;
        if (user && user.id !== previousUserId) {
            toast.warning(i18n.t('favorites:twitchImport.other_account', { name: user.displayName }), { duration: Infinity, closeButton: true });
        }
        return true;
    };
    if (check()) return;
    const off = useAuthStore.subscribe(() => { if (check()) off(); });
}
