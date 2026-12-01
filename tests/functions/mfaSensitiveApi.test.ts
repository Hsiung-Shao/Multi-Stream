// 敏感 API 的 2FA 把關：有 verified factor 但 token aal 不是 aal2 → 403 mfa_required
// 涵蓋 GET /api/twitch/chat-token 與 POST /api/account/delete；只 mock 外部 I/O（fetch、KV）
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestGet, onRequestPost, onRequestDelete } from '../../functions/api/twitch/chat-token.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestPost as deleteAccount } from '../../functions/api/account/delete.js';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { encryptToken } from '../../functions/lib/token-crypto.js';

const UID = '33333333-3333-4333-8333-333333333333';
const TW_ID = '987654';
const KEY = Buffer.from(new Uint8Array(32).fill(5)).toString('base64');

/** 組一顆只有 aal 有意義的 JWT */
const jwt = (aal: string) => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, aal })}.sig`;
};
const AAL1 = jwt('aal1');
const AAL2 = jwt('aal2');

const VERIFIED = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];
const UNVERIFIED = [{ id: 'f2', factor_type: 'totp', status: 'unverified' }];

const ENV = () => {
    const m = new Map<string, string>();
    return {
        SUPABASE_URL: 'http://sb',
        SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
        TWITCH_CLIENT_ID: 'cid',
        TWITCH_CLIENT_SECRET: 'csecret',
        TWITCH_TOKEN_ENC_KEY: KEY,
        RATE_LIMIT_KV: { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } },
    };
};

type Call = { url: string; method: string };
let calls: Call[] = [];
let userFactors: unknown;
let storedRow: Record<string, unknown> | null;

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });

beforeEach(async () => {
    calls = [];
    userFactors = undefined;
    storedRow = { user_id: UID, twitch_user_id: TW_ID, login: 'me', refresh_token_enc: await encryptToken('rt-stored', KEY) };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        const method = (init?.method || 'GET').toUpperCase();
        calls.push({ url, method });
        if (url.includes('/auth/v1/admin/users/')) {
            if (method === 'DELETE') return json({});
            return json({ id: UID, identities: [{ provider: 'twitch', id: TW_ID, identity_data: { sub: TW_ID } }] });
        }
        if (url.includes('/auth/v1/user')) return json({ id: UID, ...(userFactors !== undefined ? { factors: userFactors } : {}) });
        if (url.includes('id.twitch.tv/oauth2/token')) return json({ access_token: 'at-new', refresh_token: 'rt-new', expires_in: 14000 });
        if (url.includes('id.twitch.tv/oauth2/validate')) return json({ user_id: TW_ID, login: 'me', scopes: ['chat:read', 'chat:edit'] });
        if (url.includes('/rest/v1/twitch_chat_tokens')) {
            if (method === 'GET') return json(storedRow ? [storedRow] : []);
            return new Response('[]', { status: 200 });
        }
        if (url.includes('/rest/v1/announcement_responses')) return new Response('[]', { status: 200 });
        return new Response('not mocked', { status: 500 });
    }));
});
afterEach(() => vi.unstubAllGlobals());

const req = (path: string, method: string, token: string, body?: unknown) =>
    new Request(`https://multistreaming.org${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
const CT = '/api/twitch/chat-token';
const get = (token: string) => onRequestGet({ request: req(CT, 'GET', token), env: ENV() });
const post = (token: string) => onRequestPost({ request: req(CT, 'POST', token, { refresh_token: 'rt-old' }), env: ENV() });
const del = (token: string) => onRequestDelete({ request: req(CT, 'DELETE', token), env: ENV() });
const delAccount = (token: string) => deleteAccount({ request: req('/api/account/delete', 'POST', token, {}), env: ENV() });

const twitchCalls = () => calls.filter(c => c.url.includes('id.twitch.tv'));
const tableCalls = () => calls.filter(c => c.url.includes('/rest/v1/twitch_chat_tokens'));
const adminDeletes = () => calls.filter(c => c.method === 'DELETE' && c.url.includes('/auth/v1/admin/users/'));

/** 不是 mfa_required 的 403（沒有 body 也算） */
const notMfaRequired = async (res: Response) => {
    const body = await res.clone().json().catch(() => ({}));
    expect(body?.error).not.toBe('mfa_required');
};

describe('取 Twitch 發言權杖的 2FA 把關', () => {
    it('A1 有 verified factor 但 token 是 aal1：403 mfa_required，沒打 Twitch、沒讀權杖表', async () => {
        userFactors = VERIFIED;
        const res = await get(AAL1);
        expect(res.status).toBe(403);
        expect((await res.json()).error).toBe('mfa_required');
        expect(twitchCalls()).toHaveLength(0);
        expect(tableCalls()).toHaveLength(0);
    });

    it('A2 同帳號 token 是 aal2：照常 200 回傳新 access_token', async () => {
        userFactors = VERIFIED;
        const res = await get(AAL2);
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ access_token: 'at-new', login: 'me' });
    });

    it('A3 沒開 2FA（factors 為空或缺欄位）且 aal1：照舊 200', async () => {
        for (const f of [[], undefined]) {
            userFactors = f;
            const res = await get(AAL1);
            await notMfaRequired(res);
            expect(res.status).toBe(200);
        }
    });

    it('A4 只有 unverified factor 且 aal1：不算開 2FA，照舊 200', async () => {
        userFactors = UNVERIFIED;
        const res = await get(AAL1);
        await notMfaRequired(res);
        expect(res.status).toBe(200);
    });

    it('A5 登入當下 POST 存權杖：有 verified factor 且 aal1 也不被擋', async () => {
        userFactors = VERIFIED;
        const res = await post(AAL1);
        await notMfaRequired(res);
        expect(res.status).toBe(200);
    });

    it('A6 解除 Twitch 綁定時 DELETE 刪權杖：有 verified factor 且 aal1 也不被擋', async () => {
        userFactors = VERIFIED;
        const res = await del(AAL1);
        await notMfaRequired(res);
        expect(res.status).toBe(200);
        expect(tableCalls().filter(c => c.method === 'DELETE')).toHaveLength(1);
    });
});

describe('刪除帳號的 2FA 把關', () => {
    it('B1 有 verified factor 但 token 是 aal1：403 mfa_required，沒呼叫 admin 刪除', async () => {
        userFactors = VERIFIED;
        const res = await delAccount(AAL1);
        expect(res.status).toBe(403);
        expect((await res.json()).error).toBe('mfa_required');
        expect(adminDeletes()).toHaveLength(0);
    });

    it('B2 同帳號 token 是 aal2：呼叫 admin 刪除並回 200 { ok: true }', async () => {
        userFactors = VERIFIED;
        const res = await delAccount(AAL2);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true });
        expect(adminDeletes()).toHaveLength(1);
    });
});
