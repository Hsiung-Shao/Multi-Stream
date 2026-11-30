/** 音量數字輸入：跟滑桿並存，打數字按 Enter 或離開輸入框套用，Esc 還原（站上留言要求「推拉跟輸入兩種」） */
import { useEffect, useState } from 'react';
import { cn } from '../ui/utils';

export function VolumeNumberInput({ value, onCommit, label, dimmed }: {
    value: number;
    onCommit: (v: number) => void;
    label: string;
    dimmed?: boolean;
}) {
    const [draft, setDraft] = useState(String(value));
    // 滑桿拖動或其他地方改了音量，輸入框跟著顯示
    useEffect(() => { setDraft(String(value)); }, [value]);

    const commit = () => {
        const n = Number(draft.trim());
        if (draft.trim() === '' || !Number.isFinite(n)) { setDraft(String(value)); return; }
        const v = Math.max(0, Math.min(100, Math.round(n)));
        setDraft(String(v));
        if (v !== value) onCommit(v);
    };

    return (
        <span className={cn('inline-flex items-center gap-0.5 text-cyan-400', dimmed && 'opacity-50')}>
            <input
                type="text"
                inputMode="numeric"
                aria-label={label}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); commit(); }
                    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(String(value)); }
                    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                        e.preventDefault();
                        const v = Math.max(0, Math.min(100, value + (e.key === 'ArrowUp' ? 1 : -1)));
                        if (v !== value) onCommit(v);
                    }
                }}
                onFocus={e => e.currentTarget.select()}
                className="h-6 w-10 rounded border border-white/15 bg-white/5 px-1 text-right text-xs tabular-nums text-cyan-300 outline-none focus:border-cyan-400"
            />
            <span className="text-xs">%</span>
        </span>
    );
}
