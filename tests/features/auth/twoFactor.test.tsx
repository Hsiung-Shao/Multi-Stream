// 帳號區的兩步驟驗證（T1～T4、T6～T8）與帳號卡片文字；只 mock 外部 I/O：getSupabase 的假 client 與 fetch
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { mfa, client, getSupabase } = vi.hoisted(() => {
    const mfa = {
        listFactors: vi.fn(),
        enroll: vi.fn(),
        unenroll: vi.fn(async () => ({ data: {}, error: null })),
        challengeAndVerify: vi.fn(),
        getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null })),
    };
    const client = {
        auth: {
            mfa,
            getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok', user: { id: 'u1' } } }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: { id: 'u1', factors: [{ status: 'verified' }] } }, error: null })),
            refreshSession: vi.fn(async () => ({ data: { session: { access_token: 'tok2', user: { id: 'u1', user_metadata: {}, app_metadata: { providers: ['twitch'] } } } }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
        rpc: vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) })),
    };
    return { mfa, client, getSupabase: vi.fn(async () => client) };
});
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));

import { AccountSection } from '../../../src/features/auth/AccountSection';
import { MfaPrompt } from '../../../src/features/auth/TwoFactor';
import { LoginPage } from '../../../src/components/Pages/LoginPage';
import { useAuthStore } from '../../../src/features/auth/authStore';
import { useSyncStatus } from '../../../src/features/favorites/cloudSync/syncEngine';

const t = (key: string, o: Record<string, unknown> = {}) => String(i18n.t(key, { ns: 'common', ...o }));
const CODES = ['AAAAA-BBBBB', 'CCCCC-DDDDD'];
let server: { enabled: boolean; codesLeft: number; mfaRequired?: boolean; post: (b: Record<string, unknown>) => Response };
let posts: Record<string, unknown>[];
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    posts = [];
    server = { enabled: false, codesLeft: 0, post: () => json({ ok: true, codes: CODES }) };
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
            const body = JSON.parse(String(init.body));
            posts.push(body);
            return server.post(body);
        }
        return server.mfaRequired ? json({ ok: false, error: 'mfa_required' }, 403) : json({ ok: true, enabled: server.enabled, codesLeft: server.codesLeft });
    }));
    mfa.listFactors.mockReset().mockResolvedValue({ data: { all: [], totp: [] }, error: null });
    mfa.enroll.mockReset().mockResolvedValue({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'SECRET234' } }, error: null });
    mfa.challengeAndVerify.mockReset().mockResolvedValue({ data: {}, error: null });
    mfa.unenroll.mockClear();
    client.auth.refreshSession.mockClear();
    useAuthStore.setState({ status: 'authed', user: { id: 'u1', displayName: 'Jane', providers: ['email', 'twitch', 'google'] }, signInError: null });
    useSyncStatus.setState({ state: 'ok' });
});
afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState({ status: 'anon', user: null, signInError: null });
    useSyncStatus.setState({ state: 'idle' });
});

const startEnroll = async () => {
    render(<AccountSection />);
    fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_enable') }));
    await screen.findByText('SECRET234');
};
const enterCode = (code: string) => {
    fireEvent.change(screen.getByLabelText(t('auth.mfa_code')), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: t('auth.mfa_verify') }));
};

describe('啟用', () => {
    it('T1 掃碼後輸入正確的碼：顯示備援碼，按完成後變成已啟用', async () => {
        await startEnroll();
        expect(screen.getByRole('img', { name: t('auth.tfa_qr_alt') })).toBeTruthy();
        server.enabled = true;
        server.codesLeft = 8;
        enterCode('123456');
        expect(await screen.findByText(CODES[0])).toBeTruthy();
        expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
        expect(posts).toEqual([{ action: 'codes' }]);
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_codes_saved') }));
        expect(await screen.findByText(t('auth.tfa_on', { count: 8 }))).toBeTruthy();
        expect(screen.queryByText(CODES[0])).toBeNull();
    });
    it('T2 碼錯：顯示錯誤、沒有備援碼、可以再輸入', async () => {
        await startEnroll();
        mfa.challengeAndVerify.mockResolvedValueOnce({ data: null, error: { message: 'bad' } });
        enterCode('000000');
        expect(await screen.findByText(t('auth.mfa_failed'))).toBeTruthy();
        expect(posts).toEqual([]);
        enterCode('123456');
        expect(await screen.findByText(CODES[0])).toBeTruthy();
    });
    it('確認中與產生備援碼時都不能取消（否則會刪掉剛啟用的驗證器）', async () => {
        await startEnroll();
        let finish: (v: unknown) => void = () => {};
        mfa.challengeAndVerify.mockReturnValueOnce(new Promise(r => { finish = r; }));
        enterCode('123456');
        await waitFor(() => expect((screen.getByRole('button', { name: t('auth.cancel') }) as HTMLButtonElement).disabled).toBe(true));
        let sendCodes: (r: Response) => void = () => {};
        const normal = fetch;
        vi.stubGlobal('fetch', vi.fn((u: string, i?: RequestInit) => i?.method === 'POST' ? new Promise<Response>(r => { sendCodes = r; }) : normal(u, i)));
        finish({ data: {}, error: null });
        await waitFor(() => expect(screen.queryByRole('button', { name: t('auth.cancel') })).toBeNull());
        server.enabled = true;
        await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(c => c[1]?.method === 'POST')).toBe(true));
        sendCodes(json({ ok: true, codes: CODES }));
        expect(await screen.findByText(CODES[0])).toBeTruthy();
        expect(mfa.unenroll).not.toHaveBeenCalled();
    });
    it('取消後重新查狀態：上次確認其實成功時變成登入未完成', async () => {
        await startEnroll();
        server.mfaRequired = true;
        client.auth.refreshSession.mockRejectedValueOnce(new Error('offline'));
        fireEvent.click(screen.getByRole('button', { name: t('auth.cancel') }));
        expect(await screen.findByText(t('auth.mfa_needs_toast'))).toBeTruthy();
    });
    it('換成另一個帳號：不留上一個帳號的備援碼', async () => {
        await startEnroll();
        enterCode('123456');
        await screen.findByText(CODES[0]);
        act(() => useAuthStore.setState({ user: { id: 'u2', displayName: 'Bob', providers: ['twitch'] } }));
        await waitFor(() => expect(screen.queryByText(CODES[0])).toBeNull());
    });
    it('T2 中途取消：丟掉未完成的驗證器、回到未啟用', async () => {
        await startEnroll();
        fireEvent.click(screen.getByRole('button', { name: t('auth.cancel') }));
        expect(await screen.findByRole('button', { name: t('auth.tfa_enable') })).toBeTruthy();
        expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f1' });
    });
    it('T2 上次沒完成的驗證器先清掉再重新開始，不動已驗證的', async () => {
        mfa.listFactors.mockResolvedValue({ data: { all: [{ id: 'old', factor_type: 'totp', status: 'unverified' }, { id: 'keep', factor_type: 'totp', status: 'verified' }], totp: [] }, error: null });
        await startEnroll();
        expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'old' }]]);
    });
    it('已啟用但備援碼沒產生成功：提示可以再產生', async () => {
        await startEnroll();
        server.enabled = true;
        server.post = () => json({ ok: false }, 502);
        enterCode('123456');
        expect(await screen.findByText(t('auth.tfa_codes_failed'))).toBeTruthy();
        expect(await screen.findByRole('button', { name: t('auth.tfa_codes_new') })).toBeTruthy();
    });
    it('查不到狀態：顯示錯誤，不顯示啟用鈕', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({}, 502)));
        render(<AccountSection />);
        expect(await screen.findByText(t('auth.tfa_load_failed'))).toBeTruthy();
        expect(screen.queryByRole('button', { name: t('auth.tfa_enable') })).toBeNull();
    });
});

describe('停用', () => {
    it('T4 確認後停用，回到未啟用', async () => {
        server.enabled = true;
        server.codesLeft = 8;
        render(<AccountSection />);
        fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_disable') }));
        server.post = () => { server.enabled = false; return json({ ok: true }); };
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.tfa_disable') }));
        expect(await screen.findByRole('button', { name: t('auth.tfa_enable') })).toBeTruthy();
        expect(posts).toEqual([{ action: 'disable' }]);
    });
    it('失敗時顯示錯誤、維持已啟用', async () => {
        server.enabled = true;
        server.post = () => json({ ok: false }, 502);
        render(<AccountSection />);
        fireEvent.click(await screen.findByRole('button', { name: t('auth.tfa_disable') }));
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.tfa_disable') }));
        expect(await screen.findByText(t('auth.tfa_failed'))).toBeTruthy();
        expect(screen.getByRole('button', { name: t('auth.tfa_disable') })).toBeTruthy();
    });
});

const status = () => useAuthStore.getState().status;

describe('登入後還沒輸入驗證碼', () => {
    beforeEach(() => useAuthStore.setState({ status: 'mfa', user: null }));
    const recover = async (code: string) => {
        render(<MfaPrompt />);
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_use_backup') }));
        fireEvent.change(await screen.findByLabelText(t('auth.tfa_backup_code')), { target: { value: code } });
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_recover') }));
    };
    it('T3 帳號區不顯示名稱、登入方式與兩步驟驗證，只有繼續登入與取消', () => {
        render(<AccountSection />);
        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual([t('auth.mfa_needs_toast_action'), t('auth.sign_in_cancel')]);
        expect(screen.queryByText(t('auth.link_title'))).toBeNull();
        expect(screen.queryByText('Jane')).toBeNull();
        expect(fetch).not.toHaveBeenCalled();
    });
    it('T6 備援碼正確：送出救回，換新 session 後算登入完成', async () => {
        server.post = () => json({ ok: true });
        await recover('aaaaa-bbbbb');
        await waitFor(() => expect(status()).toBe('authed'));
        expect(posts).toEqual([{ action: 'recover', code: 'aaaaa-bbbbb' }]);
    });
    it.each([
        ['碼錯', 400, 'invalid_code', 'auth.tfa_backup_wrong'],
        ['次數用完', 429, 'rate_limited', 'auth.tfa_backup_limited'],
        ['服務不可用', 503, 'unavailable', 'auth.tfa_failed'],
    ])('T7 %s：顯示對應訊息，仍未登入', async (_n, http, error, key) => {
        server.post = () => json({ ok: false, error }, http);
        await recover('AAAAA-BBBBB');
        expect(await screen.findByText(t(key))).toBeTruthy();
        expect(status()).toBe('mfa');
    });
    it('T6 已經不需要驗證（別處解除了）：直接算登入完成', async () => {
        server.post = () => json({ ok: false, error: 'not_needed' }, 409);
        await recover('AAAAA-BBBBB');
        await waitFor(() => expect(status()).toBe('authed'));
    });
});

it('伺服器說要先驗證（畫面還不知道）：變成登入未完成', async () => {
    client.auth.refreshSession.mockRejectedValueOnce(new Error('offline'));
    server.mfaRequired = true;
    render(<AccountSection />);
    await waitFor(() => expect(status()).toBe('mfa'));
});

describe('帳號卡片', () => {
    it('登入方式顯示平台名稱，不含 email', async () => {
        render(<AccountSection />);
        expect(screen.getByText(t('auth.signed_in_via', { providers: 'Twitch / Google' }))).toBeTruthy();
    });
    it('只剩一種登入方式時說明不能解除', () => {
        useAuthStore.setState({ user: { id: 'u1', displayName: 'Jane', providers: ['email', 'twitch'] } });
        render(<AccountSection />);
        expect(screen.getByText(t('auth.unlink_last'))).toBeTruthy();
    });
    it.each([['provider_email_needs_verification', 'auth.sign_in_failed'], ['unexpected_failure', 'auth.sign_in_failed_autolink']])('登入失敗 %s 顯示 %s', (code, key) => {
        useAuthStore.setState({ status: 'anon', user: null, signInError: code });
        render(<LoginPage />);
        expect(screen.getByRole('alert').textContent).toBe(t(key));
    });
    it('刪除帳號：處理中不能重複按', async () => {
        server.post = () => json({});
        let done: (r: Response) => void = () => {};
        vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/delete') ? new Promise<Response>(r => { done = r; }) : Promise.resolve(json({ ok: true, enabled: false, codesLeft: 0 }))));
        render(<AccountSection />);
        fireEvent.click(screen.getByRole('button', { name: t('auth.delete_account') }));
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: t('auth.delete_account') }));
        const busy = await screen.findByRole('button', { name: t('auth.deleting') }) as HTMLButtonElement;
        expect(busy.disabled).toBe(true);
        await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(c => String(c[0]).includes('/delete'))).toBe(true));
        // 刪除中不能關閉
        fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
        expect(screen.getByRole('alertdialog')).toBeTruthy();
        done(json({}, 502));
        // 失敗訊息顯示在彈窗內、彈窗不關
        expect(await within(screen.getByRole('alertdialog')).findByText(t('auth.delete_failed'))).toBeTruthy();
        // 取消後重開：不留上一次的失敗訊息
        fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t('auth.cancel') }));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        fireEvent.click(screen.getByRole('button', { name: t('auth.delete_account') }));
        expect(within(await screen.findByRole('alertdialog')).queryByText(t('auth.delete_failed'))).toBeNull();
    });
});

// Radix 的「點外面」監聽晚一個 tick 才掛上
const clickOutside = async () => {
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    fireEvent.pointerDown(document.body);
    fireEvent.pointerUp(document.body);
    fireEvent.click(document.body);
};

describe('兩步驟驗證彈窗', () => {
    it('備援碼：沒有關閉鈕、Esc 與點外面都不關、焦點在「複製」，只有「我存好了」能關', async () => {
        await startEnroll();
        enterCode('123456');
        await screen.findByText(CODES[0]);
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getAllByRole('button').map(b => b.textContent)).toEqual([t('auth.tfa_copy'), t('auth.tfa_codes_saved')]);
        await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: t('auth.tfa_copy') })));
        fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
        await clickOutside();
        expect(screen.getByText(CODES[0])).toBeTruthy();
        fireEvent.click(within(dialog).getByRole('button', { name: t('auth.tfa_codes_saved') }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(screen.queryByText(CODES[0])).toBeNull();
    });
    it('啟用中：點外面不關；Esc 等同取消（丟掉未完成的驗證器）', async () => {
        await startEnroll();
        await clickOutside();
        expect(screen.getByText('SECRET234')).toBeTruthy();
        expect(mfa.unenroll).not.toHaveBeenCalled();
        fireEvent.keyDown(screen.getByLabelText(t('auth.mfa_code')), { key: 'Escape' });
        expect(await screen.findByRole('button', { name: t('auth.tfa_enable') })).toBeTruthy();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'f1' }]]);
    });
    it('啟用中：關閉鈕等同取消', async () => {
        await startEnroll();
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('common.close') }));
        await waitFor(() => expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'f1' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
    it('確認中：沒有關閉鈕、Esc 不會取消', async () => {
        await startEnroll();
        let finish: (v: unknown) => void = () => {};
        mfa.challengeAndVerify.mockReturnValueOnce(new Promise(r => { finish = r; }));
        enterCode('123456');
        await waitFor(() => expect(within(screen.getByRole('dialog')).queryByRole('button', { name: t('common.close') })).toBeNull());
        fireEvent.keyDown(screen.getByLabelText(t('auth.mfa_code')), { key: 'Escape' });
        expect(screen.getByText('SECRET234')).toBeTruthy();
        expect(mfa.unenroll).not.toHaveBeenCalled();
        await act(async () => { finish({ data: null, error: { message: 'bad' } }); });
        expect(await screen.findByText(t('auth.mfa_failed'))).toBeTruthy();
    });
    it('登入第二步切換備援碼後，焦點留在切換鈕上', async () => {
        useAuthStore.setState({ status: 'mfa', user: null });
        render(<MfaPrompt />);
        fireEvent.click(screen.getByRole('button', { name: t('auth.tfa_use_backup') }));
        expect(await screen.findByRole('heading', { name: t('auth.tfa_recover_title') })).toBeTruthy();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: t('auth.tfa_use_code') }));
    });
});
