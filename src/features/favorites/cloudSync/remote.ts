/** 雲端收藏的讀寫（Supabase；RLS 限制只能碰自己的列） */
import { getSupabase } from '../../../lib/supabase';
import type { SyncData } from './merge';
import { favToRow, rowToFav, catToRow, rowToCat, tagToRow, rowToTag, type FavoriteRow, type CategoryRow, type TagRow } from './wire';

const TIMEOUT_MS = 15_000;
const CHUNK = 500;

const FAV_COLS = 'client_id,url,name,platform,channel_id,video_id,category_client_id,tag_client_ids,added_at';
const CAT_COLS = 'client_id,name,created_at';
const TAG_COLS = 'client_id,name,color,sort_order';

const timeout = () => AbortSignal.timeout(TIMEOUT_MS);
const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

export async function fetchAll(userId: string): Promise<SyncData | null> {
    const sb = await getSupabase();
    if (!sb) return null;
    try {
        const [f, c, t] = await Promise.all([
            sb.from('user_favorites').select(FAV_COLS).eq('user_id', userId).abortSignal(timeout()),
            sb.from('user_favorite_categories').select(CAT_COLS).eq('user_id', userId).abortSignal(timeout()),
            sb.from('user_favorite_tags').select(TAG_COLS).eq('user_id', userId).abortSignal(timeout()),
        ]);
        if (f.error || c.error || t.error) return null;
        return {
            favorites: (f.data as unknown as FavoriteRow[]).map(rowToFav),
            categories: (c.data as unknown as CategoryRow[]).map(rowToCat),
            tags: (t.data as unknown as TagRow[]).map(rowToTag),
        };
    } catch {
        return null;
    }
}

/** auth-js 的 MFA 呼叫不能帶 abortSignal：逾時就當失敗，畫面不會卡在處理中 */
export const withTimeout = <T,>(p: Promise<T>): Promise<T | null> =>
    Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), TIMEOUT_MS))]);

/**
 * 帳號綁了 2FA 但這次登入只到 aal1：收藏表的 RLS 會擋（讀到 0 筆、寫入 403），要先驗證。
 * 帶 access token 才會向伺服器查即時的 factors（不帶只看本機快取，別台剛綁的 2FA 會漏掉 → 讀到假的空雲端）。
 * 回 null＝查不出來，呼叫端不可讀雲端。
 */
export async function needsMfa(): Promise<boolean | null> {
    const sb = await getSupabase();
    if (!sb) return null;
    try {
        const token = (await withTimeout(sb.auth.getSession()))?.data.session?.access_token;
        if (!token) return null;
        const res = await withTimeout(sb.auth.mfa.getAuthenticatorAssuranceLevel(token));
        if (!res || res.error || !res.data) return null;
        return res.data.nextLevel === 'aal2' && res.data.currentLevel !== 'aal2';
    } catch {
        return null;
    }
}

/** 用驗證器的 6 位數字把 session 升到 aal2（流程同後台登入） */
export async function verifyMfa(code: string): Promise<boolean> {
    const sb = await getSupabase();
    if (!sb) return false;
    try {
        const factors = await withTimeout(sb.auth.mfa.listFactors());
        const totp = factors?.data?.totp?.[0];
        if (!factors || factors.error || !totp) return false;
        const res = await withTimeout(sb.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.trim() }));
        return !!res && !res.error;
    } catch {
        return false;
    }
}

/** 先刪除，再寫分類與標籤（收藏會參照它們），最後寫收藏 */
export async function applyChanges(
    userId: string,
    upsert: SyncData,
    remove: { favorites: string[]; categories: string[]; tags: string[] },
): Promise<boolean> {
    const sb = await getSupabase();
    if (!sb) return false;
    const up = async (table: string, rows: object[]) => {
        for (const part of chunks(rows)) {
            const { error } = await sb.from(table).upsert(part, { onConflict: 'user_id,client_id' }).abortSignal(timeout());
            if (error) return false;
        }
        return true;
    };
    const del = async (table: string, ids: string[]) => {
        for (const part of chunks(ids)) {
            const { error } = await sb.from(table).delete().eq('user_id', userId).in('client_id', part).abortSignal(timeout());
            if (error) return false;
        }
        return true;
    };
    try {
        // 先刪再寫：刪掉分類又建同名的，寫入時才不會撞 UNIQUE(user_id, name)
        return await del('user_favorites', remove.favorites)
            && await del('user_favorite_categories', remove.categories)
            && await del('user_favorite_tags', remove.tags)
            && await up('user_favorite_categories', upsert.categories.map(c => catToRow(c, userId)))
            && await up('user_favorite_tags', upsert.tags.map(t => tagToRow(t, userId)))
            && await up('user_favorites', upsert.favorites.map(f => favToRow(f, userId)));
    } catch {
        return false;
    }
}
