// 登入頁的驗證碼輸入（M6）：只換掉 verifyMfa；Supabase 用假 client
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { getSupabase } = vi.hoisted(() => {
    const client = {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: { id: 'u1', factors: [{ status: 'verified' }] } }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
        rpc: vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) })),
    };
    return { getSupabase: vi.fn(async () => client) };
});
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

vi.mock('../../../src/features/favorites/cloudSync/remote', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../src/features/favorites/cloudSync/remote')>()),
    verifyMfa: vi.fn(),
}));

import { LoginPage } from '../../../src/components/Pages/LoginPage';
import { useUIStore } from '../../../src/store/useUIStore';
import { useAuthStore } from '../../../src/features/auth/authStore';
import { verifyMfa } from '../../../src/features/favorites/cloudSync/remote';

const tr = (key: string) => i18n.t(key, { ns: 'common' });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    vi.mocked(verifyMfa).mockReset();
    useAuthStore.setState({ status: 'mfa', user: null });
});
afterEach(() => {
    useAuthStore.setState({ status: 'anon', user: null });
});

describe('登入頁的驗證碼', () => {
    it('M6 未完成登入時輸入驗證碼按驗證，呼叫 verifyMfa 一次', async () => {
        vi.mocked(verifyMfa).mockResolvedValue(true);
        render(<LoginPage />);

        fireEvent.change(screen.getByLabelText(tr('auth.mfa_code')), { target: { value: '123456' } });
        fireEvent.click(screen.getByRole('button', { name: tr('auth.mfa_verify') }));

        await waitFor(() => expect(verifyMfa).toHaveBeenCalledTimes(1));
        expect(verifyMfa).toHaveBeenCalledWith('123456');
    });

    it('M6 驗證失敗顯示錯誤文案並清空輸入框', async () => {
        vi.mocked(verifyMfa).mockResolvedValue(false);
        render(<LoginPage />);

        const input = screen.getByLabelText(tr('auth.mfa_code')) as HTMLInputElement;
        fireEvent.change(input, { target: { value: '123456' } });
        fireEvent.click(screen.getByRole('button', { name: tr('auth.mfa_verify') }));

        expect(await screen.findByText(tr('auth.mfa_failed'))).toBeTruthy();
        expect(input.value).toBe('');
    });

    it('登入完成後自動離開登入頁，回到原本的頁面', async () => {
        sessionStorage.setItem('ms_login_return', '/canvas');
        useUIStore.setState({ page: 'login' });
        render(<LoginPage />);
        expect(useUIStore.getState().page).toBe('login');
        act(() => useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch'] } }));
        await waitFor(() => expect(useUIStore.getState().page).toBe('canvas'));
        expect(screen.queryByText('Jane')).toBeNull();
    });
});
