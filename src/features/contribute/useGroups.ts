// 團體清單（名稱、類型、地區、所屬公司，含所有類型）：投稿表單與後台審核用來判斷團體是否已在資料庫。
// 不必為此下載整份週表 snapshot。名冊變動很慢，同一個頁面只查一次（後台核准後會讓它重查）。

import { useQuery } from '@tanstack/react-query';
import { resolveRestConfig, restGet } from '../schedule/restClient';
import type { GroupInfo } from './groupMatch';

export const GROUPS_QUERY_KEY = ['vtuber-groups'] as const;

/** 只有 ready 能下「是不是新團體」的判斷；loading、error 時 groups 是空的 */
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
    return { groups: query.data ?? NO_GROUPS, status: query.data ? 'ready' : query.isError ? 'error' : 'loading' };
}
