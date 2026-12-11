// 兩步驟驗證的 GA4 事件（openspec/specs/analytics-events）：啟用、停用成功才送，失敗不送。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSupabase, track } = vi.hoisted(() => ({
    getSupabase: vi.fn(),
    track: { twoFactorEnable: vi.fn(), twoFactorDisable: vi.fn() },
}));
vi.mock('../../../src/lib/supabase', () => ({ getSupabase }));
vi.mock('../../../src/features/auth/authStore', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../../../src/utils/analytics', () => ({ track }));

import { confirmEnroll, disableMfa, recoverWithBackupCode } from '../../../src/features/auth/mfa';

const api = (status: number, body: unknown = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const verifier = (error: unknown) =>
    getSupabase.mockResolvedValue({ auth: { mfa: { challengeAndVerify: vi.fn(async () => ({ data: {}, error })) } } });

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('啟用兩步驟驗證', () => {
    it('驗證碼正確：送 two_factor_enable', async () => {
        verifier(null);
        expect(await confirmEnroll('factor', '123456')).toBe(true);
        expect(track.twoFactorEnable).toHaveBeenCalledTimes(1);
    });

    it('驗證碼錯誤：不送', async () => {
        verifier({ message: 'invalid code' });
        expect(await confirmEnroll('factor', '000000')).toBe(false);
        expect(track.twoFactorEnable).not.toHaveBeenCalled();
    });
});

describe('停用兩步驟驗證', () => {
    it('在設定頁停用成功：entry_point 是 settings', async () => {
        api(200);
        expect(await disableMfa()).toBe(true);
        expect(track.twoFactorDisable.mock.calls).toEqual([['settings']]);
    });

    it('停用失敗：不送', async () => {
        api(403, { error: 'mfa_required' });
        expect(await disableMfa()).toBe(false);
        expect(track.twoFactorDisable).not.toHaveBeenCalled();
    });

    it('用備援碼解除成功：entry_point 是 backup_code', async () => {
        api(200);
        expect(await recoverWithBackupCode('abcd-efgh')).toBe('ok');
        expect(track.twoFactorDisable.mock.calls).toEqual([['backup_code']]);
    });

    it('備援碼錯誤：不送', async () => {
        api(400, { error: 'invalid_code' });
        expect(await recoverWithBackupCode('xxxx-xxxx')).toBe('wrong');
        expect(track.twoFactorDisable).not.toHaveBeenCalled();
    });

    it('別處已經解除（not_needed）：這次沒有停用任何東西，不送', async () => {
        api(409, { error: 'not_needed' });
        expect(await recoverWithBackupCode('abcd-efgh')).toBe('ok');
        expect(track.twoFactorDisable).not.toHaveBeenCalled();
    });
});
