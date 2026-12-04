/** 登入頁的去與回：進登入頁前記下目前網址，登入完成（含驗證碼）或按返回時回去 */
import { useUIStore } from '../../store/useUIStore';
import { pathToPage } from '../../config/routes';

const RETURN_KEY = 'ms_login_return';

export function goToLogin(): void {
    const { page, closeModal, setPage } = useUIStore.getState();
    if (page === 'login') return;
    try {
        sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search + window.location.hash);
    } catch { /* 無痕模式：登入後回設定頁 */ }
    closeModal('favorites');
    setPage('login');
}

/** 站內切頁、不重新載入：畫布上的直播才不會被清掉 */
export function leaveLogin(): void {
    let target: URL | null = null;
    try {
        const saved = sessionStorage.getItem(RETURN_KEY);
        sessionStorage.removeItem(RETURN_KEY);
        if (saved) target = new URL(saved, window.location.origin);
    } catch { /* 沒有或壞掉：回設定頁 */ }
    const page = target?.origin === window.location.origin ? pathToPage(target.pathname) : 'not-found';
    if (!target || page === 'not-found' || page === 'login') {
        useUIStore.getState().setPage('settings');
        return;
    }
    window.history.replaceState(null, '', target.pathname + target.search + target.hash);
    useUIStore.getState().setPage(page);
}
