// 每日週表排程健康：/api/admin/schedule-health（站方）與 /api/status 的 schedulePosts（公開，只給代碼）
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { adminHeaders, stubAdminFetch } from '../helpers/adminAuth';
// @ts-expect-error functions 是純 JS
import { onRequestGet as adminGet } from '../../functions/api/admin/schedule-health.js';
// @ts-expect-error functions 是純 JS
import { buildStatus, resetStatusMemo } from '../../functions/api/status.js';

const ENV = { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon' };
const ALERT = { status: 'alert', last_finished_at: '2026-12-22T02:00:00Z', problems: [{ code: 'source_x', detail: 'X 來源成功 1/10' }], sources: {} };

let health: () => Response;
beforeEach(() => {
    resetStatusMemo();
    health = () => new Response(JSON.stringify(ALERT));
    stubAdminFetch(async (input: unknown) => {
        const url = String(input);
        if (url.includes('/rpc/schedule_posts_health')) return health();
        if (url.startsWith('http://sb/')) return new Response('[]');
        return new Response('{}', { status: 500 });
    });
});
afterEach(() => vi.unstubAllGlobals());

const get = (headers: Record<string, string>) => adminGet({ request: new Request('https://multistreaming.org/api/admin/schedule-health', { headers }), env: ENV });

describe('/api/admin/schedule-health', () => {
    it('沒有管理者權杖就拒絕', async () => {
        const res = await get({});
        expect(res.status).toBe(401);
    });

    it('管理者拿到狀態與每個問題的說明', async () => {
        const res = await get(adminHeaders);
        expect(res.status).toBe(200);
        expect(res.headers.get('Cache-Control')).toBe('no-store');
        expect((await res.json()).health).toMatchObject({ status: 'alert', problems: ALERT.problems });
    });

    it('RPC 讀不到回 500（卡片顯示未知），不回假的正常', async () => {
        health = () => new Response('{"message":"missing"}', { status: 404 });
        const res = await get(adminHeaders);
        expect(res.status).toBe(500);
    });
});

describe('/api/status schedulePosts', () => {
    const run = async () => buildStatus({ env: ENV }, Date.now());

    it('異常＝degraded，只給代碼、不給說明', async () => {
        const body = await run();
        expect(body.schedulePosts).toEqual({ status: 'degraded', problems: ['source_x'] });
        expect(JSON.stringify(body)).not.toContain('X 來源成功');
    });

    it.each([
        ['ok', 'operational'],
        ['unknown', 'unknown'],
    ])('RPC %s → %s', async (from, to) => {
        health = () => new Response(JSON.stringify({ status: from, last_finished_at: null, problems: [], sources: {} }));
        expect((await run()).schedulePosts).toEqual({ status: to, problems: [] });
    });

    it('讀失敗是 unknown，不影響 overall', async () => {
        const overall = (await run()).overall;
        health = () => new Response('boom', { status: 500 });
        const body = await run();
        expect(body.schedulePosts).toEqual({ status: 'unknown', problems: [] });
        expect(body.overall).toBe(overall);
    });
});
