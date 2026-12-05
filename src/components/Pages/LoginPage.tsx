import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../ui/button';
import { RouteLink } from '../Navigation/RouteLink';
import { SiteFooter } from '../SiteFooter';
import { useAuthStore, signIn, signOut, PROVIDERS, type AuthProvider } from '../../features/auth/authStore';
import { MfaPrompt } from '../../features/auth/TwoFactor';
import { leaveLogin } from '../../features/auth/loginReturn';

// 開了兩步驟驗證的帳號用同 Email 的另一個平台登入，自動綁定被資料庫擋下時 GoTrue 回的錯誤碼
const AUTOLINK_BLOCKED = ['unexpected_failure', 'server_error'];

function LoginButtons() {
    const { t } = useTranslation('common');
    const [busy, setBusy] = useState<AuthProvider | null>(null);
    const [failed, setFailed] = useState(false);
    // 從平台按上一頁回來，瀏覽器可能還原離開時的畫面：按鈕要能再按
    useEffect(() => {
        const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(null); };
        window.addEventListener('pageshow', onShow);
        return () => window.removeEventListener('pageshow', onShow);
    }, []);
    return (
        <div className="flex flex-col gap-2">
            {failed && <p role="alert" className="text-sm text-red-500">{t('auth.sign_in_failed')}</p>}
            {PROVIDERS.map(p => (
                <Button
                    key={p.id}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => { setBusy(p.id); setFailed(false); signIn(p.id).catch(() => { setBusy(null); setFailed(true); }); }}
                    className="w-full text-white"
                    style={{ background: p.color }}
                >
                    {t('auth.sign_in_with', { provider: p.label })}
                </Button>
            ))}
        </div>
    );
}

/** /login：選平台登入 → 有開兩步驟驗證就輸入驗證碼 → 完成後自動回到原本的頁面 */
export function LoginPage() {
    const { t } = useTranslation('common');
    const { status, kicked, signInError } = useAuthStore();
    useEffect(() => { if (status === 'authed') leaveLogin(); }, [status]);
    const loading = status === 'unknown' || status === 'authed';
    return (
        <div className="flex min-h-svh flex-col bg-background text-foreground">
            <header className="flex h-14 items-center border-b border-border px-4 md:px-8">
                <button type="button" onClick={leaveLogin} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    {t('auth.login_back')}
                </button>
            </header>
            <main className="mx-auto w-full max-w-sm flex-1 space-y-4 px-4 py-12">
                <h1 className="text-2xl font-medium">{t(status === 'mfa' ? 'auth.tfa_title' : 'auth.sign_in')}</h1>
                {loading && <p role="status" className="text-sm text-muted-foreground">{t('auth.sub_loading')}</p>}
                {status === 'anon' && (
                    <>
                        {kicked && <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t('auth.kicked')}</p>}
                        {signInError && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">{t(AUTOLINK_BLOCKED.includes(signInError) ? 'auth.sign_in_failed_autolink' : 'auth.sign_in_failed')}</p>}
                        <p className="text-sm text-muted-foreground">{t('auth.sign_in_desc')}</p>
                        <LoginButtons />
                        <p className="text-xs text-muted-foreground">
                            {t('auth.legal_note')}{' '}
                            <RouteLink to="terms" target="_blank" rel="noopener" className="underline hover:text-foreground">{t('landing.footer.terms')}</RouteLink>
                            {' · '}
                            <RouteLink to="privacy" target="_blank" rel="noopener" className="underline hover:text-foreground">{t('landing.footer.privacy')}</RouteLink>
                        </p>
                    </>
                )}
                {status === 'mfa' && (
                    <>
                        <MfaPrompt />
                        <Button type="button" variant="ghost" onClick={() => { void signOut(); }}>{t('auth.sign_in_cancel')}</Button>
                    </>
                )}
            </main>
            <SiteFooter analyticsCategory="LoginPage" />
        </div>
    );
}
