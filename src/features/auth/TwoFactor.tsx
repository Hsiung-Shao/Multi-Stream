/** 帳號區的兩步驟驗證：啟用（掃碼）、備援碼、停用，以及登入後的驗證碼／備援碼輸入 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AlertTriangle, Copy } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Dialog, DialogDescription } from '../../components/ui/dialog';
import { AppConfirmDialog, AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader, dangerGhostClass } from '../../components/ui/app-dialog';
import { NoteBox, fieldClass, focusBodyOnOpen } from '../../components/ui/app-form';
import { cn } from '../../components/ui/utils';
import { useLastValue } from '../../hooks/useLastValue';
import { Section } from '../settings/settingsUi';
import { checkSessionAlive, refreshAuth, requireMfa, useAuthStore } from './authStore';
import { verifyMfa } from '../favorites/cloudSync/remote';
import {
    cancelEnroll, confirmEnroll, disableMfa, fetchMfaStatus, newBackupCodes, recoverWithBackupCode, startEnroll,
    type Enrollment, type MfaStatus,
} from './mfa';

/** 驗證碼或備援碼的輸入框；submit 回錯誤訊息的文案 key，成功回 null。actions 排在送出鈕前面 */
function CodeForm({ id, backup, actions, submit }: {
    id: string;
    backup?: boolean;
    actions?: ReactNode;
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
        <form onSubmit={onSubmit} className="relative flex flex-col gap-3">
            <label htmlFor={id} className="sr-only left-0 top-0">{t(backup ? 'auth.tfa_backup_code' : 'auth.mfa_code')}</label>
            <Input
                id={id}
                value={code}
                onChange={e => setCode(backup ? e.target.value.slice(0, 20) : e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode={backup ? 'text' : 'numeric'}
                autoComplete={backup ? 'off' : 'one-time-code'}
                placeholder={backup ? 'XXXXX-XXXXX' : '000000'}
                className={cn(fieldClass, 'tracking-[0.2em]', backup ? 'font-mono uppercase' : 'tabular-nums')}
            />
            {error && <p role="alert" className="text-[13px] text-red-600 dark:text-red-400">{t(error)}</p>}
            <div className="flex flex-wrap items-center justify-end gap-2">
                {actions}
                <Button type="submit" size="sm" disabled={busy || (backup ? code.replace(/[\s-]/g, '').length !== 10 : code.length !== 6)}>
                    {t(backup ? 'auth.tfa_recover' : 'auth.mfa_verify')}
                </Button>
            </div>
        </form>
    );
}

/** 登入的第二步：輸入驗證碼，或拿不到驗證碼時用備援碼；通過後登入狀態會自己變成已登入 */
export function MfaPrompt() {
    const { t } = useTranslation('common');
    const [backup, setBackup] = useState(false);
    // 切換鈕跟著表單一起重建：切換過就把焦點放回它身上（鍵盤操作不掉焦點）
    const [toggled, setToggled] = useState(false);
    // 別台可能已經停用兩步驟驗證、或這次登入已失效：先向伺服器確認
    useEffect(() => { void checkSessionAlive().catch(() => {}); }, []);
    const recover = async (code: string) => {
        const r = await recoverWithBackupCode(code);
        if (r !== 'ok') return r === 'wrong' ? 'auth.tfa_backup_wrong' as const : r === 'limited' ? 'auth.tfa_backup_limited' as const : 'auth.tfa_failed' as const;
        toast(t('auth.tfa_recovered'));
        await refreshAuth();
        return null;
    };
    const toggle = (
        <Button type="button" variant="link" size="sm" autoFocus={toggled}
            className="mr-auto h-auto min-w-0 shrink whitespace-normal p-0 text-left text-[13px] text-foreground"
            onClick={() => { setToggled(true); setBackup(b => !b); }}>
            {t(backup ? 'auth.tfa_use_code' : 'auth.tfa_use_backup')}
        </Button>
    );
    return (
        <div className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-5">
            <div>
                <h2 className="text-base font-semibold leading-6 text-foreground">{t(backup ? 'auth.tfa_recover_title' : 'auth.mfa_prompt_title')}</h2>
                <p role="status" className="mt-1 text-[13px] leading-5 text-muted-foreground">{t(backup ? 'auth.tfa_recover_desc' : 'auth.sync_needs_mfa')}</p>
            </div>
            {backup
                ? <CodeForm key="backup" id="mfa-backup-code" backup actions={toggle} submit={recover} />
                : <CodeForm key="totp" id="mfa-sync-code" actions={toggle} submit={async code => {
                    if (await verifyMfa(code)) return null;
                    void checkSessionAlive().catch(() => {});
                    return 'auth.mfa_failed';
                }} />}
        </div>
    );
}

/**
 * 備援碼只顯示這一次：沒有關閉鈕，Esc 與點外面都不關，只有「我存好了」能關。
 * 開啟時焦點落在「複製」（彈窗裡第一顆按鈕），連按 Enter 不會把它關掉
 */
function BackupCodesDialog({ codes, onDone }: { codes: string[]; onDone: () => void }) {
    const { t } = useTranslation('common');
    return (
        <Dialog open>
            <AppDialogContent
                className="sm:max-w-[480px]"
                onEscapeKeyDown={(e: Event) => e.preventDefault()}
                onInteractOutside={(e: Event) => e.preventDefault()}
            >
                <AppDialogHeader title={t('auth.tfa_backup_code')} hideClose />
                <AppDialogBody>
                    <DialogDescription asChild>
                        <div role="status">
                            <NoteBox tone="amber" icon={<AlertTriangle aria-hidden="true" />}>{t('auth.tfa_codes_desc')}</NoteBox>
                        </div>
                    </DialogDescription>
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border bg-background p-4 font-mono text-sm text-foreground">
                        {codes.map(c => <li key={c} className="break-all">{c}</li>)}
                    </ul>
                </AppDialogBody>
                <AppDialogFooter>
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                        Promise.resolve(navigator.clipboard?.writeText(codes.join('\n')) ?? Promise.reject(new Error('no_clipboard')))
                            .then(() => toast(t('auth.tfa_copied')), () => toast.error(t('auth.tfa_copy_failed')));
                    }}><Copy aria-hidden="true" />{t('auth.tfa_copy')}</Button>
                    <Button type="button" size="sm" onClick={onDone}>{t('auth.tfa_codes_saved')}</Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
}

/** 設定頁帳號卡片的兩步驟驗證區塊 */
export function TwoFactorSection() {
    const { t } = useTranslation('common');
    const userId = useAuthStore(s => s.user?.id);
    const [status, setStatus] = useState<MfaStatus | 'error' | null>(null);
    const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
    const [codes, setCodes] = useState<string[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<'auth.tfa_failed' | 'auth.tfa_codes_failed' | null>(null);
    const [confirm, setConfirm] = useState<'disable' | 'codes' | null>(null);
    const [reload, setReload] = useState(0);
    // 確認框退場時 confirm 已是 null：文字沿用最後一次的內容
    const shownConfirm = useLastValue(confirm);

    useEffect(() => {
        if (!userId) return;
        let alive = true;
        void fetchMfaStatus().then(s => {
            if (!alive) return;
            if (s === 'locked') void requireMfa();
            else setStatus(s ?? 'error');
        });
        return () => { alive = false; };
    }, [userId, reload]);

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

    /** 中途取消啟用（取消鈕、關閉鈕、Esc 共用） */
    const abortEnroll = (factorId: string) => run(async () => {
        setEnrollment(null);
        setStatus(null);
        // 重新查狀態：上一次確認可能其實成功了、只是回應沒收到
        await cancelEnroll(factorId);
        setReload(n => n + 1);
    });

    let body;
    if (status === null) body = <p className="text-[13px] text-muted-foreground">{t('auth.sub_loading')}</p>;
    else if (status === 'error') body = <p className="text-[13px] text-red-600 dark:text-red-400">{t('auth.tfa_load_failed')}</p>;
    else if (status.enabled) {
        body = (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm text-foreground">{t('auth.tfa_on', { count: status.codesLeft })}</p>
                    {status.codesLeft === 0 && <p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">{t('auth.tfa_no_codes')}</p>}
                </div>
                <div className="flex flex-wrap gap-1">
                    <Button type="button" size="sm" variant="outline" disabled={busy}
                        onClick={() => { if (status.codesLeft > 0) setConfirm('codes'); else void run(makeCodes); }}>{t('auth.tfa_codes_new')}</Button>
                    <Button type="button" size="sm" variant="ghost" className={dangerGhostClass} disabled={busy} onClick={() => setConfirm('disable')}>{t('auth.tfa_disable')}</Button>
                </div>
            </div>
        );
    } else {
        body = (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="min-w-0 flex-1 basis-56 text-[13px] leading-5 text-muted-foreground">{t('auth.tfa_desc')}</p>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { void begin(); }}>{t('auth.tfa_enable')}</Button>
            </div>
        );
    }
    return (
        <Section title={t('auth.tfa_title')}>
            {body}
            {error && <p role="alert" className="mt-2 text-[13px] text-red-600 dark:text-red-400">{t(error)}</p>}
            {enrollment && !codes && (
                // 確認中不能關閉（同取消鈕停用）；點外面一律不關，避免誤觸後得重掃
                <Dialog open onOpenChange={(open: boolean) => { if (!open && !busy) void abortEnroll(enrollment.factorId); }}>
                    <AppDialogContent
                        className="sm:max-w-[480px]"
                        aria-describedby={undefined}
                        onOpenAutoFocus={focusBodyOnOpen}
                        onEscapeKeyDown={(e: Event) => { if (busy) e.preventDefault(); }}
                        onInteractOutside={(e: Event) => e.preventDefault()}
                    >
                        <AppDialogHeader title={t('auth.tfa_title')} hideClose={busy} />
                        <AppDialogBody>
                            <p className="text-sm text-foreground">{t('auth.tfa_scan')}</p>
                            <div className="flex flex-wrap items-center gap-4">
                                <img src={enrollment.qr} alt={t('auth.tfa_qr_alt')} className="size-40 shrink-0 rounded-lg bg-white p-2" />
                                <p className="min-w-0 flex-1 basis-36 text-[13px] leading-5 text-muted-foreground">{t('auth.tfa_secret')} <code className="block break-all text-foreground">{enrollment.secret}</code></p>
                            </div>
                            <p className="text-sm text-foreground">{t('auth.tfa_enter')}</p>
                            <CodeForm
                                id="mfa-enroll-code"
                                actions={<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { void abortEnroll(enrollment.factorId); }}>{t('auth.cancel')}</Button>}
                                submit={async code => {
                                    // 確認中不能取消：驗證成功後才到的取消會把剛啟用的驗證器刪掉
                                    let verified = false;
                                    await run(async () => { verified = await confirmEnroll(enrollment.factorId, code); });
                                    if (!verified) return 'auth.mfa_failed';
                                    setEnrollment(null);
                                    setStatus(null);
                                    await run(makeCodes);
                                    return null;
                                }}
                            />
                        </AppDialogBody>
                    </AppDialogContent>
                </Dialog>
            )}
            {codes && <BackupCodesDialog codes={codes} onDone={() => setCodes(null)} />}
            <AppConfirmDialog
                open={confirm !== null}
                title={t(shownConfirm === 'codes' ? 'auth.tfa_codes_new' : 'auth.tfa_disable')}
                description={t(shownConfirm === 'codes' ? 'auth.tfa_codes_confirm' : 'auth.tfa_disable_confirm')}
                confirmLabel={t(shownConfirm === 'codes' ? 'auth.tfa_codes_new' : 'auth.tfa_disable')}
                cancelLabel={t('auth.cancel')}
                tone={shownConfirm === 'codes' ? 'primary' : 'danger'}
                onConfirm={() => { void (confirm === 'codes' ? run(makeCodes) : disable()); }}
                onCancel={() => setConfirm(null)}
            />
        </Section>
    );
}
