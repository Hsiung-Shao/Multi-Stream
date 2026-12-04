// 兩步驟驗證的備援碼與停用（/api/account/mfa）；只 mock 外部 I/O（fetch、KV），資料庫用記憶體狀態模擬
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestGet, onRequestPost } from '../../functions/api/account/mfa.js';

const UID = '33333333-3333-4333-8333-333333333333';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal: string) => `${b64({ alg: 'HS256' })}.${b64({ sub: UID, aal })}.sig`;
const AAL1 = jwt('aal1');
const AAL2 = jwt('aal2');
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });

type Factor = { id: string; factor_type: string; status: string; created_at: string };
let factors: Factor[];
let secrets: { backup_codes_hashed: string[]; enrolled_at: string | null; recovered_count: number } | null;
let failDelete: boolean;
let gotrueDeletes: { id: string; auth: string | null }[];
let kv: Map<string, string>;
let logoutFails = false;
let logouts: { url: string; auth: string | null }[];

const env = (over: Record<string, unknown> = {}) => ({
    SUPABASE_URL: 'http://sb',
    SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
    RATE_LIMIT_KV: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => { kv.set(k, v); } },
    ...over,
});
const factor = (over: Partial<Factor> = {}): Factor => ({ id: 'f1', factor_type: 'totp', status: 'verified', created_at: '2026-12-01T00:00:00Z', ...over });

beforeEach(() => {
    factors = [factor()];
    secrets = null;
    failDelete = false;
    gotrueDeletes = [];
    logouts = [];
    logoutFails = false;
    kv = new Map();
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        const method = (init?.method || 'GET').toUpperCase();
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        // 每次讀寫都要限定是這個使用者，漏了就當成錯誤
        const scoped = url.includes('/rpc/') ? body.p_user_id === UID
            : url.includes('/rest/v1/user_mfa_secrets') ? (method === 'POST' ? [body].flat().every(r => r.user_id === UID) : url.includes(`user_id=eq.${UID}`)) : true;
        if (!scoped) return json({ message: 'not scoped to user' }, 500);
        if (url.includes('/auth/v1/logout')) { if (logoutFails) return json({}, 503); logouts.push({ url, auth: new Headers(init?.headers).get('Authorization') }); return new Response(null, { status: 204 }); }
        if (url.includes('/auth/v1/factors/')) {
            const id = url.split('/').pop()!;
            gotrueDeletes.push({ id, auth: new Headers(init?.headers).get('Authorization') });
            if (failDelete) return json({ code: 500 }, 500);
            factors = factors.filter(f => f.id !== id);
            return json({ id });
        }
        if (url.includes('/auth/v1/user')) {
            if (new Headers(init?.headers).get('Authorization') === 'Bearer a.b.bad') return json({}, 401);
            return json({ id: UID, factors });
        }
        if (url.includes('/rpc/get_user_totp_factors')) return json(factors);
        if (url.includes('/rpc/delete_user_totp_factor')) {
            if (failDelete) return json({ message: 'x' }, 500);
            const had = factors.some(f => f.id === body.p_factor_id);
            factors = factors.filter(f => f.id !== body.p_factor_id);
            return json(had);
        }
        if (url.includes('/rest/v1/user_mfa_secrets')) {
            if (method === 'GET') return json(secrets ? [secrets] : []);
            if (method === 'POST') { secrets = { ...(secrets ?? { recovered_count: 0 }), ...(Array.isArray(body) ? body[0] : body) }; return new Response('', { status: 201 }); }
            if (method === 'PATCH') { if (secrets) Object.assign(secrets, body); return json(secrets ? [secrets] : []); }
        }
        if (url.includes('/rest/v1/system_logs')) return json([]);
        return new Response('not mocked', { status: 500 });
    }));
});
afterEach(() => vi.unstubAllGlobals());

const request = (method: string, token: string | null, body?: unknown) => new Request('https://multistreaming.org/api/account/mfa', {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});
const get = (token: string | null) => onRequestGet({ request: request('GET', token), env: env() });
const post = (token: string | null, body: unknown, e: Record<string, unknown> = {}) => onRequestPost({ request: request('POST', token, body), env: env(e) });
const makeCodes = async (): Promise<string[]> => (await (await post(AAL2, { action: 'codes' })).json()).codes;

describe('查詢狀態', () => {
    it('沒登入：401', async () => {
        expect((await get(null)).status).toBe(401);
        expect((await get('a.b.bad')).status).toBe(401);
    });
    it('T8 沒啟用：enabled=false、剩 0 組', async () => {
        factors = [];
        expect(await (await get(AAL1)).json()).toEqual({ ok: true, enabled: false, codesLeft: 0 });
    });
    it('只有未完成的驗證器不算啟用', async () => {
        factors = [factor({ status: 'unverified' })];
        expect(await (await get(AAL1)).json()).toMatchObject({ enabled: false });
    });
    it('已啟用但還沒輸入驗證碼：403 mfa_required', async () => {
        const res = await get(AAL1);
        expect(res.status).toBe(403);
        expect((await res.json()).error).toBe('mfa_required');
    });
    it('舊驗證器留下的備援碼不算數', async () => {
        await makeCodes();
        factors = [factor({ id: 'f2', created_at: '2099-01-01T00:00:00Z' })];
        expect(await (await get(AAL2)).json()).toEqual({ ok: true, enabled: true, codesLeft: 0 });
    });
});

describe('產生備援碼', () => {
    it('T1 已驗證：回 8 組不重複的碼，資料庫只存雜湊', async () => {
        const codes = await makeCodes();
        expect(new Set(codes).size).toBe(8);
        for (const c of codes) expect(c).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
        expect(secrets!.backup_codes_hashed).toHaveLength(8);
        for (const h of secrets!.backup_codes_hashed) expect(h).toMatch(/^[0-9a-f]{64}$/);
        expect(await (await get(AAL2)).json()).toEqual({ ok: true, enabled: true, codesLeft: 8 });
    });
    it('還沒輸入驗證碼：403，不動資料', async () => {
        expect((await post(AAL1, { action: 'codes' })).status).toBe(403);
        expect(secrets).toBeNull();
    });
    it('沒啟用：409，不動資料', async () => {
        factors = [];
        expect((await post(AAL2, { action: 'codes' })).status).toBe(409);
        expect(secrets).toBeNull();
    });
    it('重新產生後舊碼失效', async () => {
        const [old] = await makeCodes();
        await makeCodes();
        expect((await post(AAL1, { action: 'recover', code: old })).status).toBe(400);
        expect(factors).toHaveLength(1);
    });
    it('回應不可被快取', async () => {
        expect((await post(AAL2, { action: 'codes' })).headers.get('Cache-Control')).toBe('no-store');
    });
});

describe('停用', () => {
    it('T4 已驗證：用本人的權杖解除驗證器並清空備援碼', async () => {
        await makeCodes();
        expect((await post(AAL2, { action: 'disable' })).status).toBe(200);
        expect(gotrueDeletes).toEqual([{ id: 'f1', auth: `Bearer ${AAL2}` }]);
        expect(factors).toHaveLength(0);
        expect(secrets!.backup_codes_hashed).toEqual([]);
    });
    it('T5 還沒輸入驗證碼：403，驗證器還在', async () => {
        const res = await post(AAL1, { action: 'disable' });
        expect(res.status).toBe(403);
        expect((await res.json()).error).toBe('mfa_required');
        expect(factors).toHaveLength(1);
    });
    it('解除失敗：502，備援碼保留', async () => {
        await makeCodes();
        failDelete = true;
        expect((await post(AAL2, { action: 'disable' })).status).toBe(502);
        expect(secrets!.backup_codes_hashed).toHaveLength(8);
    });
});

describe('用備援碼救回', () => {
    it('T6 正確的碼：解除驗證器、全部備援碼失效、記錄次數', async () => {
        const codes = await makeCodes();
        // 其他裝置登出失敗：不解除、備援碼還能用
        logoutFails = true;
        expect((await post(AAL1, { action: 'recover', code: codes[3] })).status).toBe(502);
        expect(secrets?.backup_codes_hashed).toHaveLength(8);
        expect(factors).toHaveLength(1);
        logoutFails = false;
        const res = await post(AAL1, { action: 'recover', code: ` ${codes[3].toLowerCase()} ` });
        expect(res.status).toBe(200);
        expect(factors).toHaveLength(0);
        expect(secrets).toMatchObject({ backup_codes_hashed: [], recovered_count: 1 });
        expect(logouts).toEqual([{ url: 'http://sb/auth/v1/logout?scope=others', auth: `Bearer ${AAL1}` }]);
    });
    it('T7 錯的碼：400，驗證器還在', async () => {
        await makeCodes();
        const res = await post(AAL1, { action: 'recover', code: 'AAAAA-AAAAA' });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_code');
        expect(factors).toHaveLength(1);
    });
    it('T7 一天第 6 次：429，正確的碼也不行', async () => {
        const [good] = await makeCodes();
        for (let i = 0; i < 5; i++) expect((await post(AAL1, { action: 'recover', code: 'AAAAA-AAAAA' })).status).toBe(400);
        expect((await post(AAL1, { action: 'recover', code: good })).status).toBe(429);
        expect(factors).toHaveLength(1);
    });
    it.each([
        ['沒有', undefined],
        ['讀取失敗', { get: async () => { throw new Error('kv'); }, put: async () => {} }],
        ['寫入失敗', { get: async () => null, put: async () => { throw new Error('kv'); } }],
    ])('T7 限流儲存%s：503，正確的碼也不行', async (_n, store) => {
        const [good] = await makeCodes();
        expect((await post(AAL1, { action: 'recover', code: good }, { RATE_LIMIT_KV: store })).status).toBe(503);
        expect(factors).toHaveLength(1);
    });
    it('舊驗證器留下的碼不能解除新的驗證器', async () => {
        const [old] = await makeCodes();
        factors = [factor({ id: 'f2', created_at: '2099-01-01T00:00:00Z' })];
        expect((await post(AAL1, { action: 'recover', code: old })).status).toBe(400);
        expect(factors).toHaveLength(1);
    });
    it('沒啟用或已通過驗證：409，不計次', async () => {
        expect((await post(AAL2, { action: 'recover', code: 'AAAAA-AAAAA' })).status).toBe(409);
        factors = [];
        expect((await post(AAL1, { action: 'recover', code: 'AAAAA-AAAAA' })).status).toBe(409);
        expect(kv.size).toBe(0);
    });
    it('驗證器刪除失敗：502，碼沒被用掉，之後可以再試', async () => {
        const [good] = await makeCodes();
        failDelete = true;
        expect((await post(AAL1, { action: 'recover', code: good })).status).toBe(502);
        failDelete = false;
        expect((await post(AAL1, { action: 'recover', code: good })).status).toBe(200);
    });
});

describe('輸入檢查', () => {
    it.each([null, 'x', {}, { action: 'x' }, { action: 'recover' }, { action: 'recover', code: 5 }, { action: 'recover', code: 'A'.repeat(50) }])('不合規格的內容 %j：400', async (body) => {
        expect((await post(AAL1, body)).status).toBe(400);
        expect(factors).toHaveLength(1);
    });
    it('沒登入：401', async () => {
        expect((await post(null, { action: 'disable' })).status).toBe(401);
    });
});
