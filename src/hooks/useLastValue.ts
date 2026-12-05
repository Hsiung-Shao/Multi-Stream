import { useState } from 'react';

/** 值變回 null 後仍給最後一次的內容：對話框退場動畫期間文字才不會跳掉 */
export function useLastValue<T>(value: T | null): T | null {
    const [last, setLast] = useState(value);
    if (value !== null && value !== last) setLast(value);
    return value ?? last;
}
