// 每日週表排程的健康狀態（RPC schedule_posts_health，migration 20261222022217，只有 service_role 能呼叫）。
// /api/status（公開，只給代碼）與 /api/admin/schedule-health（站方，含說明）共用。

import { rpc } from './supabase-server.js';

const STATUSES = ['ok', 'alert', 'unknown'];

/**
 * 讀一次健康狀態。回傳 { ok, res, health }：
 * ok=false 是讀不到或形狀不對；RPC 自己回的 'unknown'（還沒有任何一輪跑完）是 ok=true。
 */
export async function fetchSchedulePostsHealth(env, opts = {}) {
    const res = await rpc(env, 'schedule_posts_health', {}, opts);
    const d = res.ok ? res.data : null;
    if (!d || typeof d !== 'object' || !STATUSES.includes(d.status)) return { ok: false, res, health: null };
    const problems = (Array.isArray(d.problems) ? d.problems : [])
        .filter((p) => p && typeof p.code === 'string')
        .map((p) => ({ code: p.code, detail: typeof p.detail === 'string' ? p.detail : '' }));
    return {
        ok: true,
        res,
        health: {
            status: d.status,
            last_finished_at: typeof d.last_finished_at === 'string' ? d.last_finished_at : null,
            problems,
            sources: d.sources && typeof d.sources === 'object' ? d.sources : {},
        },
    };
}

/** 公開版：不帶 detail。讀不到或還不知道一律 unknown，不能當成正常 */
export function publicScheduleHealth(health) {
    const status = health?.status === 'ok' ? 'operational' : health?.status === 'alert' ? 'degraded' : 'unknown';
    return { status, problems: status === 'degraded' ? health.problems.map((p) => p.code) : [] };
}
