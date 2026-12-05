import { type ComponentType, type ReactNode } from 'react';
import { cn } from '../../components/ui/utils';

/** 卡片：裡面一列一列用細線分隔 */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn('divide-y divide-border rounded-xl border border-border bg-card', className)}>{children}</div>;
}

/** 卡片上方有小標題的一組設定 */
export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-foreground">
                {title}
                {note && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{note}</span>}
            </h3>
            {children}
        </section>
    );
}

/** 一列設定：左 label(+ 說明)，右控制項；窄螢幕控制項換行到下方 */
export function Row({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) {
    return (
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm text-foreground">{label}</div>
                {desc && <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{desc}</p>}
            </div>
            <div className="shrink-0">{children}</div>
        </div>
    );
}

/** 分段切換鈕（主題、停靠大小／邊、匯入來源） */
export function SegmentedControl<T extends string>({
    value,
    options,
    onChange,
    label,
}: {
    value: T;
    options: { id: T; label: string; Icon?: ComponentType<{ className?: string }> }[];
    onChange: (id: T) => void;
    label: string;
}) {
    return (
        <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-[10px] border border-border bg-background p-0.5">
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
