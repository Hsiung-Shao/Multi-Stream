/**
 * 合併聊天室每則訊息前的頻道頭像：Twitch login → 頭像網址。
 * 來源依序：週表 snapshot（不用登入）→ 用 Twitch 登入時向 Helix 查（以 ROOMSTATE 的 room-id）。
 * 兩邊都查不到的頻道不放進結果，畫面退回顯示頻道名稱。
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ScheduleChannel } from '../schedule/types';
import { fetchSnapshot } from '../schedule/snapshotSource';
import { loadTwitchOwners } from './twitchEmotes';
import { ownValue } from './thirdPartyEmotes';

const SAFE_URL = /^https:\/\/[^\s"'<>]+$/;

/** snapshot 裡有綁 Twitch 的頻道 → login 對頭像，只回傳要的 login（用 Map：login 可能剛好是 __proto__ 之類的屬性名） */
export function avatarsFromSnapshot(channels: Record<string, ScheduleChannel> | undefined, logins: readonly string[]): Map<string, string> {
    const out = new Map<string, string>();
    if (!channels || logins.length === 0) return out;
    const want = new Set(logins);
    for (const ch of Object.values(channels)) {
        const login = ch.twitch?.toLowerCase();
        if (login && want.has(login) && ch.avatar && SAFE_URL.test(ch.avatar) && !out.has(login)) out.set(login, ch.avatar);
    }
    return out;
}

export function useChannelAvatars(logins: readonly string[], roomIds: readonly string[], creds: { login: string; token: string } | null): ReadonlyMap<string, string> {
    // 共用觀看首頁／週表那份快取；聊天室這邊不另外定時更新（頭像幾乎不變）
    const { data } = useQuery({
        queryKey: ['schedule-snapshot', 'v1'],
        queryFn: ({ signal }) => fetchSnapshot({ signal }),
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        retry: 1,
        enabled: logins.length > 0,
    });
    const fromSnapshot = useMemo(() => avatarsFromSnapshot(data?.channels, logins), [data, logins]);

    // snapshot 沒有的頻道，登入時改向 Twitch 查（結果快取在 twitchEmotes 模組）
    const missingKey = logins.map((l, i) => (fromSnapshot.has(l) || !roomIds[i] ? '' : `${l}=${roomIds[i]}`)).filter(Boolean).join(',');
    const [fromHelix, setFromHelix] = useState<ReadonlyMap<string, string>>(new Map());
    useEffect(() => {
        if (!creds || !missingKey) return;
        const pairs = missingKey.split(',').map(p => p.split('=') as [string, string]);
        let on = true;
        void loadTwitchOwners(creds, pairs.map(([, id]) => id)).then(owners => {
            if (!on) return;
            const found = pairs.flatMap(([login, id]) => {
                const a = ownValue(owners, id)?.avatar;
                return a ? [[login, a] as const] : [];
            });
            if (found.length) setFromHelix(prev => new Map([...prev, ...found]));
        });
        return () => { on = false; };
    }, [creds, missingKey]);

    return useMemo(() => new Map([...fromHelix, ...fromSnapshot]), [fromHelix, fromSnapshot]);
}
