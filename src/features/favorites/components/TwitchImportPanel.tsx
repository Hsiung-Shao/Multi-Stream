import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2, Search } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '../../../components/ui/avatar';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { cn } from '../../../components/ui/utils';
import { useTwitchAuth } from '../../../hooks/useTwitchAuth';
import { useTwitchUser, type FollowedChannel } from '../../../hooks/useTwitchUser';
import { logEvent } from '../../../utils/analytics';
import { goToLogin } from '../../auth/loginReturn';
import { favoritesService } from '../FavoritesService';
import { authorizeFollows, followsToken, useAccountTwitch, type ReadyAccount } from '../useAccountTwitch';

interface TwitchImportPanelProps {
    /** false：先顯示按鈕，按了才抓追蹤清單（/settings 一打開就渲染全部分類時用） */
    autoLoad: boolean;
    onImported?: () => void;
}

function Box({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn('rounded-xl border border-border bg-card', className)}>{children}</div>;
}

function Prompt({ title, desc, children, warn }: { title: string; desc?: string; children?: ReactNode; warn?: boolean }) {
    return (
        <Box className={cn('flex flex-col items-start gap-3 p-5', warn && 'border-amber-500/40')}>
            <p className="text-sm text-foreground">
                {title}
                {desc && <span className="mt-0.5 block text-xs text-muted-foreground">{desc}</span>}
            </p>
            {children}
        </Box>
    );
}

function Loading({ label }: { label: string }) {
    return (
        <div role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {label}
        </div>
    );
}

/** 追蹤頻道清單：搜尋、全選、勾選、載入更多、匯入選取項目 */
function ChannelPicker({ channels, loading, failed, hasMore, onRetry, onLoadMore, onImport }: {
    channels: FollowedChannel[];
    loading: boolean;
    failed: boolean;
    hasMore: boolean;
    onRetry: () => void;
    onLoadMore: () => void;
    onImport: (selected: FollowedChannel[]) => Promise<void>;
}) {
    const { t } = useTranslation('favorites');
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [query, setQuery] = useState('');
    const [importing, setImporting] = useState(false);

    const filtered = useMemo(() => {
        const q = query.toLowerCase().trim();
        if (!q) return channels;
        return channels.filter(c => c.broadcasterName.toLowerCase().includes(q) || c.broadcasterLogin.toLowerCase().includes(q));
    }, [channels, query]);
    const allOn = filtered.length > 0 && filtered.every(c => selected.has(c.broadcasterLogin));

    const toggle = (login: string) => setSelected(prev => {
        const next = new Set(prev);
        if (!next.delete(login)) next.add(login);
        return next;
    });
    const toggleAll = (checked: boolean) => setSelected(prev => {
        const next = new Set(prev);
        filtered.forEach(c => (checked ? next.add(c.broadcasterLogin) : next.delete(c.broadcasterLogin)));
        return next;
    });
    const submit = async () => {
        setImporting(true);
        try {
            await onImport(channels.filter(c => selected.has(c.broadcasterLogin)));
            setSelected(new Set());
            setQuery('');
        } finally {
            setImporting(false);
        }
    };

    return (
        <>
            <div className="flex flex-col gap-2 px-4 pb-1 pt-3">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        aria-label={t('twitchImport.search')}
                        placeholder={t('twitchImport.search')}
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        className="border-border bg-background pl-9"
                    />
                </div>
                <div className="flex h-7 items-center justify-between text-sm">
                    <label className="flex cursor-pointer select-none items-center gap-2.5 text-foreground">
                        <Checkbox checked={allOn} onCheckedChange={(c: boolean | 'indeterminate') => toggleAll(!!c)} />
                        {t('selectAll')}
                    </label>
                    <span className="text-xs tabular-nums text-muted-foreground">{t('twitchImport.selected', { count: selected.size })}</span>
                </div>
            </div>

            <ScrollArea className="px-2 [&>[data-radix-scroll-area-viewport]]:max-h-72 [&>div>div]:!block">
                {loading && channels.length === 0 ? (
                    <Loading label={t('loading')} />
                ) : failed && channels.length === 0 ? (
                    <div role="alert" className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
                        {t('twitchImport.load_failed')}
                        <Button type="button" variant="outline" size="sm" onClick={onRetry}>{t('twitchImport.retry')}</Button>
                    </div>
                ) : filtered.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">{t('noChannelsFound')}</p>
                ) : (
                    <ul className="pb-2">
                        {filtered.map(c => (
                            <li key={c.broadcasterId}>
                                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-muted">
                                    <Checkbox checked={selected.has(c.broadcasterLogin)} onCheckedChange={() => toggle(c.broadcasterLogin)} />
                                    <Avatar className="size-7">
                                        <AvatarImage src={c.profileImageUrl} alt="" />
                                        <AvatarFallback className="text-xs">{c.broadcasterName.slice(0, 1)}</AvatarFallback>
                                    </Avatar>
                                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">{c.broadcasterName}</span>
                                    <span className="max-w-[40%] truncate text-xs text-muted-foreground">{c.broadcasterLogin}</span>
                                </label>
                            </li>
                        ))}
                    </ul>
                )}
            </ScrollArea>

            {/* 載入更多失敗：清單還在，訊息放在按鈕上方 */}
            {failed && !loading && channels.length > 0 && <p role="alert" className="px-4 pb-2 text-xs text-destructive">{t('twitchImport.load_failed')}</p>}

            <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
                {hasMore && !query ? (
                    <Button type="button" variant="ghost" size="sm" onClick={onLoadMore} disabled={loading} className="-ml-3 text-muted-foreground">
                        {loading ? <Loader2 className="size-4 animate-spin" /> : t('loadMore')}
                    </Button>
                ) : <span />}
                <Button type="button" size="sm" onClick={() => { void submit(); }} disabled={selected.size === 0 || importing}>
                    {importing && <Loader2 className="size-4 animate-spin" />}
                    {t('importSelected')}
                </Button>
            </div>
        </>
    );
}

async function importChannels(channels: FollowedChannel[]): Promise<number> {
    let imported = 0;
    for (const channel of channels) {
        const result = await favoritesService.addFavorite(`https://www.twitch.tv/${channel.broadcasterLogin}`, channel.broadcasterName);
        if (result.success) imported++;
    }
    logEvent('Favorites', 'twitch_import', 'count', imported);
    return imported;
}

/** 帳號本身就是 Twitch 登入：直接列出追蹤清單，不用另外連接 */
function AccountPicker({ account, onImport }: { account: ReadyAccount; onImport: (c: FollowedChannel[]) => Promise<void> }) {
    const { t } = useTranslation('favorites');
    const { followedChannels, loading, error, hasMore, fetchFollowedChannels, loadMore } = useTwitchUser();
    const { token, userId, clientId } = account;
    useEffect(() => {
        void fetchFollowedChannels(token, userId, undefined, clientId);
    }, [token, userId, clientId, fetchFollowedChannels]);

    // 重試與載入更多可能在面板開了很久之後才按：先換成還有效的權杖
    const [renewing, setRenewing] = useState(false);
    const busy = useRef(false);
    const withToken = async (run: (fresh: string) => Promise<void>) => {
        if (busy.current) return;
        busy.current = true;
        setRenewing(true);
        try {
            await run(await followsToken(account));
        } finally {
            busy.current = false;
            setRenewing(false);
        }
    };

    return (
        <Box>
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-4 py-2">
                <span className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
                        {account.login.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 text-sm text-foreground">
                        {t('twitchImport.use_account')}
                        <span className="block truncate text-xs text-muted-foreground">{t('twitchImport.no_relogin', { login: account.login })}</span>
                    </span>
                </span>
                <span role="status" className="shrink-0 text-xs text-muted-foreground">{t('twitchConnected')}</span>
            </div>
            <ChannelPicker
                channels={followedChannels}
                loading={loading || renewing}
                failed={!!error}
                hasMore={hasMore}
                onRetry={() => { void withToken(fresh => fetchFollowedChannels(fresh, userId, undefined, clientId)); }}
                onLoadMore={() => { void withToken(fresh => loadMore(fresh, userId, clientId)); }}
                onImport={onImport}
            />
        </Box>
    );
}

/** 沒用 Twitch 登入本站的人：匯入專用的 Twitch 連接（權杖只留在這個分頁） */
function SeparatePicker({ onImport }: { onImport: (c: FollowedChannel[]) => Promise<void> }) {
    const { t } = useTranslation('favorites');
    const { token, isLoggedIn, login, logout, clearToken } = useTwitchAuth();
    const { user, followedChannels, loading, error, hasMore, fetchUser, fetchFollowedChannels, loadMore, reset } = useTwitchUser();
    const [showList, setShowList] = useState(false);

    useEffect(() => {
        if (token && !user) void fetchUser(token);
    }, [token, user, fetchUser]);
    useEffect(() => {
        if (showList && token && user) void fetchFollowedChannels(token, user.id);
    }, [showList, token, user, fetchFollowedChannels]);

    if (!isLoggedIn) {
        return (
            <Prompt title={t('twitchConnectDescription')}>
                <Button type="button" size="sm" onClick={() => { void login(); }}>{t('connectTwitch')}</Button>
            </Prompt>
        );
    }
    const disconnect = () => { logout(); reset(); setShowList(false); };
    return (
        <Box>
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
                <span className="flex min-w-0 items-center gap-3">
                    {user?.profileImageUrl && <img src={user.profileImageUrl} alt="" className="size-8 rounded-full" />}
                    <span className="truncate text-sm text-foreground">{t('connectedAs', { name: user?.displayName ?? '…' })}</span>
                </span>
                <span className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" aria-expanded={showList} onClick={() => setShowList(v => !v)}>
                        {t(showList ? 'hideFollowedChannels' : 'importFollowedChannels')}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={disconnect} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                        {t('disconnectTwitch')}
                    </Button>
                </span>
            </div>
            {error && !showList && <p role="alert" className="px-4 pb-3 text-xs text-destructive">{t('twitchImport.load_failed')}</p>}
            {showList && (
                <div className="border-t border-border">
                    <ChannelPicker
                        channels={followedChannels}
                        loading={loading}
                        failed={!!error}
                        hasMore={hasMore}
                        onRetry={() => { if (token) void (user ? fetchFollowedChannels(token, user.id) : fetchUser(token)); }}
                        onLoadMore={() => { if (token && user) void loadMore(token, user.id); }}
                        onImport={async (c) => { await onImport(c); clearToken(); reset(); setShowList(false); }}
                    />
                </div>
            )}
        </Box>
    );
}

/** 匯入收藏的「Twitch 追蹤清單」來源 */
export function TwitchImportPanel({ autoLoad, onImported }: TwitchImportPanelProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const [requested, setRequested] = useState(autoLoad);
    const [authFailed, setAuthFailed] = useState(false);
    const { state, retry } = useAccountTwitch(requested);

    const handleImport = async (channels: FollowedChannel[]) => {
        const imported = await importChannels(channels);
        toast.success(t('favorites:importSuccess', { count: imported }));
        onImported?.();
    };

    if (state.kind === 'none') return <SeparatePicker onImport={handleImport} />;
    if (state.kind === 'mfa') {
        return (
            <Prompt warn title={t('common:auth.mfa_needs_toast')}>
                <Button type="button" size="sm" onClick={goToLogin}>{t('common:auth.mfa_needs_toast_action')}</Button>
            </Prompt>
        );
    }
    if (!requested) {
        return (
            <Prompt title={t('favorites:twitchImport.use_account')}>
                <Button type="button" variant="outline" size="sm" onClick={() => setRequested(true)}>{t('favorites:importFollowedChannels')}</Button>
            </Prompt>
        );
    }
    if (state.kind === 'upgrade') {
        return (
            <Prompt title={t('favorites:twitchImport.upgrade_title')} desc={t('favorites:twitchImport.upgrade_desc')}>
                <Button type="button" size="sm" onClick={() => { setAuthFailed(false); authorizeFollows().catch(() => setAuthFailed(true)); }}>
                    {t('favorites:twitchImport.upgrade_btn')}
                </Button>
                {authFailed && <p role="alert" className="text-xs text-destructive">{t('favorites:twitchImport.auth_failed')}</p>}
            </Prompt>
        );
    }
    if (state.kind === 'error') {
        return (
            <Prompt title={t('favorites:twitchImport.load_failed')}>
                <Button type="button" variant="outline" size="sm" onClick={retry}>{t('favorites:twitchImport.retry')}</Button>
            </Prompt>
        );
    }
    if (state.kind === 'ready') return <AccountPicker account={state} onImport={handleImport} />;
    return <Box><Loading label={t('favorites:loading')} /></Box>;
}
