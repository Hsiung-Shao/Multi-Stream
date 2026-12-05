// 管理 API 測試用：gateAdmin 會向 Supabase 驗權杖、查 user_profiles。這裡只代答這兩支，其他請求交給測試自己的 fetch。
import { vi } from 'vitest';

export const ADMIN_UID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

/** 未簽章的假 JWT；後端只從通過 Auth 驗證的權杖解 aal */
export const makeJwt = (aal: 'aal1' | 'aal2') => `h.${btoa(JSON.stringify({ aal }))}.s`;

export const ADMIN_JWT = makeJwt('aal2');
export const adminHeaders: Record<string, string> = { Authorization: `Bearer ${ADMIN_JWT}` };

export function stubAdminFetch(inner: (...args: any[]) => unknown): void {
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.endsWith('/auth/v1/user')) {
            const ok = new Headers(init?.headers).get('Authorization') === `Bearer ${ADMIN_JWT}`;
            return new Response(ok ? JSON.stringify({ id: ADMIN_UID }) : '{}', { status: ok ? 200 : 401 });
        }
        if (url.includes(`/rest/v1/user_profiles?supabase_auth_id=eq.${ADMIN_UID}&`)) {
            return new Response(JSON.stringify([{ trust_level: 'admin' }]));
        }
        return inner(input, init);
    });
}
