/**
 * 找出互相靜態引用的 chunk（循環引用）。
 *
 * 循環引用的 chunk 會有一邊在對方初始化前就執行，正式建置後才出現「x is not a function」；
 * 開發伺服器與單元測試都不經過分包，抓不到（2026-12-13 後台因 vendor-charts ↔ AdminPage 整頁打不開）。
 * 所以在建置時檢查，有循環就讓建置失敗，壞掉的版本不會部署出去。
 */
export function findChunkCycle(imports: Record<string, string[]>): string[] | null {
    const done = new Set<string>();
    const path: string[] = [];

    const visit = (name: string): string[] | null => {
        const start = path.indexOf(name);
        if (start !== -1) return [...path.slice(start), name];
        if (done.has(name)) return null;
        path.push(name);
        for (const next of imports[name] ?? []) {
            const cycle = visit(next);
            if (cycle) return cycle;
        }
        path.pop();
        done.add(name);
        return null;
    };

    for (const name of Object.keys(imports)) {
        const cycle = visit(name);
        if (cycle) return cycle;
    }
    return null;
}
