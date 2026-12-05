/** 帳號區的附加區塊：登入方式綁定、我的投稿、被其他裝置登入踢掉的提示 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '../../components/ui/button';
import { ScrollArea } from '../../components/ui/scroll-area';
import { getSupabase } from '../../lib/supabase';
import { useUIStore } from '../../store/useUIStore';
import { Section, lineClass } from '../settings/settingsUi';
import { useAuthStore, linkProvider, unlinkProvider, type AuthProvider } from './authStore';
import { goToLogin } from './loginReturn';

const LINKABLE: { id: AuthProvider; label: string }[] = [
    { id: 'twitch', label: 'Twitch' },
    { id: 'google', label: 'Google' },
    { id: 'discord', label: 'Discord' },
];

/** 三種登入方式各一列：已綁定可解除（只剩一種時不行），未綁定可綁定 */
export function LinkedProviders({ providers }: { providers: string[] }) {
    const { t } = useTranslation('common');
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    // 綁定要跳轉到平台，失敗是在跳回來時從網址讀到（authStore.initAuth）
    const linkError = useAuthStore(s => s.linkError);
    const run = (fn: () => Promise<void>) => {
        setBusy(true);
        setFailed(false);
        fn().catch(() => setFailed(true)).finally(() => setBusy(false));
    };
    return (
        <Section title={t('auth.link_title')}>
            <ul className="divide-y divide-border">
                {LINKABLE.map(p => {
                    const linked = providers.includes(p.id);
                    const label = t(linked ? 'auth.unlink' : 'auth.link', { provider: p.label });
                    return (
                        <li key={p.id} className={lineClass}>
                            <span className="min-w-0 flex-1 text-sm text-foreground">
                                {p.label}
                                {linked && <span className="mt-0.5 block text-xs text-muted-foreground">{t('auth.linked')}</span>}
                            </span>
                            <Button type="button" size="sm" variant="outline" aria-label={label}
                                disabled={busy || (linked && providers.length < 2)}
                                onClick={() => run(() => (linked ? unlinkProvider(p.id) : linkProvider(p.id)))}>
                                {t(linked ? 'auth.unlink_short' : 'auth.link_short')}
                            </Button>
                        </li>
                    );
                })}
            </ul>
            {providers.length === 1 && <p className="mt-2 text-xs text-muted-foreground">{t('auth.unlink_last')}</p>}
            {(failed || linkError) && (
                <p role="alert" className="mt-2 text-[13px] text-red-600 dark:text-red-400">{t(linkError === 'identity_already_exists' ? 'auth.link_taken' : 'auth.link_failed')}</p>
            )}
        </Section>
    );
}

interface Submission { kind: string; id: string; created_at: string; status: string; title: string }

const KIND_KEY = {
    schedule: 'auth.sub_kind_schedule', add: 'auth.sub_kind_vtuber', edit: 'auth.sub_kind_vtuber', delete: 'auth.sub_kind_vtuber',
    report: 'auth.sub_kind_report', song: 'auth.sub_kind_song', feedback: 'auth.sub_kind_feedback',
} as const;
const STATUS_KEY = { pending: 'auth.sub_status_pending', done: 'auth.sub_status_done', declined: 'auth.sub_status_declined', closed: 'auth.sub_status_closed' } as const;
// 四張表的狀態值不同，統一成三類
// 值取自四張表的 CHECK（vtuber_contributions、vtuber_reports、song_submissions、feedbacks）；沒列到的當處理中
const STATUS_GROUP: Record<string, keyof typeof STATUS_KEY> = {
    pending: 'pending', open: 'pending', read: 'pending', unread: 'pending', processing: 'pending',
    approved: 'done', applied: 'done', fixed: 'done', processed: 'done', resolved: 'done',
    rejected: 'declined', reverted: 'declined', spam: 'declined', duplicate: 'declined', wontfix: 'declined',
    archived: 'closed',
};

/** 我的投稿：登入時查一次最近 50 筆（RPC my_submissions，只回自己的） */
export function MySubmissions() {
    const { t, i18n } = useTranslation('common');
    const userId = useAuthStore(s => s.user?.id);
    const [rows, setRows] = useState<Submission[] | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!userId) return;
        let alive = true;
        setRows(null);
        setFailed(false);
        (async () => {
            const sb = await getSupabase();
            if (!sb) throw new Error('no_client');
            const { data, error } = await sb.rpc('my_submissions').abortSignal(AbortSignal.timeout(15_000));
            if (error) throw error;
            if (alive) setRows((data ?? []) as Submission[]);
        })().catch(() => { if (alive) setFailed(true); });
        return () => { alive = false; };
    }, [userId]);
    const fmt = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });
    return (
        <Section title={t('auth.my_submissions')}>
            {failed ? <p className="text-[13px] text-red-600 dark:text-red-400">{t('auth.sub_load_failed')}</p>
                : rows === null ? <p className="text-[13px] text-muted-foreground">{t('auth.sub_loading')}</p>
                    : rows.length === 0 ? <p className="text-[13px] text-muted-foreground">{t('auth.sub_empty')}</p>
                        : (
                            // [&>div>div]:!block：Radix viewport 的子層預設 display:table，長標題會撐寬、truncate 失效
                            <ScrollArea className="[&>[data-radix-scroll-area-viewport]]:max-h-60 [&>div>div]:!block">
                                <ul className="divide-y divide-border pr-3">
                                    {rows.map(r => (
                                        <li key={`${r.kind}:${r.id}`} className="flex items-center gap-2 py-2 text-xs first:pt-0 last:pb-0">
                                            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{t(KIND_KEY[r.kind as keyof typeof KIND_KEY] ?? 'auth.sub_kind_vtuber')}</span>
                                            <span className="min-w-0 flex-1 truncate text-foreground">{r.title}</span>
                                            <span className="shrink-0 text-muted-foreground">{t(STATUS_KEY[STATUS_GROUP[r.status] ?? 'pending'])}</span>
                                            <span className="shrink-0 text-muted-foreground">{fmt.format(new Date(r.created_at))}</span>
                                        </li>
                                    ))}
                                </ul>
                            </ScrollArea>
                        )}
        </Section>
    );
}

/** 帳號狀態的跳出提示：被其他裝置的新登入踢掉、登入後還沒輸入驗證碼（掛在 Toaster 旁；電腦版與手機版各掛一次） */
export function AccountToasts() {
    const { t } = useTranslation('common');
    const kicked = useAuthStore(s => s.kicked);
    const needsMfa = useAuthStore(s => s.status === 'mfa');
    useEffect(() => { if (kicked) toast(t('auth.kicked')); }, [kicked, t]);
    useEffect(() => {
        // 登入頁與設定頁本來就有輸入處；後台有自己的驗證流程
        if (!needsMfa || ['login', 'settings', 'admin'].includes(useUIStore.getState().page)) return;
        toast(t('auth.mfa_needs_toast'), { id: 'mfa-needed', action: { label: t('auth.mfa_needs_toast_action'), onClick: goToLogin } });
    }, [needsMfa, t]);
    useEffect(() => { if (!needsMfa) toast.dismiss('mfa-needed'); }, [needsMfa]);
    return null;
}
