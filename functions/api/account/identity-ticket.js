// POST /api/account/identity-ticket：綁定／解除登入方式前，先要一張一次性許可（需 Supabase 登入的 Bearer token）。
//
// GoTrue 的綁定與解除不檢查 AAL：盜到任一家登入（aal1）的人就能綁上自己的帳號、解除正主的登入方式。
// auth.identities 的觸發器（migration 20261202120000）對開了 2FA 的帳號只放行這裡在 aal2 下發的許可：
// 限定使用者＋動作＋平台、5 分鐘內有效、用一次就作廢。沒開 2FA 的帳號也發（觸發器不會檢查，前端流程一致）。

import { jsonResponse, handleOptions } from '../../lib/cors.js';
import { getUserIdFromRequest } from '../../lib/auth-helper.js';
import { rpc } from '../../lib/supabase-server.js';
import { checkKvQuota, quotaWindow } from '../../lib/rate-limit.js';

const NO_STORE = { 'Cache-Control': 'no-store' };
const ACTIONS = new Set(['link', 'unlink']);
const PROVIDERS = new Set(['twitch', 'google', 'discord']);
const MAX_BODY = 1024;

export async function onRequestPost(context) {
    const { request, env } = context;
    const reply = (data, status) => jsonResponse(data, status, request, NO_STORE);

    const { userId, verified, mfaPending } = await getUserIdFromRequest(request, env);
    if (!verified || !userId) return reply({ ok: false, error: 'unauthorized' }, 401);
    if (mfaPending) return reply({ ok: false, error: 'mfa_required' }, 403);

    let body = null;
    try {
        const text = await request.text();
        if (text.length <= MAX_BODY) body = JSON.parse(text);
    } catch { /* 不是 JSON：下面一律 400 */ }
    const action = body?.action;
    const provider = body?.provider;
    if (!ACTIONS.has(action) || !PROVIDERS.has(provider)) return reply({ ok: false, error: 'bad_request' }, 400);

    if (!(await checkKvQuota(env.RATE_LIMIT_KV, `identity-ticket:${userId}:${quotaWindow().hour}`, 20, 3700))) {
        return reply({ ok: false, error: 'rate_limited' }, 429);
    }

    const res = await rpc(env, 'issue_identity_ticket', { p_user: userId, p_action: action, p_provider: provider });
    if (!res.ok) return reply({ ok: false, error: 'upstream' }, 502);
    return reply({ ok: true }, 200);
}

export const onRequestOptions = ({ request }) => handleOptions(request, { methods: 'POST, OPTIONS' });
