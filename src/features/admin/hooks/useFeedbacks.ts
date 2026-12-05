import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '../../../lib/supabase';
import { FEEDBACK_AREAS, isFeedbackArea } from '../../feedback/feedbackFields';
import type { FeedbackRecord, FeedbackFilter, FeedbackStats, FeedbackStatus } from '../types';

const QUERY_KEY = 'admin-feedbacks';
const STATS_KEY = 'admin-feedback-stats';

/** 統計只抓算得到的欄位：整列抓下來會連內文一起傳，白花 Supabase 出口流量 */
const STATS_COLUMNS = 'feedback_type,status,rating,nps_score,created_at,source,area,liked_areas,stuck_areas';

/** 篩選用的「未解決」 */
const OPEN_STATUSES: FeedbackStatus[] = ['unread', 'read', 'processing'];

export function useFeedbacks(filter: FeedbackFilter) {
    return useQuery({
        queryKey: [QUERY_KEY, filter],
        queryFn: async (): Promise<{ data: FeedbackRecord[]; count: number }> => {
            const supabase = await getSupabase();
            if (!supabase) throw new Error('Supabase 未初始化');

            let query = supabase
                .from('feedbacks')
                .select('*', { count: 'exact' })
                .order('created_at', { ascending: false });

            if (filter.feedbackType) {
                query = query.eq('feedback_type', filter.feedbackType);
            }
            if (filter.status === 'fixed') {
                // 舊後台的 processed 等同已修正（migration 20261008062610 為相容保留這個值）
                query = query.in('status', ['fixed', 'processed']);
            } else if (filter.status === 'open') {
                query = query.in('status', OPEN_STATUSES);
            } else if (filter.status) {
                query = query.eq('status', filter.status);
            }
            // 值會拼進 PostgREST 的 or 字串，只收固定的選項
            if (isFeedbackArea(filter.area)) {
                const a = filter.area;
                query = query.or(`area.eq.${a},liked_areas.cs.{${a}},stuck_areas.cs.{${a}}`);
            }
            if (filter.frequency) {
                query = query.eq('frequency', filter.frequency);
            }
            if (filter.publicNotice !== undefined) {
                query = query.eq('public_notice', filter.publicNotice);
            }
            if (filter.dateFrom) {
                query = query.gte('created_at', filter.dateFrom);
            }
            if (filter.dateTo) {
                query = query.lte('created_at', filter.dateTo + 'T23:59:59.999Z');
            }
            if (filter.search?.trim()) {
                query = query.ilike('content', `%${filter.search.trim()}%`);
            }
            if (filter.hasScore) {
                // 有評分或有 NPS 其一即符合
                query = query.or('rating.not.is.null,nps_score.not.is.null');
            }

            const from = (filter.page - 1) * filter.pageSize;
            const to = from + filter.pageSize - 1;
            query = query.range(from, to);

            const { data, error, count } = await query;
            if (error) throw new Error(error.message);
            return { data: (data as FeedbackRecord[]) || [], count: count ?? 0 };
        },
    });
}

export function useFeedbackStats() {
    return useQuery({
        queryKey: [STATS_KEY],
        queryFn: async (): Promise<FeedbackStats> => {
            const supabase = await getSupabase();
            if (!supabase) throw new Error('Supabase 未初始化');

            // 註:PostgREST 預設單次回傳上限 1000 筆;明確以最新優先排序,
            // 超過上限時統計偏向近期資料(趨勢/近7日仍正確),而非默默拿最舊的 1000 筆。
            // 資料量真的變大時應改為 DB 端聚合(RPC)。
            const [{ data, error }, withText] = await Promise.all([
                supabase
                    .from('feedbacks')
                    .select(STATS_COLUMNS)
                    .order('created_at', { ascending: false }),
                // 「有寫文字」只要筆數，不抓內文
                supabase
                    .from('feedbacks')
                    .select('id', { count: 'exact', head: true })
                    .eq('feedback_type', 'experience')
                    .neq('content', ''),
            ]);

            if (error) throw new Error(error.message);
            if (withText.error) throw new Error(withText.error.message);

            const records = (data || []) as unknown as FeedbackRecord[];
            const total = records.length;
            const unread = records.filter(r => r.status === 'unread').length;

            const byType: Record<string, number> = {};
            const byStatus: Record<string, number> = {};
            records.forEach(r => {
                byType[r.feedback_type] = (byType[r.feedback_type] || 0) + 1;
                byStatus[r.status] = (byStatus[r.status] || 0) + 1;
            });

            const ratings = records.filter(r => r.rating != null).map(r => r.rating as number);
            const avgRating = ratings.length > 0
                ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
                : null;

            const npsScores = records.filter(r => r.nps_score != null).map(r => r.nps_score as number);
            const avgNps = npsScores.length > 0
                ? Math.round((npsScores.reduce((a, b) => a + b, 0) / npsScores.length) * 10) / 10
                : null;

            // NPS 標準分數:(推薦者 9-10 − 批評者 0-6) / 樣本數 × 100
            const promoters = npsScores.filter(s => s >= 9).length;
            const detractors = npsScores.filter(s => s <= 6).length;
            const npsScore = npsScores.length > 0
                ? Math.round(((promoters - detractors) / npsScores.length) * 100)
                : null;

            // 評分 1-5 / NPS 0-10 分布
            const ratingDist = Array.from({ length: 5 }, () => 0);
            ratings.forEach(r => {
                if (r >= 1 && r <= 5) ratingDist[Math.round(r) - 1] += 1;
            });
            const npsDist = Array.from({ length: 11 }, () => 0);
            npsScores.forEach(s => {
                if (s >= 0 && s <= 10) npsDist[Math.round(s)] += 1;
            });

            // 近 30 日每日回饋數(本地日期,含 0 的日期)與近 7 日新增
            const toLocalDate = (d: Date) => {
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                return `${y}-${m}-${day}`;
            };
            const countByDate = new Map<string, number>();
            records.forEach(r => {
                const key = toLocalDate(new Date(r.created_at));
                countByDate.set(key, (countByDate.get(key) || 0) + 1);
            });
            const byDay: { date: string; count: number }[] = [];
            const today = new Date();
            for (let i = 29; i >= 0; i--) {
                const d = new Date(today);
                d.setDate(today.getDate() - i);
                const key = toLocalDate(d);
                byDay.push({ date: key, count: countByDate.get(key) || 0 });
            }
            const last7Days = byDay.slice(-7).reduce((sum, d) => sum + d.count, 0);

            const experiences = records.filter(r => r.feedback_type === 'experience');
            const openBugList = records.filter(r => r.feedback_type === 'bug' && OPEN_STATUSES.includes(r.status));
            const sources = new Map<string, number>();
            records.forEach(r => {
                if (r.source) sources.set(r.source, (sources.get(r.source) || 0) + 1);
            });

            return {
                total, unread, byType, byStatus, avgRating, avgNps,
                npsScore, last7Days, byDay, ratingDist, npsDist,
                experienceCount: experiences.length,
                experienceWithText: withText.count ?? 0,
                sourceDist: [...sources].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
                areaSentiment: FEEDBACK_AREAS.map(area => ({
                    area,
                    liked: experiences.filter(r => r.liked_areas?.includes(area)).length,
                    stuck: experiences.filter(r => r.stuck_areas?.includes(area)).length,
                })),
                openBugs: openBugList.length,
                openBugsByArea: FEEDBACK_AREAS
                    .map(area => ({ area, count: openBugList.filter(r => r.area === area).length }))
                    .filter(x => x.count > 0)
                    .sort((a, b) => b.count - a.count),
            };
        },
    });
}

export function useUpdateFeedback() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, updates }: { id: string; updates: Partial<Pick<FeedbackRecord, 'status' | 'admin_notes'>> }) => {
            const supabase = await getSupabase();
            if (!supabase) throw new Error('Supabase 未初始化');

            const { error } = await supabase
                .from('feedbacks')
                .update(updates)
                .eq('id', id);

            if (error) throw new Error(error.message);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
            queryClient.invalidateQueries({ queryKey: [STATS_KEY] });
        },
    });
}

export function useDeleteFeedback() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            const supabase = await getSupabase();
            if (!supabase) throw new Error('Supabase 未初始化');

            const { error } = await supabase
                .from('feedbacks')
                .delete()
                .eq('id', id);

            if (error) throw new Error(error.message);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
            queryClient.invalidateQueries({ queryKey: [STATS_KEY] });
        },
    });
}
