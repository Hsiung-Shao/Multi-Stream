/** 音量數字輸入：跟滑桿並存，打數字按 Enter 或離開輸入框套用，Esc 還原（站上留言要求「推拉跟輸入兩種」） */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../ui/utils';

export function VolumeNumberInput({ value, onCommit, label, dimmed }: {
    value: number;
    onCommit: (v: number) => void;
    label: string;
    dimmed?: boolean;
}) {
    const [draft, setDraft] = useState(String(value));
    // Esc 還原後離開輸入框：這次的離開不套用（setDraft 還沒生效，草稿仍是打到一半的值）
    const skipCommit = useRef(false);
    // 滑桿拖動或其他地方改了音量，輸入框跟著顯示
    useEffect(() => { setDraft(String(value)); }, [value]);

    const commit = () => {
        if (skipCommit.current) return;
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
                    // 套用或還原後交出焦點：面板收起只是隱藏，焦點留在框裡會讓全站快捷鍵失效
                    // blur 會同步觸發 onBlur（同樣會套用）：套用或還原後，在「略過這次離開」的旗標下 blur，
                    // 旗標用完立刻放掉（輸入框沒有焦點時 blur 不會觸發 onBlur，旗標不能留到下一次）
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        commit();
                        skipCommit.current = true; e.currentTarget.blur(); skipCommit.current = false;
                    } else if (e.key === 'Escape') {
                        setDraft(String(value));
                        skipCommit.current = true; e.currentTarget.blur(); skipCommit.current = false;
                    }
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
