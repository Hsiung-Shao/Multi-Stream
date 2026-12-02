// POST /api/account/identity-ticket：綁定／解除前先領許可，需過 2FA（只依規格撰寫）
// 只 mock 外部 I/O（fetch、KV）
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestPost } from '../../functions/api/account/identity-ticket.js';

const UID = '44444444-4444-4444-8444-444444444444';

/** 組一顆只有 aal 有意義的 JWT */
const jwt = (aal: string) => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, aal })}.sig`;
};
const AAL1 = jwt('aal1');
const AAL2 = jwt('aal2');
const VERIFIED = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];

const makeEnv = () => {
    const m = new Map<string, string>();
    return {
        SUPABASE_URL: 'http://sb',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
        RATE_LIMIT_KV: { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } },
    };
};

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let userFactors: unknown;
let userStatus: number;
let rpcStatus: number;

beforeEach(() => {
    calls = [];
    userFactors = undefined;
    userStatus = 200;
    rpcStatus = 200;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        calls.push({ url, method: (init?.method || 'GET').toUpperCase(), body: typeof init?.body === 'string' ? init.body : undefined });
        if (url.includes('/auth/v1/user')) {
            if (userStatus !== 200) return new Response('{}', { status: userStatus });
            return new Response(JSON.stringify({ id: UID, ...(userFactors !== undefined ? { factors: userFactors } : {}) }), { status: 200 });
        }
        if (url.includes('/rest/v1/rpc/issue_identity_ticket')) {
            return rpcStatus === 200 ? new Response('null', { status: 200 }) : new Response('{"message":"boom"}', { status: rpcStatus });
        }
        return new Response('not mocked', { status: 500 });
    }));
});
afterEach(() => vi.unstubAllGlobals());

const call = (token: string | null, body: unknown, env = makeEnv()) =>
    onRequestPost({
        request: new Request('https://multistreaming.org/api/account/identity-ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: typeof body === 'string' ? body : JSON.stringify(body),
        }),
        env,
    });
const rpcCalls = () => calls.filter(c => c.url.includes('/rest/v1/rpc/issue_identity_ticket'));
const OK_BODY = { action: 'link', provider: 'google' };

describe('identity-ticket 端點', () => {
    it('T1 有 verified factor 但 aal1：403 mfa_required，沒呼叫 RPC', async () => {
        userFactors = VERIFIED;
        const res = await call(AAL1, OK_BODY);
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ ok: false, error: 'mfa_required' });
        expect(rpcCalls()).toHaveLength(0);
    });

    it('T2 aal2：200，RPC 收到正確的 p_user／p_action／p_provider', async () => {
        userFactors = VERIFIED;
        const res = await call(AAL2, { action: 'unlink', provider: 'twitch' });
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ ok: true });
        expect(rpcCalls()).toHaveLength(1);
        expect(JSON.parse(rpcCalls()[0].body!)).toEqual({ p_user: UID, p_action: 'unlink', p_provider: 'twitch' });
    });

    it('T2b 沒開 2FA（factors 空或缺）且 aal1：200', async () => {
        for (const f of [[], undefined]) {
            userFactors = f;
            const res = await call(AAL1, OK_BODY);
            expect(res.status).toBe(200);
        }
        expect(rpcCalls()).toHaveLength(2);
    });

    it('T3 未知平台或動作、或 body 非 JSON：400 bad_request，不呼叫 RPC', async () => {
        for (const b of [{ action: 'link', provider: 'github' }, { action: 'delete_account', provider: 'google' }, '{not json']) {
            const res = await call(AAL2, b);
            expect(res.status).toBe(400);
            expect(await res.json()).toMatchObject({ ok: false, error: 'bad_request' });
        }
        expect(rpcCalls()).toHaveLength(0);
    });

    it('T4 沒帶 Authorization：401，不呼叫 RPC', async () => {
        const res = await call(null, OK_BODY);
        expect(res.status).toBe(401);
        expect(rpcCalls()).toHaveLength(0);
    });

    it('T4b token 無效（auth 回 401）：401，不呼叫 RPC', async () => {
        userStatus = 401;
        const res = await call(AAL2, OK_BODY);
        expect(res.status).toBe(401);
        expect(rpcCalls()).toHaveLength(0);
    });

    it('T5 RPC 失敗（500）：502 upstream', async () => {
        rpcStatus = 500;
        const res = await call(AAL2, OK_BODY);
        expect(res.status).toBe(502);
        expect(await res.json()).toMatchObject({ ok: false, error: 'upstream' });
    });

    it('T6 同一人每小時超過 20 次：第 21 次 429 rate_limited', async () => {
        const env = makeEnv();
        for (let i = 0; i < 20; i++) expect((await call(AAL2, OK_BODY, env)).status).toBe(200);
        const res = await call(AAL2, OK_BODY, env);
        expect(res.status).toBe(429);
        expect(await res.json()).toMatchObject({ error: 'rate_limited' });
        expect(rpcCalls()).toHaveLength(20);
    });
});
