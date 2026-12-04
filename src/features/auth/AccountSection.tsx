/** 設定頁的「帳號」卡片：未登入顯示三種登入方式；已登入顯示名稱、登出、刪除帳號 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { useAuthStore, signIn, signOut, deleteAccount, type AuthProvider } from './authStore';
import { useSyncStatus, resolveAccountSwitch } from '../favorites/cloudSync/syncEngine';
import { LinkedProviders, MySubmissions } from './AccountExtras';
import { MfaPrompt, TwoFactorSection } from './TwoFactor';

/** 收藏同步狀態；本機收藏屬於另一個帳號時讓使用者選併入或改用雲端 */
function SyncStatus() {
    const { t } = useTranslation('common');
    const state = useSyncStatus(s => s.state);
    if (state === 'needs_mfa') return <MfaPrompt />;
    if (state === 'needs_choice') {
        return (
            <div role="alert" className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <p className="text-sm text-foreground">{t('auth.sync_other_account')}</p>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => { void resolveAccountSwitch('merge'); }}>{t('auth.sync_merge_here')}</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => { void resolveAccountSwitch('cloud'); }}>{t('auth.sync_use_cloud')}</Button>
                </div>
            </div>
        );
    }
    if (state === 'idle') return null;
    return <p className={state === 'error' ? 'text-sm text-red-500' : 'text-xs text-muted-foreground'}>{t(`auth.sync_${state}`)}</p>;
}

const PROVIDERS: { id: AuthProvider; label: string; color: string }[] = [
    { id: 'twitch', label: 'Twitch', color: '#9146FF' },
    { id: 'google', label: 'Google', color: '#4285F4' },
    { id: 'discord', label: 'Discord', color: '#5865F2' },
];

export function LoginButtons() {
    const { t } = useTranslation('common');
    const [busy, setBusy] = useState<AuthProvider | null>(null);
    const [failed, setFailed] = useState(false);
    return (
        <div className="flex flex-wrap gap-2">
            {failed && <p role="alert" className="w-full text-sm text-red-500">{t('auth.sign_in_failed')}</p>}
            {PROVIDERS.map(p => (
                <Button
                    key={p.id}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => { setBusy(p.id); signIn(p.id).catch(() => { setBusy(null); setFailed(true); }); }}
                    className="text-white"
                    style={{ background: p.color }}
                >
                    {t('auth.sign_in_with', { provider: p.label })}
                </Button>
            ))}
        </div>
    );
}

// 開了兩步驟驗證的帳號用同 Email 的另一個平台登入，自動綁定被資料庫擋下時 GoTrue 回的錯誤碼
const AUTOLINK_BLOCKED = ['unexpected_failure', 'server_error'];

export function AccountSection() {
    const { t } = useTranslation('common');
    const { status, user, kicked, signInError } = useAuthStore();
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteFailed, setDeleteFailed] = useState<false | 'failed' | 'mfa'>(false);

    if (status !== 'authed' || !user) {
        return (
            <div className="space-y-3">
                {kicked && <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">{t('auth.kicked')}</p>}
                {signInError && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-foreground">{t(AUTOLINK_BLOCKED.includes(signInError) ? 'auth.sign_in_failed_autolink' : 'auth.sign_in_failed')}</p>}
                <p className="text-sm text-muted-foreground">{t('auth.sign_in_desc')}</p>
                <LoginButtons />
            </div>
        );
    }
    // email 是 Supabase 自動綁定的身分、站上沒有 Email 登入，不算可用的登入方式
    const providers = user.providers.filter(p => p !== 'email');
    const providerNames = PROVIDERS.filter(p => providers.includes(p.id)).map(p => p.label).join(' / ');
    const confirmDelete = async () => {
        setDeleting(true);
        const r = await deleteAccount();
        setDeleting(false);
        if (r === true) toast(t('auth.deleted'));
        else setDeleteFailed(r === 'mfa' ? 'mfa' : 'failed');
    };
    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3">
                {user.avatarUrl && <img src={user.avatarUrl} alt="" className="size-10 rounded-full" referrerPolicy="no-referrer" />}
                <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{user.displayName}</p>
                    {providerNames && <p className="truncate text-xs text-muted-foreground">{t('auth.signed_in_via', { providers: providerNames })}</p>}
                </div>
            </div>
            <SyncStatus />
            <LinkedProviders providers={providers} />
            {/* 換帳號時整塊重來：不能留著上一個帳號的備援碼或 QR code */}
            <TwoFactorSection key={user.id} />
            <MySubmissions />
            <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => { void signOut(); }}>{t('auth.sign_out')}</Button>
                <Button type="button" variant="ghost" className="text-red-500 hover:text-red-400" disabled={deleting} onClick={() => { setDeleteFailed(false); setConfirmOpen(true); }}>
                    {t(deleting ? 'auth.deleting' : 'auth.delete_account')}
                </Button>
            </div>
            {deleteFailed && <p role="alert" className="text-sm text-red-500">{t(deleteFailed === 'mfa' ? 'auth.delete_needs_mfa' : 'auth.delete_failed')}</p>}
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('auth.delete_confirm_title')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('auth.delete_confirm_desc')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('auth.cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-red-600 hover:bg-red-500"
                            onClick={() => { void confirmDelete(); }}
                        >
                            {t('auth.delete_account')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
