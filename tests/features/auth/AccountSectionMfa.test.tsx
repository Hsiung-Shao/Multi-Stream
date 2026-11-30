// 設定頁 2FA 驗證框（M6，只依介面規格撰寫）：只換掉 verifyMfaAndSync；Supabase 用假 client 擋掉 AccountExtras 的網路
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { getSupabase } = vi.hoisted(() => {
    const client = {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
        rpc: vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) })),
    };
    return { getSupabase: vi.fn(async () => client) };
});
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

vi.mock('../../../src/features/favorites/cloudSync/syncEngine', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../../src/features/favorites/cloudSync/syncEngine')>()),
    verifyMfaAndSync: vi.fn(),
}));

import { AccountSection } from '../../../src/features/auth/AccountSection';
import { useAuthStore } from '../../../src/features/auth/authStore';
import { useSyncStatus, verifyMfaAndSync } from '../../../src/features/favorites/cloudSync/syncEngine';

const tr = (key: string) => i18n.t(key, { ns: 'common' });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    vi.mocked(verifyMfaAndSync).mockReset();
    useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['twitch'] } });
    (useSyncStatus as unknown as { setState: (s: { state: string }) => void }).setState({ state: 'needs_mfa' });
});
afterEach(() => {
    useAuthStore.setState({ status: 'anon', user: null });
    useSyncStatus.setState({ state: 'idle' });
});

describe('設定頁 2FA 驗證框', () => {
    it('M6 needs_mfa 時輸入驗證碼按驗證，呼叫 verifyMfaAndSync 一次', async () => {
        vi.mocked(verifyMfaAndSync).mockResolvedValue(true);
        render(<AccountSection />);

        fireEvent.change(screen.getByLabelText(tr('auth.mfa_code')), { target: { value: '123456' } });
        fireEvent.click(screen.getByRole('button', { name: tr('auth.mfa_verify') }));

        await waitFor(() => expect(verifyMfaAndSync).toHaveBeenCalledTimes(1));
        expect(verifyMfaAndSync).toHaveBeenCalledWith('123456');
    });

    it('M6 驗證失敗顯示錯誤文案並清空輸入框', async () => {
        vi.mocked(verifyMfaAndSync).mockResolvedValue(false);
        render(<AccountSection />);

        const input = screen.getByLabelText(tr('auth.mfa_code')) as HTMLInputElement;
        fireEvent.change(input, { target: { value: '123456' } });
        fireEvent.click(screen.getByRole('button', { name: tr('auth.mfa_verify') }));

        expect(await screen.findByText(tr('auth.mfa_failed'))).toBeTruthy();
        expect(input.value).toBe('');
    });
});
