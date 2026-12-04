// @vitest-environment jsdom
// 後台要 aal2：沒有驗證器的登入不得進後台（資料庫同樣不給管理權）
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';

const aal = { currentLevel: 'aal1', nextLevel: 'aal1', fails: false };
const client = {
    auth: {
        getSession: async () => ({ data: { session: { user: { id: 'a' } } } }),
        signInWithPassword: vi.fn(async () => ({ error: null })),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signOut: vi.fn(async () => ({ error: null })),
        mfa: { getAuthenticatorAssuranceLevel: async () => (aal.fails ? { data: null, error: { message: 'x' } } : { data: { ...aal }, error: null }) },
    },
} as unknown as SupabaseClient;
vi.mock('../../../src/lib/supabase', () => ({ getSupabase: async () => client }));
vi.mock('../../../src/features/admin/components/AdminDashboard', () => ({ AdminDashboard: () => <p>後台內容</p> }));

beforeEach(() => { aal.currentLevel = 'aal1'; aal.nextLevel = 'aal1'; aal.fails = false; });
afterEach(() => cleanup());

describe('後台要兩步驟驗證', () => {
    it('沒有驗證器：密碼正確也不進後台，並說明要先啟用', async () => {
        const { AdminLogin } = await import('../../../src/features/admin/components/AdminLogin');
        const onSuccess = vi.fn();
        const { container } = render(<AdminLogin supabase={client} onSuccess={onSuccess} />);
        fireEvent.change(container.querySelector('input[type=email]')!, { target: { value: 'a@example.test' } });
        fireEvent.change(container.querySelector('input[type=password]')!, { target: { value: 'x' } });
        fireEvent.submit(container.querySelector('form')!);
        expect(await screen.findByText(/先啟用兩步驟驗證/)).toBeTruthy();
        expect(onSuccess).not.toHaveBeenCalled();
    });
    it('查不到驗證等級：不進後台', async () => {
        aal.currentLevel = 'aal2'; aal.fails = true;
        const { AdminPage } = await import('../../../src/features/admin/AdminPage');
        render(<AdminPage />);
        expect(await screen.findByText('管理後台')).toBeTruthy();
        expect(screen.queryByText('後台內容')).toBeNull();
    });
    it.each([['aal1', false], ['aal2', true]])('已登入 %s 開後台：進入＝%s', async (level, ok) => {
        aal.currentLevel = level as string; aal.nextLevel = level as string;
        const { AdminPage } = await import('../../../src/features/admin/AdminPage');
        render(<AdminPage />);
        expect(await screen.findByText(ok ? '後台內容' : '管理後台')).toBeTruthy();
        expect(screen.queryByText(ok ? '管理後台' : '後台內容')).toBeNull();
    });
});
