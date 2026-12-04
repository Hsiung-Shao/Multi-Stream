// /api/account/mfa：兩步驟驗證的備援碼與停用（需 Supabase 登入的 Bearer token）。啟用與輸入驗證碼由前端直接走 Supabase Auth。
//
// GET  → { enabled, codesLeft }
// POST { action: 'codes' }          產生 8 組備援碼（覆蓋舊的），明碼只回這一次；要 aal2
// POST { action: 'disable' }        停用；要 aal2
// POST { action: 'recover', code }  登入了但拿不出驗證碼（aal1）：一組備援碼換「解除兩步驟驗證」

import { jsonResponse, handleOptions } from '../../lib/cors.js';
import { getUserIdFromRequest } from '../../lib/auth-helper.js';
import { rpc, select, update, upsert } from '../../lib/supabase-server.js';
import { logError, logInfo } from '../../lib/logger.js';
import { checkKvQuota, quotaWindow } from '../../lib/rate-limit.js';
import { generateBackupCodes, hashBackupCode } from '../../lib/backup-codes.js';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_BODY = 1024;
const RECOVER_PER_DAY = 5;

/**
 * 驗證器與仍有效的備援碼雜湊；查詢失敗回 null。
 * 備援碼只對「產生當下已存在的驗證器」有效：停用後重新啟用，舊碼不會變成新驗證器的後門。
 */
async function loadState(env, userId) {
    const [f, s] = await Promise.all([
        rpc(env, 'get_user_totp_factors', { p_user_id: userId }),
        select(env, `user_mfa_secrets?user_id=eq.${encodeURIComponent(userId)}&select=backup_codes_hashed,enrolled_at,recovered_count`),
    ]);
    if (!f.ok || !s.ok || !Array.isArray(f.data) || !Array.isArray(s.data)) return null;
    const verified = f.data.filter((x) => x.status === 'verified');
    const row = s.data[0];
    const madeAt = Date.parse(row?.enrolled_at ?? '');
    const valid = verified.length > 0 && verified.every((x) => Date.parse(x.created_at) <= madeAt);
    return {
        factors: f.data,
        verified,
        hashes: valid && Array.isArray(row.backup_codes_hashed) ? row.backup_codes_hashed : [],
        recoveredCount: row?.recovered_count ?? 0,
    };
}

/** 次數上限；與 checkKvQuota 不同：限流儲存不能用時不放行，否則備援碼可以無限猜。回 null＝無法判斷 */
async function takeRecoverAttempt(kv, userId) {
    const key = `mfa-recover:${userId}:${quotaWindow().day}`;
    try {
        const count = parseInt((await kv.get(key)) || '0', 10);
        if (count >= RECOVER_PER_DAY) return false;
        await kv.put(key, String(count + 1), { expirationTtl: 90000 });
        return true;
    } catch {
        return null;
    }
}

const clearCodes = (env, userId, extra = {}) =>
    update(env, 'user_mfa_secrets', `user_id=eq.${encodeURIComponent(userId)}`, { backup_codes_hashed: [], ...extra });

export async function onRequestGet({ request, env }) {
    const reply = (data, status = 200) => jsonResponse(data, status, request, NO_STORE);
    const { userId, verified, mfaPending } = await getUserIdFromRequest(request, env);
    if (!verified || !userId) return reply({ ok: false, error: 'unauthorized' }, 401);
    if (mfaPending) return reply({ ok: false, error: 'mfa_required' }, 403);
    const state = await loadState(env, userId);
    if (!state) return reply({ ok: false, error: 'upstream' }, 502);
    return reply({ ok: true, enabled: state.verified.length > 0, codesLeft: state.hashes.length });
}

export async function onRequestPost({ request, env }) {
    const reply = (data, status = 200) => jsonResponse(data, status, request, NO_STORE);
    const { userId, verified, aal, mfaPending } = await getUserIdFromRequest(request, env);
    if (!verified || !userId) return reply({ ok: false, error: 'unauthorized' }, 401);

    let body = null;
    try {
        const text = await request.text();
        if (text.length <= MAX_BODY) body = JSON.parse(text);
    } catch { /* 不是 JSON：下面一律 400 */ }

    if (body?.action === 'recover') {
        if (typeof body.code !== 'string' || body.code.length < 10 || body.code.length > 20) return reply({ ok: false, error: 'bad_request' }, 400);
        if (!mfaPending) return reply({ ok: false, error: 'not_needed' }, 409);
        const allowed = await takeRecoverAttempt(env.RATE_LIMIT_KV, userId);
        if (allowed === null) return reply({ ok: false, error: 'unavailable' }, 503);
        if (!allowed) return reply({ ok: false, error: 'rate_limited' }, 429);

        const state = await loadState(env, userId);
        if (!state) return reply({ ok: false, error: 'upstream' }, 502);
        if (!state.hashes.includes(await hashBackupCode(body.code))) {
            await logInfo(env, 'account-mfa', 'recover invalid code', { userId });
            return reply({ ok: false, error: 'invalid_code' }, 400);
        }
        // 直接刪驗證器不會把其他登入降回 aal1：遺失的裝置可能還登入著。先登出它們（這一個保留），失敗就不解除，可重試
        const others = await fetch(`${env.SUPABASE_URL}/auth/v1/logout?scope=others`, {
            method: 'POST',
            headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: request.headers.get('Authorization') },
        }).catch(() => null);
        if (!others?.ok) {
            await logError(env, 'account-mfa', `recover logout others ${others?.status ?? 'network'}`, { userId });
            return reply({ ok: false, error: 'upstream' }, 502);
        }
        // 先解除驗證器再作廢備援碼：反過來的話，解除失敗會讓使用者手上的碼全部報廢、再也進不來
        for (const f of state.factors) {
            const res = await rpc(env, 'delete_user_totp_factor', { p_user_id: userId, p_factor_id: f.id });
            if (!res.ok) {
                await logError(env, 'account-mfa', `recover delete factor ${res.status}`, { userId });
                return reply({ ok: false, error: 'upstream' }, 502);
            }
        }
        const cleared = await clearCodes(env, userId, { recovered_at: new Date().toISOString(), recovered_count: state.recoveredCount + 1 });
        if (!cleared.ok) await logError(env, 'account-mfa', `recover clear codes ${cleared.status}`, { userId });
        await logInfo(env, 'account-mfa', 'recovered with backup code', { userId });
        return reply({ ok: true });
    }

    if (body?.action !== 'codes' && body?.action !== 'disable') return reply({ ok: false, error: 'bad_request' }, 400);
    if (mfaPending || aal !== 'aal2') return reply({ ok: false, error: 'mfa_required' }, 403);
    if (!(await checkKvQuota(env.RATE_LIMIT_KV, `account-mfa:${userId}:${quotaWindow().hour}`, 20, 3700))) {
        return reply({ ok: false, error: 'rate_limited' }, 429);
    }
    const state = await loadState(env, userId);
    if (!state) return reply({ ok: false, error: 'upstream' }, 502);
    if (state.verified.length === 0) return reply({ ok: false, error: 'not_enabled' }, 409);

    if (body.action === 'codes') {
        const codes = generateBackupCodes();
        const saved = await upsert(env, 'user_mfa_secrets', [{
            user_id: userId,
            backup_codes_hashed: await Promise.all(codes.map(hashBackupCode)),
            enrolled_at: new Date().toISOString(),
        }], { onConflict: 'user_id' });
        if (!saved.ok) {
            await logError(env, 'account-mfa', `save codes ${saved.status}`, { userId });
            return reply({ ok: false, error: 'upstream' }, 502);
        }
        return reply({ ok: true, codes });
    }

    // 用使用者自己的權杖解除：Supabase 會再檢查一次 aal2，並把其他登入降回 aal1
    for (const f of state.verified) {
        const res = await fetch(`${env.SUPABASE_URL}/auth/v1/factors/${encodeURIComponent(f.id)}`, {
            method: 'DELETE',
            headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: request.headers.get('Authorization') },
        }).catch(() => null);
        if (!res?.ok) {
            await logError(env, 'account-mfa', `disable ${res?.status ?? 'network'}`, { userId });
            return reply({ ok: false, error: 'upstream' }, 502);
        }
    }
    const cleared = await clearCodes(env, userId);
    if (!cleared.ok) await logError(env, 'account-mfa', `disable clear codes ${cleared.status}`, { userId });
    await logInfo(env, 'account-mfa', 'disabled', { userId });
    return reply({ ok: true });
}

export const onRequestOptions = ({ request }) => handleOptions(request, { methods: 'GET, POST, OPTIONS' });
