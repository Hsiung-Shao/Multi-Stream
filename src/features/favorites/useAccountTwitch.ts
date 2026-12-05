/**
 * 匯入追蹤清單沿用本站的 Twitch 登入：向 /api/twitch/chat-token 取伺服器保管的權杖，
 * 再向 Twitch 驗一次拿權限與 Client ID。舊的登入沒有 user:read:follows，要重新授權一次。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore, getAccessToken, requireMfa, signIn } from '../auth/authStore';
import { fetchChatCredentials, onChatCredentialsChanged } from '../chat/chatToken';
import { validateTwitchToken } from '../chat/twitchEmotes';
import { markTwitchImportResume, takeTwitchImportResume } from './twitchImportResume';

/** none＝這個帳號沒有 Twitch（或沒登入）：改用匯入專用的 Twitch 連接 */
export type AccountTwitch =
    | { kind: 'none' | 'loading' | 'upgrade' | 'mfa' | 'error' }
    | { kind: 'ready'; owner: string; token: string; userId: string; clientId: string; login: string };

export type ReadyAccount = Extract<AccountTwitch, { kind: 'ready' }>;

const FOLLOWS_SCOPE = 'user:read:follows';

export async function authorizeFollows(): Promise<void> {
    markTwitchImportResume(useAuthStore.getState().user?.id ?? '');
    try {
        await signIn('twitch');
    } catch (e) {
        takeTwitchImportResume();
        throw e;
    }
}

/** 面板開久了權杖會過期，用之前重取（還新鮮時直接用記憶體裡那份，不多打 API）；取不到就沿用手上的 */
export async function followsToken(account: ReadyAccount): Promise<string> {
    try {
        const r = await fetchChatCredentials(await getAccessToken(), account.owner);
        return r.kind === 'ok' ? r.creds.token : account.token;
    } catch {
        return account.token;
    }
}

export function useAccountTwitch(enabled: boolean): { state: AccountTwitch; retry: () => void } {
    const status = useAuthStore(s => s.status);
    const userId = useAuthStore(s => s.user?.id ?? null);
    const linked = useAuthStore(s => !!s.user?.providers.includes('twitch'));
    const [state, setState] = useState<AccountTwitch>({ kind: 'loading' });
    const seq = useRef(0);

    const load = useCallback(async () => {
        const mine = ++seq.current;
        const done = (next: AccountTwitch) => { if (mine === seq.current) setState(next); };
        if (!userId) return;
        try {
            const r = await fetchChatCredentials(await getAccessToken(), userId);
            if (mine !== seq.current) return;
            if (r.kind === 'mfa') { done({ kind: 'mfa' }); void requireMfa(); return; }
            if (r.kind === 'missing') return done({ kind: 'upgrade' });
            if (r.kind === 'error') return done({ kind: 'error' });
            const info = await validateTwitchToken(r.creds.token);
            if (!info) return done({ kind: 'error' });
            if (!info.scopes.includes(FOLLOWS_SCOPE)) return done({ kind: 'upgrade' });
            done({ kind: 'ready', owner: userId, token: r.creds.token, userId: info.userId, clientId: info.clientId, login: r.creds.login });
        } catch {
            done({ kind: 'error' });
        }
    }, [userId]);

    const active = enabled && status === 'authed' && linked;
    useEffect(() => {
        if (!active) return;
        setState({ kind: 'loading' });
        void load();
        // 重新授權回來時，權杖可能晚一點才交到伺服器：交付完成再查一次
        const off = onChatCredentialsChanged(() => { void load(); });
        return () => { off(); seq.current++; };
    }, [active, load]);

    const retry = useCallback(() => { setState({ kind: 'loading' }); void load(); }, [load]);

    if (status === 'mfa') return { state: { kind: 'mfa' }, retry };
    if (status === 'unknown') return { state: { kind: 'loading' }, retry };
    if (status !== 'authed' || !linked) return { state: { kind: 'none' }, retry };
    return { state, retry };
}
