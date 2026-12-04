/** 帳號區的兩步驟驗證：啟用（掃碼）、備援碼、停用，以及登入後的驗證碼／備援碼輸入 */
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import { useAuthStore } from './authStore';
import { syncNow, useSyncStatus, verifyMfaAndSync } from '../favorites/cloudSync/syncEngine';
import {
    cancelEnroll, confirmEnroll, disableMfa, fetchMfaStatus, newBackupCodes, recoverWithBackupCode, startEnroll,
    type Enrollment, type MfaStatus,
} from './mfa';

/** 驗證碼或備援碼的輸入框；submit 回錯誤訊息的文案 key，成功回 null */
function CodeForm({ id, backup, submit }: {
    id: string;
    backup?: boolean;
    submit: (code: string) => Promise<'auth.mfa_failed' | 'auth.tfa_backup_wrong' | 'auth.tfa_backup_limited' | 'auth.tfa_failed' | null>;
}) {
    const { t } = useTranslation('common');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<Awaited<ReturnType<typeof submit>>>(null);
    const onSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const err = await submit(code).catch(() => 'auth.tfa_failed' as const);
        setBusy(false);
        setError(err);
        if (err && !backup) setCode('');
    };
    return (
        <form onSubmit={onSubmit} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={id} className="sr-only left-0 top-0">{t(backup ? 'auth.tfa_backup_code' : 'auth.mfa_code')}</label>
                <Input
                    id={id}
                    value={code}
                    onChange={e => setCode(backup ? e.target.value.slice(0, 20) : e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode={backup ? 'text' : 'numeric'}
                    autoComplete={backup ? 'off' : 'one-time-code'}
                    placeholder={backup ? 'XXXXX-XXXXX' : '000000'}
                    className={backup ? 'w-40 font-mono uppercase' : 'w-28 tabular-nums'}
                />
                <Button type="submit" size="sm" disabled={busy || (backup ? code.replace(/[\s-]/g, '').length !== 10 : code.length !== 6)}>
                    {t(backup ? 'auth.tfa_recover' : 'auth.mfa_verify')}
                </Button>
            </div>
            {error && <p role="alert" className="text-sm text-red-500">{t(error)}</p>}
        </form>
    );
}

/** 帳號開了兩步驟驗證、這次登入還沒驗證：輸入驗證碼，或拿不到驗證碼時用備援碼 */
export function MfaPrompt() {
    const { t } = useTranslation('common');
    const [backup, setBackup] = useState(false);
    const recover = async (code: string) => {
        const r = await recoverWithBackupCode(code);
        if (r !== 'ok') return r === 'wrong' ? 'auth.tfa_backup_wrong' as const : r === 'limited' ? 'auth.tfa_backup_limited' as const : 'auth.tfa_failed' as const;
        toast(t('auth.tfa_recovered'));
        await syncNow();
        return null;
    };
    return (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <p role="status" className="text-sm text-foreground">{t(backup ? 'auth.tfa_recover_desc' : 'auth.sync_needs_mfa')}</p>
            {backup
                ? <CodeForm key="backup" id="mfa-backup-code" backup submit={recover} />
                : <CodeForm key="totp" id="mfa-sync-code" submit={async code => ((await verifyMfaAndSync(code)) ? null : 'auth.mfa_failed')} />}
            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-foreground underline" onClick={() => setBackup(b => !b)}>
                {t(backup ? 'auth.tfa_use_code' : 'auth.tfa_use_backup')}
            </Button>
        </div>
    );
}

/** 備援碼只顯示這一次 */
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
    const { t } = useTranslation('common');
    return (
        <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <p role="status" className="text-sm text-foreground">{t('auth.tfa_codes_desc')}</p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm text-foreground">
                {codes.map(c => <li key={c}>{c}</li>)}
            </ul>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => {
                    Promise.resolve(navigator.clipboard?.writeText(codes.join('\n')) ?? Promise.reject(new Error('no_clipboard')))
                        .then(() => toast(t('auth.tfa_copied')), () => toast.error(t('auth.tfa_copy_failed')));
                }}>{t('auth.tfa_copy')}</Button>
                <Button type="button" size="sm" onClick={onDone}>{t('auth.tfa_codes_saved')}</Button>
            </div>
        </div>
    );
}

/** 設定頁帳號卡片的兩步驟驗證區塊 */
export function TwoFactorSection() {
    const { t } = useTranslation('common');
    const userId = useAuthStore(s => s.user?.id);
    const needsMfa = useSyncStatus(s => s.state === 'needs_mfa');
    const [status, setStatus] = useState<MfaStatus | 'locked' | 'error' | null>(null);
    const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
    const [codes, setCodes] = useState<string[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<'auth.tfa_failed' | 'auth.tfa_codes_failed' | null>(null);
    const [confirm, setConfirm] = useState<'disable' | 'codes' | null>(null);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!userId || needsMfa) return;
        let alive = true;
        void fetchMfaStatus().then(s => {
            if (!alive) return;
            setStatus(s ?? 'error');
            // 伺服器要求先驗證、同步狀態還不知道（別台剛啟用）：重新檢查，讓上方的輸入框出現
            if (s === 'locked') void syncNow();
        });
        return () => { alive = false; };
    }, [userId, needsMfa, reload]);

    const run = async (fn: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try { await fn(); } finally { setBusy(false); }
    };
    const begin = () => run(async () => {
        const e = await startEnroll();
        if (e) setEnrollment(e);
        else setError('auth.tfa_failed');
    });
    const makeCodes = async () => {
        const c = await newBackupCodes();
        if (c) setCodes(c);
        else setError('auth.tfa_codes_failed');
        setReload(n => n + 1);
    };
    const disable = () => run(async () => {
        if (!(await disableMfa())) setError('auth.tfa_failed');
        else toast(t('auth.tfa_disabled'));
        setReload(n => n + 1);
    });

    let body;
    if (needsMfa || status === 'locked') body = <p className="text-xs text-muted-foreground">{t('auth.tfa_locked')}</p>;
    else if (codes) body = <BackupCodes codes={codes} onDone={() => setCodes(null)} />;
    else if (status === null) body = <p className="text-xs text-muted-foreground">{t('auth.sub_loading')}</p>;
    else if (status === 'error') body = <p className="text-xs text-red-500">{t('auth.tfa_load_failed')}</p>;
    else if (enrollment) {
        body = (
            <div className="space-y-3 rounded-lg border border-border p-3">
                <p className="text-sm text-foreground">{t('auth.tfa_scan')}</p>
                <img src={enrollment.qr} alt={t('auth.tfa_qr_alt')} className="size-44 rounded bg-white p-2" />
                <p className="text-xs text-muted-foreground">{t('auth.tfa_secret')} <code className="break-all text-foreground">{enrollment.secret}</code></p>
                <p className="text-sm text-foreground">{t('auth.tfa_enter')}</p>
                <CodeForm id="mfa-enroll-code" submit={async code => {
                    // 確認中不能取消：驗證成功後才到的取消會把剛啟用的驗證器刪掉
                    let verified = false;
                    await run(async () => { verified = await confirmEnroll(enrollment.factorId, code); });
                    if (!verified) return 'auth.mfa_failed';
                    setEnrollment(null);
                    setStatus(null);
                    await run(makeCodes);
                    return null;
                }} />
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(async () => {
                    setEnrollment(null);
                    setStatus(null);
                    // 重新查狀態：上一次確認可能其實成功了、只是回應沒收到
                    await cancelEnroll(enrollment.factorId);
                    setReload(n => n + 1);
                })}>{t('auth.cancel')}</Button>
            </div>
        );
    } else if (status.enabled) {
        body = (
            <>
                <p className="text-xs text-muted-foreground">{t('auth.tfa_on', { count: status.codesLeft })}</p>
                {status.codesLeft === 0 && <p className="text-xs text-amber-600 dark:text-amber-400">{t('auth.tfa_no_codes')}</p>}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" disabled={busy}
                        onClick={() => { if (status.codesLeft > 0) setConfirm('codes'); else void run(makeCodes); }}>{t('auth.tfa_codes_new')}</Button>
                    <Button type="button" size="sm" variant="ghost" className="text-red-500 hover:text-red-400" disabled={busy} onClick={() => setConfirm('disable')}>{t('auth.tfa_disable')}</Button>
                </div>
            </>
        );
    } else {
        body = (
            <>
                <p className="text-xs text-muted-foreground">{t('auth.tfa_desc')}</p>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { void begin(); }}>{t('auth.tfa_enable')}</Button>
            </>
        );
    }
    return (
        <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">{t('auth.tfa_title')}</p>
            {body}
            {error && <p role="alert" className="text-sm text-red-500">{t(error)}</p>}
            <AlertDialog open={confirm !== null} onOpenChange={o => { if (!o) setConfirm(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t(confirm === 'codes' ? 'auth.tfa_codes_new' : 'auth.tfa_disable')}</AlertDialogTitle>
                        <AlertDialogDescription>{t(confirm === 'codes' ? 'auth.tfa_codes_confirm' : 'auth.tfa_disable_confirm')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('auth.cancel')}</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { void (confirm === 'codes' ? run(makeCodes) : disable()); }}>
                            {t(confirm === 'codes' ? 'auth.tfa_codes_new' : 'auth.tfa_disable')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
