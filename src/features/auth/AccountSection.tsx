/** 設定頁的「帳號」區：未登入顯示往登入頁的按鈕；已登入顯示名稱、登出、刪除帳號 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { AppConfirmDialog, dangerGhostClass } from '../../components/ui/app-dialog';
import { cn } from '../../components/ui/utils';
import { useAuthStore, signOut, deleteAccount, PROVIDERS } from './authStore';
import { useSyncStatus, resolveAccountSwitch } from '../favorites/cloudSync/syncEngine';
import { LinkedProviders, MySubmissions } from './AccountExtras';
import { TwoFactorSection } from './TwoFactor';
import { goToLogin } from './loginReturn';

// 長按鈕文字（各語言的同步選項）要能換行，窄螢幕才不會撐出去
const wrapButtonClass = 'h-auto min-h-8 max-w-full shrink whitespace-normal py-1.5 text-left';

/** 收藏同步狀態（放在個人資料列）；本機收藏屬於另一個帳號時讓使用者選併入或改用雲端 */
function SyncStatus() {
    const { t } = useTranslation('common');
    const state = useSyncStatus(s => s.state);
    if (state === 'needs_choice') {
        return (
            <div role="alert" className="flex w-full gap-2.5 rounded-[10px] border border-amber-500/40 bg-amber-500/10 p-3">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 flex-1 space-y-2.5">
                    <p className="text-[13px] leading-5 text-foreground">{t('auth.sync_other_account')}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" className={wrapButtonClass} onClick={() => { void resolveAccountSwitch('merge'); }}>{t('auth.sync_merge_here')}</Button>
                        <Button type="button" size="sm" variant="outline" className={wrapButtonClass} onClick={() => { void resolveAccountSwitch('cloud'); }}>{t('auth.sync_use_cloud')}</Button>
                    </div>
                </div>
            </div>
        );
    }
    if (state === 'idle') return null;
    return (
        <p role="status" className={cn('flex max-w-full items-center gap-1.5 text-xs', state === 'error' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground')}>
            {state === 'ok' && <Check aria-hidden="true" className="size-3.5 shrink-0" />}
            {state === 'syncing' && <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />}
            {t(`auth.sync_${state}`)}
        </p>
    );
}

export function AccountSection() {
    const { t } = useTranslation('common');
    const { status, user, kicked } = useAuthStore();
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteFailed, setDeleteFailed] = useState(false);
    // 登入狀態或帳號換了：確認框不能留到下一次登入或別的帳號
    useEffect(() => { setConfirmOpen(false); }, [status, user?.id]);

    if (status !== 'authed' || !user) {
        return (
            <div className="py-5">
                <div data-slot="account-signed-out" className="flex flex-col items-start gap-4 rounded-xl border border-border p-5">
                    {kicked && <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">{t('auth.kicked')}</p>}
                    <p className="text-sm text-muted-foreground">{t(status === 'mfa' ? 'auth.mfa_needs_toast' : 'auth.sign_in_desc')}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" onClick={goToLogin}>{t(status === 'mfa' ? 'auth.mfa_needs_toast_action' : 'auth.sign_in')}</Button>
                        {status === 'mfa' && <Button type="button" size="sm" variant="ghost" onClick={() => { void signOut(); }}>{t('auth.sign_in_cancel')}</Button>}
                    </div>
                </div>
            </div>
        );
    }
    // email 是 Supabase 自動綁定的身分、站上沒有 Email 登入，不算可用的登入方式
    const providers = user.providers.filter(p => p !== 'email');
    const providerNames = PROVIDERS.filter(p => providers.includes(p.id)).map(p => p.label).join(' / ');
    const confirmDelete = async () => {
        setDeleting(true);
        setDeleteFailed(false);
        const r = await deleteAccount();
        setDeleting(false);
        if (r) {
            setConfirmOpen(false);
            toast(t('auth.deleted'));
        } else setDeleteFailed(true);
    };
    return (
        <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border py-5">
                {user.avatarUrl
                    ? <img src={user.avatarUrl} alt="" className="size-14 shrink-0 rounded-full" referrerPolicy="no-referrer" />
                    : <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-medium text-foreground">{Array.from(user.displayName ?? '')[0]?.toUpperCase()}</span>}
                <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-lg font-semibold leading-[26px] text-foreground">{user.displayName}</p>
                    {providerNames && <p className="truncate text-xs text-muted-foreground">{t('auth.signed_in_via', { providers: providerNames })}</p>}
                </div>
                <SyncStatus />
            </div>
            <div className="divide-y divide-border border-b border-border">
                <LinkedProviders providers={providers} />
                {/* 換帳號時整塊重來：不能留著上一個帳號的備援碼或 QR code */}
                <TwoFactorSection key={user.id} />
                <MySubmissions />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-5 pt-4">
                <Button type="button" size="sm" variant="outline" onClick={() => { void signOut(); }}>{t('auth.sign_out')}</Button>
                <Button type="button" size="sm" variant="ghost" className={dangerGhostClass} disabled={deleting} onClick={() => { setDeleteFailed(false); setConfirmOpen(true); }}>
                    {t(deleting ? 'auth.deleting' : 'auth.delete_account')}
                </Button>
            </div>
            {/* 刪除中不能關閉；失敗訊息留在彈窗內 */}
            <AppConfirmDialog
                open={confirmOpen}
                title={t('auth.delete_confirm_title')}
                description={t('auth.delete_confirm_desc')}
                confirmLabel={t(deleting ? 'auth.deleting' : 'auth.delete_account')}
                cancelLabel={t('auth.cancel')}
                keepOpenOnConfirm
                pending={deleting}
                error={deleteFailed ? t('auth.delete_failed') : undefined}
                onConfirm={() => { void confirmDelete(); }}
                onCancel={() => setConfirmOpen(false)}
            />
        </div>
    );
}
