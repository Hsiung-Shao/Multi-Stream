import { act, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useDynamicIsland } from '../../src/hooks/useDynamicIsland';

const moveTo = (fromBottom: number) => act(() => {
    window.dispatchEvent(new MouseEvent('mousemove', { clientY: window.innerHeight - fromBottom }));
});

describe('useDynamicIsland 的喚出距離', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('預設離下緣 80px 內就展開', () => {
        const { result } = renderHook(() => useDynamicIsland());
        moveTo(60);
        expect(result.current.isCollapsed).toBe(false);
    });

    it('縮小喚出距離後，下緣的輸入框上移動不會喚出，貼到最底才會；離開 2 秒後收合', () => {
        const { result } = renderHook(() => useDynamicIsland({ revealDistance: 8 }));
        moveTo(30);
        expect(result.current.isCollapsed).toBe(true);
        moveTo(4);
        expect(result.current.isCollapsed).toBe(false);
        moveTo(30);
        act(() => { vi.advanceTimersByTime(2000); });
        expect(result.current.isCollapsed).toBe(true);
    });
});
