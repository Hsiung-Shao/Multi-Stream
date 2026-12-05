// 管理 API 驗證：只收管理者本人的 Supabase 權杖（aal2＋trust_level='admin'）。
// 自動掃 functions/api/admin 底下所有 handler，新增的端點沒過 gateAdmin 會在這裡紅燈。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { gateAdmin } from '../../functions/lib/auth-helper.js';
import { ADMIN_UID, makeJwt } from '../helpers/adminAuth';

type Handler = (ctx: unknown) => Promise<Response>;
const modules = import.meta.glob<Record<string, Handler>>('../../functions/api/admin/**/*.js', { eager: true });
const handlers = Object.entries(modules).flatMap(([file, mod]) =>
    Object.entries(mod)
        .filter(([name]) => /^onRequest(Get|Post|Put|Patch|Delete)?$/.test(name))
        .map(([name, fn]) => ({ label: `${file.replace('../../functions', '')} ${name}`, fn })),
);

const ENV = () => ({ SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'srk', ADMIN_API_TOKEN: 'old-static-token' });

let calls: string[] = [];
let authStatus = 200;
let profile: () => Response;

beforeEach(() => {
    calls = [];
    authStatus = 200;
    profile = () => new Response(JSON.stringify([{ trust_level: 'admin' }]));
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        calls.push(url);
        if (url === 'http://sb/auth/v1/user') {
            return new Response(authStatus === 200 ? JSON.stringify({ id: ADMIN_UID }) : '{}', { status: authStatus });
        }
        if (url.startsWith('http://sb/rest/v1/user_profiles?')) return profile();
        if (url.startsWith('http://sb/rest/v1/system_logs')) return new Response('[]', { status: 201 });
        return new Response('[]');
    }));
});
afterEach(() => vi.unstubAllGlobals());

const request = (headers: Record<string, string>) =>
    new Request('https://multistreaming.org/api/admin/x', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' });
const bearer = (aal: 'aal1' | 'aal2') => ({ Authorization: `Bearer ${makeJwt(aal)}` });
/** 除了驗身分與寫 log 以外碰到的資料 */
const dataCalls = () => calls.filter((u) => !/\/auth\/v1\/user$|\/user_profiles\?|\/system_logs/.test(u));

const rejections: { name: string; headers: Record<string, string>; setup?: () => void; status: number; error: string }[] = [
    { name: '沒帶權杖', headers: {}, status: 401, error: 'unauthorized' },
    { name: '只帶舊的 X-Admin-Token', headers: { 'X-Admin-Token': 'old-static-token' }, status: 401, error: 'unauthorized' },
    { name: '舊密鑰當 Bearer', headers: { Authorization: 'Bearer old-static-token' }, status: 401, error: 'unauthorized' },
    { name: 'Supabase 驗不過', headers: bearer('aal2'), setup: () => { authStatus = 401; }, status: 401, error: 'unauthorized' },
    { name: '管理者但 aal1', headers: bearer('aal1'), status: 403, error: 'mfa_required' },
    { name: '非管理者', headers: bearer('aal2'), setup: () => { profile = () => new Response(JSON.stringify([{ trust_level: 'trusted' }])); }, status: 403, error: 'forbidden' },
    { name: '審核者不是管理者', headers: bearer('aal2'), setup: () => { profile = () => new Response(JSON.stringify([{ trust_level: 'moderator' }])); }, status: 403, error: 'forbidden' },
    { name: '沒有 profile', headers: bearer('aal2'), setup: () => { profile = () => new Response('[]'); }, status: 403, error: 'forbidden' },
    { name: '查身分失敗不放行', headers: bearer('aal2'), setup: () => { profile = () => new Response('boom', { status: 500 }); }, status: 502, error: 'upstream' },
];

describe('管理 API 拒絕情境', () => {
    it('掃得到所有管理端點', () => {
        expect(Object.keys(modules).length).toBeGreaterThanOrEqual(8);
        expect(handlers.length).toBeGreaterThanOrEqual(22);
    });

    it.each(rejections)('$name → $status $error，每支 handler 都不碰資料', async ({ headers, setup, status, error }) => {
        setup?.();
        for (const { label, fn } of handlers.filter((h) => !h.label.endsWith('onRequestOptions'))) {
            const res = await fn({ request: request(headers), env: ENV(), params: { id: ADMIN_UID }, waitUntil: () => {} });
            expect(res.status, label).toBe(status);
            expect(((await res.json()) as { error: string }).error, label).toBe(error);
        }
        expect(dataCalls()).toEqual([]);
    });
});

describe('gateAdmin', () => {
    it('aal2 的管理者通過，回傳 userId；查的是本人的 profile', async () => {
        expect(await gateAdmin(request(bearer('aal2')), ENV())).toEqual({ ok: true, userId: ADMIN_UID });
        expect(calls).toContain(`http://sb/rest/v1/user_profiles?supabase_auth_id=eq.${ADMIN_UID}&select=trust_level&limit=1`);
    });

    it('後端缺 Supabase 環境變數 → 503', async () => {
        const gate = await gateAdmin(request(bearer('aal2')), {});
        expect(gate.ok).toBe(false);
        expect(gate.ok === false && gate.response.status).toBe(503);
        expect(calls).toEqual([]);
    });
});
