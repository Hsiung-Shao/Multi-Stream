// Admin announcements 資料 hooks（對齊 useFeedbacks 模式）
// 走 Cloudflare Pages Function（functions/api/admin/announcements.js）
// 認證帶目前登入者的 Supabase access token；管理者身分與兩步驟驗證由後端 gateAdmin 檢查，
// 前端不重複檢查，只負責把錯誤往上拋,由 UI 層顯示。

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
    Announcement,
    AnnouncementSegment,
    AnnouncementType,
    PollOption,
    PollPayload,
    SurveyQuestion,
    SurveyQuestionType,
    SurveyPayload,
} from '../../announcements/types';
import { getSupabase } from '../../../lib/supabase';

// ---------- 共用型別 ----------
// payload schema(poll options / survey questions)與使用者端是同一份 wire format,
// 直接沿用 src/features/announcements/types.ts 避免兩份 source of truth 漂移;
// admin 專屬欄位(status / created_by / timestamps)在 AnnouncementRecord 上補。

export type {
    AnnouncementType,
    PollOption,
    PollPayload,
    SurveyQuestion,
    SurveyQuestionType,
    SurveyPayload,
};

export type AnnouncementStatus = 'draft' | 'published' | 'archived';
// admin 模組沿用的舊名,等同共用型別的 AnnouncementSegment
export type TargetSegment = AnnouncementSegment;

export type AnnouncementPayload = Announcement['payload'];

export interface AnnouncementRecord extends Announcement {
    status: AnnouncementStatus;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

export interface AnnouncementResponseRecord {
    id: string;
    user_id: string | null;
    device_id: string | null;
    choices: unknown;
    text_response: string | null;
    created_at: string;
}

export interface AnnouncementResponsesPayload {
    total: number;
    limit: number;
    truncated: boolean;
    responses: AnnouncementResponseRecord[];
}

// ---------- 共用 fetch helper ----------

export class ApiError extends Error {
    constructor(public status: number, public payload: any) {
        super(payload?.error || `HTTP ${status}`);
        this.name = 'ApiError';
    }
}

const FETCH_TIMEOUT_MS = 15_000;

// ---------- 登入權杖 ----------

const SESSION_TIMEOUT_MS = 5_000;

/** 目前登入者的 access token；沒登入回空字串（後端回 401）。getSession 可能卡在 auth lock，所以限時 */
async function getAccessToken(): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
        const client = await getSupabase();
        const session = (await client?.auth.getSession())?.data.session;
        return session?.access_token ?? '';
    };
    try {
        return await Promise.race([
            read(),
            new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => reject(new ApiError(0, { error: 'session_timeout' })), SESSION_TIMEOUT_MS);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

/** 401／403：沒登入、沒過兩步驟驗證或不是管理者 */
export function isAccessDenied(err: unknown): boolean {
    return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

/** 被拒絕時重試也不會好 */
export const noRetryWhenDenied = (count: number, err: unknown) => !isAccessDenied(err) && count < 3;

/** 身分相關的錯誤訊息：gateAdmin 回的錯誤碼＋讀登入狀態逾時 */
export const GATE_ERRORS: Record<string, string> = {
    session_timeout: '讀取登入狀態逾時，請重新整理頁面',
    unauthorized: '登入已失效，請登出後重新登入',
    mfa_required: '需要兩步驟驗證，請登出後重新登入',
    forbidden: '權限不足：這個帳號不是管理者',
    upstream: '暫時無法確認管理者身分，請稍後再試',
    admin_not_configured: '後端缺少 Supabase 環境變數',
};

/** 後台 API 共用（Bearer 登入權杖、15 秒逾時）；投稿審核與資料回報分頁也用這支 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getAccessToken();
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
        res = await fetch(path, {
            ...init,
            signal: controller.signal,
            headers: {
                ...(init.body ? { 'Content-Type': 'application/json' } : {}),
                ...(init.headers || {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
        });
    } catch (e) {
        if ((e as Error)?.name === 'AbortError') {
            throw new ApiError(0, { error: 'request_timeout' });
        }
        throw e;
    } finally {
        clearTimeout(abortTimer);
    }
    let payload: any = null;
    try { payload = await res.json(); } catch { /* non-JSON */ }
    if (!res.ok || payload?.ok === false) {
        throw new ApiError(res.status, payload);
    }
    return payload as T;
}

export function formatAdminAnnouncementError(err: unknown): string {
    if (err instanceof ApiError) {
        const code = err.payload?.error;
        // 友善訊息對照（盡量對齊 backend 回的 error code）
        const map: Record<string, string> = {
            request_timeout: '請求逾時(15 秒),請稍後再試或重新整理頁面',
            ...GATE_ERRORS,
            not_found: '找不到資料',
            invalid_id: '無效 ID',
            invalid_type: '無效的公告類型',
            invalid_target_segment: '無效的目標族群',
            invalid_status: '無效的狀態',
            invalid_priority: '無效的優先度',
            invalid_starts_at: '開始時間格式錯誤',
            invalid_ends_at: '結束時間格式錯誤',
            invalid_payload: 'payload 格式錯誤',
            invalid_body_field: 'body 欄位格式錯誤',
            title_required: '請填寫標題',
            id_required: '缺少 ID',
            no_fields_to_update: '沒有可更新的欄位',
            invalid_json: 'JSON 格式錯誤',
            invalid_content_type: 'Content-Type 必須為 application/json',
            body_too_large: '請求內容過大',
            create_failed: '建立失敗',
            update_failed: '更新失敗',
            delete_failed: '刪除失敗',
            fetch_failed: '讀取失敗',
            server_misconfigured: '伺服器設定錯誤',
        };
        if (typeof code === 'string' && map[code]) return map[code];
        if (err.status === 401) return GATE_ERRORS.unauthorized;
        if (err.status === 403) return '權限不足';
        if (err.status === 404) return '找不到資料';
        return code || `操作失敗 (HTTP ${err.status})`;
    }
    if (err instanceof Error) return err.message;
    return '未知錯誤';
}

// ---------- Query keys ----------

export const LIST_KEY = 'admin-announcements';
const RESPONSES_KEY = 'admin-announcement-responses';

// ---------- Hooks ----------

export function useAdminAnnouncements() {
    return useQuery({
        queryKey: [LIST_KEY],
        queryFn: async (): Promise<AnnouncementRecord[]> => {
            const data = await apiFetch<{ ok: true; announcements: AnnouncementRecord[] }>(
                '/api/admin/announcements',
            );
            return data.announcements ?? [];
        },
        // admin 後台不需要 background polling
        staleTime: 30_000,
        retry: noRetryWhenDenied,
    });
}

export interface AnnouncementWriteInput {
    type: AnnouncementType;
    title: string;
    body?: string | null;
    payload?: AnnouncementPayload;
    target_segment: TargetSegment;
    priority?: number;
    starts_at?: string | null;
    ends_at?: string | null;
    status: AnnouncementStatus;
}

export function useCreateAnnouncement() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (input: AnnouncementWriteInput): Promise<AnnouncementRecord> => {
            const data = await apiFetch<{ ok: true; announcement: AnnouncementRecord }>(
                '/api/admin/announcements',
                { method: 'POST', body: JSON.stringify(input) },
            );
            return data.announcement;
        },
        onSuccess: () => qc.invalidateQueries({ queryKey: [LIST_KEY] }),
    });
}

export function useUpdateAnnouncement() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (
            { id, updates }: { id: string; updates: Partial<AnnouncementWriteInput> },
        ): Promise<AnnouncementRecord> => {
            const data = await apiFetch<{ ok: true; announcement: AnnouncementRecord }>(
                `/api/admin/announcements?id=${encodeURIComponent(id)}`,
                { method: 'PUT', body: JSON.stringify(updates) },
            );
            return data.announcement;
        },
        onSuccess: (_data, variables) => {
            qc.invalidateQueries({ queryKey: [LIST_KEY] });
            qc.invalidateQueries({ queryKey: [RESPONSES_KEY, variables.id] });
        },
    });
}

export function useDeleteAnnouncement() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: async (id: string): Promise<void> => {
            await apiFetch<{ ok: true }>(
                `/api/admin/announcements?id=${encodeURIComponent(id)}`,
                { method: 'DELETE' },
            );
        },
        onSuccess: (_d, id) => {
            qc.invalidateQueries({ queryKey: [LIST_KEY] });
            qc.removeQueries({ queryKey: [RESPONSES_KEY, id] });
        },
    });
}

export function useAnnouncementResponses(id: string | null, enabled: boolean) {
    return useQuery({
        queryKey: [RESPONSES_KEY, id],
        enabled: enabled && !!id,
        queryFn: async (): Promise<AnnouncementResponsesPayload> => {
            return await apiFetch<AnnouncementResponsesPayload & { ok: true }>(
                `/api/admin/announcements/${encodeURIComponent(id!)}/responses`,
            );
        },
        staleTime: 10_000,
    });
}
