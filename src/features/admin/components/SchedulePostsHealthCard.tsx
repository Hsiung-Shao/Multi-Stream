/**
 * 後台總覽的「每日週表排程」健康卡（GET /api/admin/schedule-health）。
 * 讀不到、讀取失敗或還沒有任何一輪跑完一律顯示「未知」：不能讓壞掉看起來像正常。
 */

import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '../../../components/ui/skeleton';
import { apiFetch } from '../hooks/useAdminAnnouncements';

interface ScheduleHealth {
    status: 'ok' | 'alert' | 'unknown';
    last_finished_at: string | null;
    problems: { code: string; detail: string }[];
}

const VIEW = {
    ok: { label: '正常', dot: 'bg-emerald-500', text: 'text-emerald-500' },
    alert: { label: '異常', dot: 'bg-red-500', text: 'text-red-500' },
    unknown: { label: '未知', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
};

const fmt = (iso: string) => new Date(iso).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export function SchedulePostsHealthCard() {
    const { data, isPending, isError } = useQuery({
        queryKey: ['admin', 'schedule-health'],
        queryFn: async () => (await apiFetch<{ health: ScheduleHealth }>('/api/admin/schedule-health')).health,
        refetchInterval: 5 * 60_000,
        retry: 1,
    });

    // 重抓失敗時 React Query 還留著上一次的資料：isError 優先，避免舊的「正常」掛在上面
    const health = isError ? undefined : data;
    const view = VIEW[health?.status ?? 'unknown'] ?? VIEW.unknown;

    return (
        <section className="rounded-xl border border-border bg-card p-4" aria-label="每日週表排程">
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-[13px] font-medium">每日週表排程</h3>
                {isPending ? (
                    <Skeleton className="h-5 w-16 rounded" />
                ) : (
                    <span className={`flex items-center gap-1.5 text-[12px] font-medium ${view.text}`} role="status">
                        <span className={`size-2 rounded-full ${view.dot}`} data-health={health?.status ?? 'unknown'} aria-hidden="true" />
                        {view.label}
                    </span>
                )}
            </div>
            {!isPending && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                    {health?.last_finished_at
                        ? `最後完成：${fmt(health.last_finished_at)}`
                        : health ? '還沒有任何一輪跑完' : '讀不到排程狀態'}
                </p>
            )}
            {health?.status === 'alert' && (
                <ul className="mt-2 space-y-1">
                    {health.problems.map((p) => (
                        <li key={p.code} className="text-[12px] text-foreground">{p.detail || p.code}</li>
                    ))}
                </ul>
            )}
        </section>
    );
}
