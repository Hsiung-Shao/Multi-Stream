// 表單裡提示用的「公開且未解決」已知問題。和狀態頁同一支 /api/status（edge 快取 60 秒），
// 只在使用者選了區域時抓一次；抓不到就不提示，不影響回報。
import { useEffect, useState } from 'react';
import { fetchStatus, type KnownIssue } from '../status/api';

const NONE: KnownIssue[] = [];
const TTL_MS = 60_000;

let cache: { at: number; issues: Promise<KnownIssue[]> } | null = null;

/** 測試用 */
export const resetOpenIssuesCache = () => { cache = null; };

function loadOpenIssues(): Promise<KnownIssue[]> {
    if (cache && Date.now() - cache.at < TTL_MS) return cache.issues;
    const entry = {
        at: Date.now(),
        issues: fetchStatus()
            .then((data) => (data.issues ?? NONE).filter((i) => i.status !== 'resolved'))
            .catch(() => {
                // 失敗不快取：下次選區域再試
                if (cache === entry) cache = null;
                return NONE;
            }),
    };
    cache = entry;
    return entry.issues;
}

export function useOpenIssues(): KnownIssue[] {
    const [issues, setIssues] = useState(NONE);
    useEffect(() => {
        let alive = true;
        void loadOpenIssues().then((list) => { if (alive) setIssues(list); });
        return () => { alive = false; };
    }, []);
    return issues;
}
