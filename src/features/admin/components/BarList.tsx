// 後台的橫條清單（名稱＋比例條＋筆數）。給了 onPick 時整列可以按。

export interface BarItem { key: string; label: string; count: number }

const rowClass = 'grid w-full grid-cols-[96px_minmax(0,1fr)_36px] items-center gap-2.5 text-left text-[12px]';

export function BarList({ items, onPick }: { items: BarItem[]; onPick?: (key: string) => void }) {
    const max = Math.max(1, ...items.map((i) => i.count));
    return (
        <ul className="space-y-1">
            {items.map(({ key, label, count }) => {
                const inner = (
                    <>
                        <span className="truncate text-muted-foreground">{label}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted">
                            <span className="block h-full rounded-full bg-primary" style={{ width: `${(count / max) * 100}%` }} />
                        </span>
                        <span className="text-right tabular-nums text-muted-foreground">{count}</span>
                    </>
                );
                return (
                    <li key={key}>
                        {onPick
                            ? <button type="button" onClick={() => onPick(key)} className={`${rowClass} rounded-md py-1 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>{inner}</button>
                            : <div className={`${rowClass} py-1`}>{inner}</div>}
                    </li>
                );
            })}
        </ul>
    );
}
