/**
 * 回饋分頁:篩選(類型/狀態/日期/關鍵字)+ 列表 + 分頁 + 詳情 Sheet。
 * 自行管理 filter 與選取 state;資料來自 useFeedbacks。總覽可以帶一組篩選跳過來(jump)。
 */

import { useState } from 'react';
import { useFeedbacks } from '../hooks/useFeedbacks';
import { FeedbackTable } from './FeedbackTable';
import { FeedbackDetail } from './FeedbackDetail';
import type { FeedbackRecord, FeedbackFilter } from '../types';

/** seq 每次跳轉 +1，同一組篩選點兩次也會重新套用 */
export interface FeedbackJump { seq: number; filter: Partial<FeedbackFilter> }

const BASE_FILTER: FeedbackFilter = { page: 1, pageSize: 20 };

export function FeedbackTab({ jump }: { jump?: FeedbackJump | null }) {
    const [filter, setFilter] = useState<FeedbackFilter>(BASE_FILTER);
    const [selectedRecord, setSelectedRecord] = useState<FeedbackRecord | null>(null);
    const [detailOpen, setDetailOpen] = useState(false);

    // 在 render 當下套用跳轉（不用 effect）：下面重掛的 FeedbackTable 才會拿到新的篩選當初值，
    // 否則搜尋框會留著舊字、查詢卻已經不帶它
    const [appliedSeq, setAppliedSeq] = useState(0);
    if (jump && jump.seq !== appliedSeq) {
        setAppliedSeq(jump.seq);
        setFilter({ ...BASE_FILTER, ...jump.filter });
    }

    const { data, isLoading } = useFeedbacks(filter);

    const handleFilterChange = (updates: Partial<FeedbackFilter>) => {
        setFilter(prev => ({ ...prev, ...updates }));
    };

    const handleSelect = (record: FeedbackRecord) => {
        setSelectedRecord(record);
        setDetailOpen(true);
    };

    const handleDetailClose = () => {
        setDetailOpen(false);
        setSelectedRecord(null);
    };

    return (
        <>
            <FeedbackTable
                // 跳轉時重掛，搜尋框裡打到一半的字才會跟著清掉
                key={appliedSeq}
                data={data?.data ?? []}
                count={data?.count ?? 0}
                filter={filter}
                isLoading={isLoading}
                onFilterChange={handleFilterChange}
                onSelect={handleSelect}
            />
            <FeedbackDetail
                record={selectedRecord}
                open={detailOpen}
                onClose={handleDetailClose}
            />
        </>
    );
}
