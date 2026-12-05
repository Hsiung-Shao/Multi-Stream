/**
 * 回饋列表:篩選列(類型/狀態/地方/頻率/公開/日期/內容關鍵字)+ 列表 + 分頁。
 * 樣式全走語意 token(admin 恆深色由 useAppliedTheme 保證)。
 * hasScore 由呼叫端(RatingsTab)鎖定,本元件的清除篩選不會動它。
 */

import { useEffect, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { Input } from '../../../components/ui/input';
import { Skeleton } from '../../../components/ui/skeleton';
import { ChevronLeft, ChevronRight, Clock, MessageSquare, Search } from 'lucide-react';
import type { FeedbackRecord, FeedbackFilter } from '../types';
import { FEEDBACK_AREAS, FEEDBACK_FREQUENCIES, type FeedbackArea, type FeedbackFrequency } from '../../feedback/feedbackFields';
import { TYPE_CONFIG, STATUS_CONFIG, STATUS_OPTIONS, FREQUENCY_LABEL, NO_TEXT_LABEL, areaLabel, pageLabel, timeAgo } from './feedbackConfig';
import { FeedbackTags, Tag } from './FeedbackTags';

interface FeedbackTableProps {
    data: FeedbackRecord[];
    count: number;
    filter: FeedbackFilter;
    isLoading: boolean;
    onFilterChange: (updates: Partial<FeedbackFilter>) => void;
    onSelect: (record: FeedbackRecord) => void;
}

/** 關鍵字輸入 debounce,避免每個字元都打一次查詢 */
const SEARCH_DEBOUNCE_MS = 400;

export function FeedbackTable({ data, count, filter, isLoading, onFilterChange, onSelect }: FeedbackTableProps) {
    const totalPages = Math.ceil(count / filter.pageSize);
    const hasActiveFilter = !!(filter.feedbackType || filter.status || filter.area || filter.frequency
        || filter.publicNotice !== undefined || filter.dateFrom || filter.dateTo || filter.search);

    const [searchInput, setSearchInput] = useState(filter.search ?? '');

    useEffect(() => {
        const trimmed = searchInput.trim();
        const current = filter.search ?? '';
        if (trimmed === current) return;
        const timer = setTimeout(() => {
            onFilterChange({ search: trimmed || undefined, page: 1 });
        }, SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
        // onFilterChange 每次 render 都是新 reference,列入 deps 會讓 debounce 失效
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    const clearFilters = () => {
        setSearchInput('');
        onFilterChange({
            feedbackType: undefined,
            status: undefined,
            area: undefined,
            frequency: undefined,
            publicNotice: undefined,
            dateFrom: undefined,
            dateTo: undefined,
            search: undefined,
            page: 1,
        });
    };

    return (
        <div className="space-y-3">
            {/* Filter bar */}
            <div className="flex flex-wrap items-center gap-2">
                <FilterSelect
                    label="類型"
                    allLabel="全部類型"
                    value={filter.feedbackType}
                    options={Object.entries(TYPE_CONFIG).map(([value, c]) => [value, value === 'ui' ? 'UI/UX（舊）' : c.label])}
                    onChange={(v) => onFilterChange({ feedbackType: v, page: 1 })}
                />
                {/* 只列可選狀態（舊值 processed 不另列，避免出現兩個「已修正」） */}
                <FilterSelect
                    label="狀態"
                    allLabel="全部狀態"
                    value={filter.status}
                    options={[['open', '未解決'], ...STATUS_OPTIONS.map((value) => [value, STATUS_CONFIG[value].label])]}
                    onChange={(v) => onFilterChange({ status: v, page: 1 })}
                />
                <FilterSelect
                    label="地方"
                    allLabel="全部地方"
                    value={filter.area}
                    options={FEEDBACK_AREAS.map((a) => [a, areaLabel(a)])}
                    onChange={(v) => onFilterChange({ area: v as FeedbackArea | undefined, page: 1 })}
                />
                <FilterSelect
                    label="多常發生"
                    allLabel="多常發生：全部"
                    value={filter.frequency}
                    options={FEEDBACK_FREQUENCIES.map((f) => [f, FREQUENCY_LABEL[f]])}
                    onChange={(v) => onFilterChange({ frequency: v as FeedbackFrequency | undefined, page: 1 })}
                />
                <FilterSelect
                    label="公開"
                    allLabel="公開：全部"
                    value={filter.publicNotice === undefined ? undefined : filter.publicNotice ? 'yes' : 'no'}
                    options={[['yes', '公開'], ['no', '不公開']]}
                    onChange={(v) => onFilterChange({ publicNotice: v === undefined ? undefined : v === 'yes', page: 1 })}
                />

                <div className="flex items-center gap-1.5">
                    <input
                        type="date"
                        value={filter.dateFrom || ''}
                        onChange={e => onFilterChange({ dateFrom: e.target.value || undefined, page: 1 })}
                        className="h-8 rounded-md border border-input bg-transparent dark:bg-input/30 px-2.5 text-[12px] text-foreground hover:bg-accent/40 transition-colors"
                    />
                    <span className="text-muted-foreground text-[11px]">—</span>
                    <input
                        type="date"
                        value={filter.dateTo || ''}
                        onChange={e => onFilterChange({ dateTo: e.target.value || undefined, page: 1 })}
                        className="h-8 rounded-md border border-input bg-transparent dark:bg-input/30 px-2.5 text-[12px] text-foreground hover:bg-accent/40 transition-colors"
                    />
                </div>

                <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                    <Input
                        value={searchInput}
                        onChange={e => setSearchInput(e.target.value)}
                        placeholder="搜尋內容…"
                        className="h-8 w-[160px] pl-8 text-[12px] rounded-md"
                    />
                </div>

                {hasActiveFilter && (
                    <button
                        onClick={clearFilters}
                        className="h-8 px-2.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                    >
                        清除篩選
                    </button>
                )}

                <div className="ml-auto text-[11px] text-muted-foreground tabular-nums">
                    {count} 筆結果
                </div>
            </div>

            {/* Feedback list */}
            <div className="rounded-lg border border-border overflow-hidden">
                {isLoading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className={`px-4 py-3.5 bg-card ${i > 0 ? 'border-t border-border' : ''}`}>
                            <Skeleton className="h-4 w-3/4 rounded" />
                            <Skeleton className="h-3 w-1/3 mt-2 rounded" />
                        </div>
                    ))
                ) : data.length === 0 ? (
                    <div className="py-16 text-center">
                        <MessageSquare className="w-8 h-8 text-muted-foreground/40 mx-auto mb-3" />
                        <p className="text-[13px] text-muted-foreground">沒有符合條件的回饋</p>
                        {hasActiveFilter && (
                            <button
                                onClick={clearFilters}
                                className="text-[12px] text-muted-foreground hover:text-foreground mt-1 transition-colors"
                            >
                                清除篩選條件
                            </button>
                        )}
                    </div>
                ) : (
                    data.map((record, i) => {
                        const typeConf = TYPE_CONFIG[record.feedback_type] || TYPE_CONFIG.other;
                        const hasText = !!record.content?.trim();
                        const statusConf = STATUS_CONFIG[record.status] || STATUS_CONFIG.unread;
                        const TypeIcon = typeConf.icon;
                        const isUnread = record.status === 'unread';

                        return (
                            <button
                                key={record.id}
                                onClick={() => onSelect(record)}
                                className={`
                                    w-full text-left px-4 py-3 flex items-start gap-3 transition-colors group
                                    ${i > 0 ? 'border-t border-border' : ''}
                                    ${isUnread ? 'bg-card' : 'bg-transparent'}
                                    hover:bg-accent/40
                                `}
                            >
                                {/* Type icon */}
                                <div className={`mt-0.5 flex-shrink-0 w-7 h-7 rounded-md flex items-center justify-center bg-muted ${typeConf.color}`}>
                                    <TypeIcon className="w-3.5 h-3.5" />
                                </div>

                                {/* Content */}
                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${statusConf.bg} ${statusConf.text}`}>
                                            <span className={`w-1 h-1 rounded-full ${statusConf.dot}`} />
                                            {statusConf.label}
                                        </span>
                                        <span className={`text-[11px] font-medium ${typeConf.color}`}>{typeConf.label}</span>
                                        <FeedbackTags record={record} />
                                        {record.public_notice && <Tag tone="public" title="送出時開了公開；目前有沒有出現在 /status 看詳情的提示">公開</Tag>}
                                    </div>
                                    <p className={`text-[13px] leading-relaxed line-clamp-2 break-words ${isUnread && hasText ? 'text-foreground' : 'text-muted-foreground'}`}>
                                        {hasText ? record.content : NO_TEXT_LABEL}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-muted-foreground">
                                        <span className="flex items-center gap-1">
                                            <Clock className="w-3 h-3" />
                                            {timeAgo(record.created_at)}
                                        </span>
                                        {record.page && <span>{pageLabel(record.page)}</span>}
                                        {record.app_version && <span>v{record.app_version}</span>}
                                        {record.admin_notes && <span>有備註</span>}
                                    </div>
                                </div>

                                {/* Hover arrow */}
                                <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-muted-foreground mt-1 flex-shrink-0 transition-colors" />
                            </button>
                        );
                    })
                )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1">
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                        第 {filter.page} / {totalPages} 頁
                    </p>
                    <div className="flex gap-1">
                        <button
                            disabled={filter.page <= 1}
                            onClick={() => onFilterChange({ page: filter.page - 1 })}
                            className="w-7 h-7 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent/40 hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                            disabled={filter.page >= totalPages}
                            onClick={() => onFilterChange({ page: filter.page + 1 })}
                            className="w-7 h-7 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent/40 hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                            <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

/** 篩選下拉：第一個選項是「全部」，選到時回 undefined */
function FilterSelect({ label, allLabel, value, options, onChange }: {
    label: string; allLabel: string; value: string | undefined; options: string[][]; onChange: (v: string | undefined) => void;
}) {
    return (
        <Select value={value ?? 'all'} onValueChange={(v: string) => onChange(v === 'all' ? undefined : v)}>
            <SelectTrigger aria-label={label} className="w-auto min-w-[112px] h-8 text-[12px] rounded-md">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value="all" className="text-[12px]">{allLabel}</SelectItem>
                {options.map(([v, text]) => (
                    <SelectItem key={v} value={v} className="text-[12px]">{text}</SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
