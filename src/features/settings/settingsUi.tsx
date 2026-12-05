import { type ComponentType, type ReactNode } from 'react';
import { cn } from '../../components/ui/utils';

/** 設定頁的一段：左欄段落名稱、右欄內容；容器窄時改成上下排。段落間的細線由外層的 divide-y 畫 */
export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
    return (
        <section className="@container py-5">
            <div className="grid grid-cols-1 gap-3 @lg:grid-cols-[136px_minmax(0,1fr)] @lg:gap-6">
                <div className="min-w-0">
                    <h3 className="break-words text-[13px] font-medium leading-5 text-foreground @lg:pt-0.5">{title}</h3>
                    {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
                </div>
                <div className="min-w-0">{children}</div>
            </div>
        </section>
    );
}

/** 一組用細線分隔的列 */
export function Lines({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn('divide-y divide-border', className)}>{children}</div>;
}

/** 一列的排版：左文字、右控制項，放不下時控制項換到下一行；第一列與最後一列貼齊段落 */
export const lineClass = 'flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 first:min-h-10 first:pt-0 last:pb-0';

/** 一列設定：左 label(+ 說明)，右控制項 */
export function Line({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) {
    return (
        <div className={lineClass}>
            <div className="min-w-0 flex-1 basis-40">
                <div className="text-sm text-foreground">{label}</div>
                {desc && <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{desc}</p>}
            </div>
            <div className="max-w-full shrink-0">{children}</div>
        </div>
    );
}

/** 分段切換鈕（主題、停靠大小／邊、匯入來源）；fill＝撐滿整欄 */
export function SegmentedControl<T extends string>({
    value,
    options,
    onChange,
    label,
    fill,
}: {
    value: T;
    options: { id: T; label: string; Icon?: ComponentType<{ className?: string }> }[];
    onChange: (id: T) => void;
    label: string;
    fill?: boolean;
}) {
    return (
        <div role="group" aria-label={label} className={cn('max-w-full flex-wrap gap-0.5 rounded-[10px] border border-border bg-background p-0.5', fill ? 'flex w-full' : 'inline-flex')}>
            {options.map(({ id, label: optLabel, Icon }) => (
                <button
                    key={id}
                    type="button"
                    onClick={() => onChange(id)}
                    aria-pressed={value === id}
                    className={cn(
                        'inline-flex h-8 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] transition-colors',
                        value === id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {Icon && <Icon className="size-4" />}
                    {optLabel}
                </button>
            ))}
        </div>
    );
}
