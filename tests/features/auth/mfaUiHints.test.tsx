// 2FA 未驗證的投稿提示（M1、M2）與登入回呼失敗提示（L1～L3），只依介面規格撰寫
// 只 mock 外部 I/O：getSupabase 回傳的假 client
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { client, getSupabase } = vi.hoisted(() => {
    const client = {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
            signOut: vi.fn(async () => ({ error: null })),
        },
        rpc: vi.fn((_fn: string) => ({
            abortSignal: async () => ({ data: [{ id: 's1', title: '我的投稿甲', status: 'pending', created_at: '2026-12-01T00:00:00Z' }], error: null }),
        })),
    };
    return { client, getSupabase: vi.fn(async () => client) };
});
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

import { MySubmissions } from '../../../src/features/auth/AccountExtras';
import { AccountSection } from '../../../src/features/auth/AccountSection';
import { useAuthStore } from '../../../src/features/auth/authStore';
import { useSyncStatus } from '../../../src/features/favorites/cloudSync/syncEngine';

const setSync = (state: string) => (useSyncStatus as unknown as { setState: (s: { state: string }) => void }).setState({ state });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    client.rpc.mockClear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
});
afterEach(() => {
    useAuthStore.setState({ status: 'anon', user: null });
    useSyncStatus.setState({ state: 'idle' });
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
});

describe('MySubmissions 2FA 提示', () => {
    it('M1 needs_mfa 時不查投稿並提示輸入驗證碼', async () => {
        useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch'] } });
        setSync('needs_mfa');
        render(<MySubmissions />);

        expect(await screen.findByText(/兩步驟驗證碼/)).toBeTruthy();
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        expect(client.rpc).not.toHaveBeenCalled();
    });

    it('M2 驗證通過（狀態改 ok）後重新查投稿並列出標題', async () => {
        useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch'] } });
        setSync('needs_mfa');
        render(<MySubmissions />);
        await screen.findByText(/兩步驟驗證碼/);

        act(() => setSync('ok'));

        expect(await screen.findByText('我的投稿甲')).toBeTruthy();
        await waitFor(() => expect(client.rpc).toHaveBeenCalledTimes(1));
        expect(client.rpc).toHaveBeenCalledWith('my_submissions');
    });
});

describe('登入回呼失敗提示', () => {
    const loadStore = async () => {
        vi.resetModules();
        return await import('../../../src/features/auth/authStore');
    };
    const errUrl = '/?error=server_error&error_description=xxx';

    it('L1 登入回呼失敗記成 signInError 並清掉網址 error', async () => {
        window.sessionStorage.setItem('ms_oauth_fresh', '1');
        window.history.replaceState(null, '', errUrl);
        const { initAuth, useAuthStore: store } = await loadStore();
        await initAuth();

        const s = store.getState() as { signInError?: string | null; linkError?: string | null };
        expect(s.signInError).toBe('server_error');
        expect(s.linkError).not.toBe('server_error');
        expect(window.location.search).not.toContain('error');
    });

    it('L1a 平台端換權杖失敗（密鑰失效）不當成帳號被擋', async () => {
        window.sessionStorage.setItem('ms_oauth_fresh', '1');
        window.history.replaceState(null, '', '/?error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code%3A+987n');
        const { initAuth, useAuthStore: store } = await loadStore();
        await initAuth();
        expect((store.getState() as { signInError?: string | null }).signInError).toBe('external_failure');
    });

    it('L1b 在平台按取消（access_denied）不顯示登入失敗，但仍清掉網址', async () => {
        window.sessionStorage.setItem('ms_oauth_fresh', '1');
        window.history.replaceState(null, '', '/?error=access_denied&error_description=user+denied');
        const { initAuth, useAuthStore: store } = await loadStore();
        await initAuth();

        expect((store.getState() as { signInError?: string | null }).signInError ?? null).toBeNull();
        expect(window.location.search).not.toContain('error');
    });

    it('L1c 取消時同時帶其他 error_code 也不顯示登入失敗', async () => {
        window.sessionStorage.setItem('ms_oauth_fresh', '1');
        window.history.replaceState(null, '', '/?error=access_denied&error_code=provider_error&error_description=user+denied');
        const { initAuth, useAuthStore: store } = await loadStore();
        await initAuth();

        expect((store.getState() as { signInError?: string | null }).signInError ?? null).toBeNull();
    });

    it('L2 綁定流程失敗只記 linkError，不記成登入失敗', async () => {
        window.localStorage.setItem('sb-abcdef-auth-token', '{}');
        window.sessionStorage.setItem('ms_oauth_link', '1');
        const user = { id: 'u1', user_metadata: {}, app_metadata: { providers: ['twitch'] } };
        client.auth.getSession.mockResolvedValueOnce({ data: { session: { user } }, error: null } as never);
        client.auth.getUser.mockResolvedValueOnce({ data: { user }, error: null } as never);
        window.history.replaceState(null, '', errUrl);
        const { initAuth, useAuthStore: store } = await loadStore();
        await initAuth();

        const s = store.getState() as { signInError?: string | null; linkError?: string | null };
        expect(s.linkError).toBe('server_error');
        expect(s.signInError ?? null).toBeNull();
    });

    it('L3 未登入且有 signInError 時畫面顯示登入失敗提示', () => {
        useAuthStore.setState({ status: 'anon', user: null, signInError: 'server_error' } as never);
        render(<AccountSection />);
        expect(screen.getByText(/登入失敗/)).toBeTruthy();
    });
});
