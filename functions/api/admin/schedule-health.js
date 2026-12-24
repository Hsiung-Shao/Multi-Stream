// Admin：每日週表排程的健康狀態（管理者本人的登入權杖＋aal2，見 lib/auth-helper.js gateAdmin）
//
// GET /api/admin/schedule-health
//     → { ok: true, health: { status: 'ok'|'alert'|'unknown', last_finished_at, problems: [{ code, detail }], sources } }
//     讀不到回 500（後台卡片顯示「未知」）

import { jsonResponse, handleOptions } from '../../lib/cors.js';
import { gateAdmin } from '../../lib/auth-helper.js';
import { logError } from '../../lib/logger.js';
import { fetchSchedulePostsHealth } from '../../lib/schedule-health.js';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function onRequestGet(context) {
    const { request, env } = context;
    const gate = await gateAdmin(request, env);
    if (!gate.ok) return gate.response;

    const { ok, res, health } = await fetchSchedulePostsHealth(env);
    if (!ok) {
        await logError(env, 'admin-schedule-health', 'rpc failed', { metadata: { status: res.status, error: res.error?.slice(0, 300) } });
        return jsonResponse({ ok: false, error: 'fetch_failed' }, 500, request, NO_STORE);
    }
    return jsonResponse({ ok: true, health }, 200, request, NO_STORE);
}

export async function onRequestOptions(context) {
    return handleOptions(context.request, { methods: 'GET, OPTIONS' });
}
