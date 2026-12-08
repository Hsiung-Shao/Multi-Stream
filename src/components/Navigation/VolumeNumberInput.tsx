/** 音量數字輸入：跟滑桿並存，打數字按 Enter 或離開輸入框套用，Esc 還原（站上留言要求「推拉跟輸入兩種」）。
 * 顯示與輸入都是整數 %，跟播放器上的一樣（有聲音至少 1） */
import { useEffect, useRef, useState } from 'react';
import { cn } from '../ui/utils';
import { formatLevel, parseLevelInput, playerVolume } from '../../utils/audioLevels';

export function VolumeNumberInput({ value, onCommit, label, dimmed, className }: {
    value: number;
    onCommit: (v: number) => void;
    label: string;
    dimmed?: boolean;
    className?: string;
}) {
    const [draft, setDraft] = useState(formatLevel(value));
    // Esc 還原後離開輸入框：這次的離開不套用（setDraft 還沒生效，草稿仍是打到一半的值）
    const skipCommit = useRef(false);
    // 滑桿拖動或其他地方改了音量，輸入框跟著顯示
    useEffect(() => { setDraft(formatLevel(value)); }, [value]);

    const commit = () => {
        if (skipCommit.current) return;
        // 沒改過就不套用：存的值可能有更多小數（16.8 顯示 17），只是點進來再離開不能把它改成顯示值
        if (draft === formatLevel(value)) return;
        const v = parseLevelInput(draft);
        if (v === null) { setDraft(formatLevel(value)); return; }
        setDraft(formatLevel(v));
        if (v !== value) onCommit(v);
    };

    return (
        <span className={cn('inline-flex items-center', dimmed && 'opacity-50')}>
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
                        setDraft(formatLevel(value));
                        skipCommit.current = true; e.currentTarget.blur(); skipCommit.current = false;
                    }
                    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                        e.preventDefault();
                        // 以顯示的整數為準加減（存的 0.4 顯示 1，按上要變 2）
                        const v = playerVolume(Math.max(0, Math.min(100, playerVolume(value) + (e.key === 'ArrowUp' ? 1 : -1))));
                        if (v !== value) onCommit(v);
                    }
                }}
                onFocus={e => e.currentTarget.select()}
                className={cn('h-[26px] w-11 rounded-md border border-[rgba(237,237,237,0.08)] bg-[#141415] px-0 text-center font-mono text-xs tabular-nums text-[#ededed] outline-none focus:border-[#7c3aed]', className)}
            />
        </span>
    );
}
