import { useEffect, useRef } from 'react';

/** 頁面是否已被使用者點擊或按鍵過：還沒的話瀏覽器會擋下開聲音。瀏覽器沒有 userActivation 時當成已互動 */
export const hasUserActivation = (): boolean =>
    typeof navigator === 'undefined' || (navigator.userActivation?.hasBeenActive ?? true);

/** enabled 且頁面還沒被互動過時，在第一次算數的點擊或按鍵後呼叫一次 onFirst */
export function useFirstInteraction(enabled: boolean, onFirst: () => void): void {
    const onFirstRef = useRef(onFirst);
    onFirstRef.current = onFirst;

    useEffect(() => {
        if (!enabled || hasUserActivation()) return;
        // 觸控的 pointerdown、Esc 這類事件瀏覽器不算互動：還沒被標成已互動就繼續等（用 pointerup，觸控放開才算）
        const handle = () => {
            if (!hasUserActivation()) return;
            remove();
            onFirstRef.current();
        };
        const remove = () => {
            window.removeEventListener('pointerup', handle, true);
            window.removeEventListener('keydown', handle, true);
        };
        window.addEventListener('pointerup', handle, true);
        window.addEventListener('keydown', handle, true);
        return remove;
    }, [enabled]);
}
