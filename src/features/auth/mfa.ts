/** 兩步驟驗證：啟用走 Supabase Auth，備援碼與停用走 /api/account/mfa。驗證碼輸入（升到 aal2）見 cloudSync/remote.ts */
import { getSupabase } from '../../lib/supabase';
import { getAccessToken } from './authStore';
import { withTimeout } from '../favorites/cloudSync/remote';
import { track } from '../../utils/analytics';

const TIMEOUT_MS = 15_000;

export interface MfaStatus { enabled: boolean; codesLeft: number }
interface ApiResult { ok: boolean; error?: string; enabled?: boolean; codesLeft?: number; codes?: string[] }

/** 失敗一律回 ok:false，error 是伺服器的錯誤碼（網路錯誤沒有） */
async function callApi(body?: object): Promise<ApiResult> {
    try {
        const token = await getAccessToken(true);
        if (!token) return { ok: false };
        const res = await fetch('/api/account/mfa', {
            method: body ? 'POST' : 'GET',
            headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            ...(body ? { body: JSON.stringify(body) } : {}),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const data = await res.json().catch(() => null) as ApiResult | null;
        return { ...data, ok: res.ok };
    } catch {
        return { ok: false };
    }
}

/** 'locked'＝已啟用、這次登入還沒輸入驗證碼；null＝查不到 */
export async function fetchMfaStatus(): Promise<MfaStatus | 'locked' | null> {
    const r = await callApi();
    if (r.error === 'mfa_required') return 'locked';
    return r.ok ? { enabled: !!r.enabled, codesLeft: r.codesLeft ?? 0 } : null;
}

export const newBackupCodes = async () => (await callApi({ action: 'codes' })).codes ?? null;
export async function disableMfa(): Promise<boolean> {
    const { ok } = await callApi({ action: 'disable' });
    if (ok) track.twoFactorDisable('settings');
    return ok;
}

/** 用備援碼解除兩步驟驗證；已經不需要驗證（別處先解除了）也算成功 */
export async function recoverWithBackupCode(code: string): Promise<'ok' | 'wrong' | 'limited' | 'failed'> {
    const r = await callApi({ action: 'recover', code });
    if (r.ok) track.twoFactorDisable('backup_code');
    if (r.ok || r.error === 'not_needed') return 'ok';
    return r.error === 'invalid_code' || r.error === 'bad_request' ? 'wrong' : r.error === 'rate_limited' ? 'limited' : 'failed';
}

export interface Enrollment { factorId: string; qr: string; secret: string }

/** 開始啟用：先清掉上次沒完成的驗證器（Supabase 不允許同名重複） */
export async function startEnroll(): Promise<Enrollment | null> {
    try {
        const sb = await getSupabase();
        if (!sb) return null;
        const list = await withTimeout(sb.auth.mfa.listFactors());
        for (const f of list?.data?.all ?? []) {
            if (f.status !== 'verified') await withTimeout(sb.auth.mfa.unenroll({ factorId: f.id }));
        }
        const res = await withTimeout(sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'MultiStream Hub' }));
        if (!res || res.error || !res.data) return null;
        return { factorId: res.data.id, qr: res.data.totp.qr_code, secret: res.data.totp.secret };
    } catch {
        return null;
    }
}

export async function confirmEnroll(factorId: string, code: string): Promise<boolean> {
    try {
        const sb = await getSupabase();
        const res = sb && await withTimeout(sb.auth.mfa.challengeAndVerify({ factorId, code }));
        const enabled = !!res && !res.error;
        if (enabled) track.twoFactorEnable();
        return enabled;
    } catch {
        return false;
    }
}

export async function cancelEnroll(factorId: string): Promise<void> {
    // 清不掉也沒關係：下次啟用前會再清一次
    try {
        const sb = await getSupabase();
        if (sb) await withTimeout(sb.auth.mfa.unenroll({ factorId }));
    } catch { /* 同上 */ }
}
