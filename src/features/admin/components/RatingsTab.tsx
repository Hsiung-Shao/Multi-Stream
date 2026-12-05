/**
 * 體驗分頁:滿意度、怎麼知道本站、各地方「好用 對 卡住」、舊表單的 NPS + 有評分的回饋列表。
 * 列表重用 FeedbackTable(hasScore 鎖定為 true,只顯示有 rating 或 nps_score 的回饋)。
 * 檔名與分頁 value 沿用 ratings。
 */

import { useState } from 'react';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import { Skeleton } from '../../../components/ui/skeleton';
import { useFeedbacks, useFeedbackStats } from '../hooks/useFeedbacks';
import { FeedbackTable } from './FeedbackTable';
import { FeedbackDetail } from './FeedbackDetail';
import { BarList } from './BarList';
import { SOURCE_LABEL, areaLabel, labelOf } from './feedbackConfig';
import type { FeedbackArea } from '../../feedback/feedbackFields';
import type { FeedbackRecord, FeedbackFilter } from '../types';
import { TOOLTIP_STYLE, AXIS_TICK } from './chartTheme';

/** NPS 依區段配色:批評者(0-6)紅、中立者(7-8)黃、推薦者(9-10)綠 */
function npsColor(score: number): string {
    if (score <= 6) return 'var(--chart-5)';
    if (score <= 8) return 'var(--chart-4)';
    return 'var(--chart-2)';
}

/** 舊資料的來源欄位是自由字串，清單只列最多的幾種 */
const SOURCE_ROWS = 10;

export function RatingsTab() {
    const [filter, setFilter] = useState<FeedbackFilter>({ page: 1, pageSize: 20, hasScore: true });
    const [selectedRecord, setSelectedRecord] = useState<FeedbackRecord | null>(null);
    const [detailOpen, setDetailOpen] = useState(false);

    const { data, isLoading } = useFeedbacks(filter);
    const { data: stats, isLoading: statsLoading } = useFeedbackStats();

    const sentiment = stats?.areaSentiment ?? [];
    const sentimentMax = Math.max(1, ...sentiment.flatMap((x) => [x.liked, x.stuck]));
    const ratingData = (stats?.ratingDist ?? []).map((count, i) => ({ label: `${i + 1} 星`, count }));
    const npsData = (stats?.npsDist ?? []).map((count, i) => ({ label: `${i}`, score: i, count }));

    const handleFilterChange = (updates: Partial<FeedbackFilter>) => {
        // hasScore 是本分頁的固定條件,不允許被清除
        setFilter(prev => ({ ...prev, ...updates, hasScore: true }));
    };

    const handleSelect = (record: FeedbackRecord) => {
        setSelectedRecord(record);
        setDetailOpen(true);
    };

    const handleDetailClose = () => {
        setDetailOpen(false);
        setSelectedRecord(null);
    };

    const toggleArea = (area: FeedbackArea) => setFilter((prev) => ({ ...prev, area: prev.area === area ? undefined : area, page: 1 }));

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
                <Stat label="平均滿意度" value={stats?.avgRating != null ? `${stats.avgRating}` : '—'} suffix="/5" loading={statsLoading} />
                <Stat label="體驗回饋數" value={`${stats?.experienceCount ?? 0}`} loading={statsLoading} />
                <Stat label="有寫文字" value={`${stats?.experienceWithText ?? 0}`} loading={statsLoading} />
            </div>

            {/* 滿意度分布 + 怎麼知道本站 */}
            <div className="grid md:grid-cols-2 gap-3">
                <section className="rounded-xl border border-border bg-card p-4">
                    <h3 className="text-[13px] font-medium mb-1">滿意度評分分布</h3>
                    <p className="text-[11px] text-muted-foreground mb-3">
                        平均 {stats?.avgRating != null ? `${stats.avgRating} / 5` : '—'}
                    </p>
                    {statsLoading ? (
                        <Skeleton className="h-[160px] w-full rounded" />
                    ) : (
                        <div className="h-[160px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={ratingData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                                    <XAxis
                                        dataKey="label"
                                        tick={AXIS_TICK}
                                        tickLine={false}
                                        axisLine={{ stroke: 'var(--border)' }}
                                    />
                                    <YAxis
                                        allowDecimals={false}
                                        tick={AXIS_TICK}
                                        tickLine={false}
                                        axisLine={false}
                                    />
                                    <Tooltip
                                        contentStyle={TOOLTIP_STYLE}
                                        cursor={{ fill: 'var(--accent)', opacity: 0.4 }}
                                        formatter={(value) => [`${value} 筆`, '回饋']}
                                    />
                                    <Bar dataKey="count" fill="var(--chart-1)" radius={[3, 3, 0, 0]} maxBarSize={40} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </section>

                <section className="rounded-xl border border-border bg-card p-4">
                    <h3 className="text-[13px] font-medium mb-3">怎麼知道本站的</h3>
                    {statsLoading ? (
                        <Skeleton className="h-[160px] w-full rounded" />
                    ) : stats?.sourceDist.length ? (
                        <BarList items={stats.sourceDist.slice(0, SOURCE_ROWS).map((x) => ({ key: x.source, label: labelOf(SOURCE_LABEL, x.source), count: x.count }))} />
                    ) : (
                        <p className="text-[12px] text-muted-foreground text-center py-10">尚無資料</p>
                    )}
                </section>
            </div>

            <section className="rounded-xl border border-border bg-card p-4">
                <h3 className="text-[13px] font-medium mb-2">各地方：好用 對 卡住</h3>
                <div aria-hidden="true" className={`${sentimentGrid} px-1 pb-1 text-[11px] text-muted-foreground`}>
                    <span>地方</span><span /><span className="text-right">好用</span><span>卡住</span><span />
                </div>
                {sentiment.map(({ area, liked, stuck }) => (
                    <button
                        key={area}
                        type="button"
                        aria-pressed={filter.area === area}
                        aria-label={`${areaLabel(area)}：好用 ${liked}、卡住 ${stuck}`}
                        onClick={() => toggleArea(area)}
                        className={`${sentimentGrid} rounded-md px-1 py-1 text-left text-[12px] hover:bg-accent/40 aria-pressed:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                    >
                        <span className="truncate">{areaLabel(area)}</span>
                        <span className="text-center tabular-nums text-muted-foreground">{liked}</span>
                        <span className="flex h-2.5 justify-end">
                            <span className="rounded-l bg-emerald-400" style={{ width: `${(liked / sentimentMax) * 100}%` }} />
                        </span>
                        <span className="flex h-2.5">
                            <span className="rounded-r bg-red-400" style={{ width: `${(stuck / sentimentMax) * 100}%` }} />
                        </span>
                        <span className="text-center tabular-nums text-muted-foreground">{stuck}</span>
                    </button>
                ))}
                <p className="mt-2 text-[11px] text-muted-foreground">點一列，下面的清單只看勾到那個地方的回饋；再點一次取消。</p>
            </section>

            <section className="rounded-xl border border-border bg-card p-4">
                <h3 className="text-[13px] font-medium mb-1">舊表單的 NPS（新表單不再收）</h3>
                <p className="text-[11px] text-muted-foreground mb-3">
                    平均 {stats?.avgNps != null ? `${stats.avgNps} / 10` : '—'}・NPS 分數 {stats?.npsScore != null ? stats.npsScore : '—'}
                    （批評者 0-6・中立 7-8・推薦者 9-10）
                </p>
                {statsLoading ? (
                    <Skeleton className="h-[160px] w-full rounded" />
                ) : (
                    <div className="h-[160px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={npsData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                                <XAxis
                                    dataKey="label"
                                    tick={AXIS_TICK}
                                    tickLine={false}
                                    axisLine={{ stroke: 'var(--border)' }}
                                />
                                <YAxis
                                    allowDecimals={false}
                                    tick={AXIS_TICK}
                                    tickLine={false}
                                    axisLine={false}
                                />
                                <Tooltip
                                    contentStyle={TOOLTIP_STYLE}
                                    cursor={{ fill: 'var(--accent)', opacity: 0.4 }}
                                    formatter={(value) => [`${value} 筆`, '回饋']}
                                />
                                <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={24}>
                                    {npsData.map((d) => (
                                        <Cell key={d.score} fill={npsColor(d.score)} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </section>

            {/* 有評分的回饋列表 */}
            <section className="space-y-2">
                <h3 className="text-[13px] font-medium">有評分的回饋</h3>
                <FeedbackTable
                    data={data?.data ?? []}
                    count={data?.count ?? 0}
                    filter={filter}
                    isLoading={isLoading}
                    onFilterChange={handleFilterChange}
                    onSelect={handleSelect}
                />
            </section>

            <FeedbackDetail
                record={selectedRecord}
                open={detailOpen}
                onClose={handleDetailClose}
            />
        </div>
    );
}

const sentimentGrid = 'grid w-full grid-cols-[96px_28px_minmax(0,1fr)_minmax(0,1fr)_28px] items-center gap-1.5';

function Stat({ label, value, suffix, loading }: { label: string; value: string; suffix?: string; loading: boolean }) {
    return (
        <div className="rounded-xl border border-border bg-card p-3 space-y-2">
            <span className="block text-[11px] text-muted-foreground">{label}</span>
            {loading ? (
                <Skeleton className="h-7 w-12 rounded" />
            ) : (
                <span className="flex items-baseline gap-1">
                    <span className="text-xl font-semibold tabular-nums">{value}</span>
                    {suffix && <span className="text-[10px] text-muted-foreground">{suffix}</span>}
                </span>
            )}
        </div>
    );
}
