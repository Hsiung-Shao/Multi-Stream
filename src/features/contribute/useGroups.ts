// 團體清單（名稱、類型、地區、所屬公司，含所有類型）：投稿表單與後台審核用來判斷團體是否已在資料庫。
// 不必為此下載整份週表 snapshot。名冊變動很慢，同一個頁面只查一次（後台核准後會讓它重查）。

import { useQuery } from '@tanstack/react-query';
import { resolveRestConfig, restGet } from '../schedule/restClient';
import type { GroupInfo } from './groupMatch';

export const GROUPS_QUERY_KEY = ['vtuber-groups'] as const;

/** 只有 ready 能下「是不是新團體」的判斷；error 時 groups 可能是上次讀到的舊清單 */
export type GroupsStatus = 'loading' | 'ready' | 'error';

const NO_GROUPS: GroupInfo[] = [];

export function useGroups(): { groups: GroupInfo[]; status: GroupsStatus } {
    const query = useQuery({
        queryKey: GROUPS_QUERY_KEY,
        queryFn: async ({ signal }) => {
            const cfg = await resolveRestConfig({ signal });
            return restGet<GroupInfo[]>(cfg, 'vtuber_groups?select=name,kind,nationality,parent_id&order=name.asc&limit=1000', { signal });
        },
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        retry: false,
    });
    // 看最近一次「有結果」的讀取，不看 query.status：重查失敗時舊資料還在，不能當成讀得到；
    // 失敗後重查途中 query.status 會退回 pending，也不能把審核者已經選好的投稿鎖住
    const { dataUpdatedAt, errorUpdatedAt } = query;
    const status = query.isError || errorUpdatedAt > dataUpdatedAt ? 'error' : dataUpdatedAt ? 'ready' : 'loading';
    return { groups: query.data ?? NO_GROUPS, status };
}
