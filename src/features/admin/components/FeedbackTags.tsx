// 回饋清單與詳情共用的小籤：問題回報的地方與頻率、使用體驗勾的好用／卡住、舊表單的分數。

import type { ReactNode } from 'react';
import { cn } from '../../../components/ui/utils';
import { FREQUENCY_LABEL, areaLabel, labelOf } from './feedbackConfig';
import type { FeedbackRecord } from '../types';

const TONES = {
    plain: 'bg-muted text-muted-foreground',
    good: 'bg-emerald-500/10 text-emerald-400',
    bad: 'bg-red-500/10 text-red-400',
    public: 'border border-primary/45 text-primary-text',
};

export function Tag({ tone = 'plain', title, children }: { tone?: keyof typeof TONES; title?: string; children: ReactNode }) {
    return <span title={title} className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-[10px]', TONES[tone])}>{children}</span>;
}

/** 使用體驗勾的地方；沒勾的那一邊不顯示 */
export function SentimentTags({ record }: { record: FeedbackRecord }) {
    return (
        <>
            {!!record.liked_areas?.length && <Tag tone="good">好用：{record.liked_areas.map(areaLabel).join('、')}</Tag>}
            {!!record.stuck_areas?.length && <Tag tone="bad">卡住：{record.stuck_areas.map(areaLabel).join('、')}</Tag>}
        </>
    );
}

export function FeedbackTags({ record }: { record: FeedbackRecord }) {
    return (
        <>
            {record.area && <Tag>{areaLabel(record.area)}</Tag>}
            {record.frequency && <Tag>{labelOf(FREQUENCY_LABEL, record.frequency)}</Tag>}
            {record.rating != null && <Tag>★ {record.rating}</Tag>}
            {record.nps_score != null && <Tag>NPS {record.nps_score}</Tag>}
            <SentimentTags record={record} />
        </>
    );
}
