// 房間模式沒有版型（版面由舞台／平分決定）：Alt+數字不能套版型，否則舞台會拿格線版面去畫
import { describe, it, expect, afterEach, vi } from 'vitest';
import { renderHook, fireEvent } from '@testing-library/react';
import { useHotkeys } from '../../src/hooks/useHotkeys';
import { useStreamStore } from '../../src/store/useStreamStore';
import { useUIStore } from '../../src/store/useUIStore';

const original = useStreamStore.getState().setLayout;
const pressAlt4 = () => fireEvent.keyDown(window, { key: '4', code: 'Digit4', altKey: true });

describe('useHotkeys：Alt+數字版型', () => {
    afterEach(() => {
        useStreamStore.setState({ setLayout: original });
        useUIStore.setState({ islandStyle: 'original' });
    });

    it('一般模式套用同路數版型', () => {
        const setLayout = vi.fn();
        useStreamStore.setState({ setLayout });
        useUIStore.setState({ islandStyle: 'original' });
        renderHook(() => useHotkeys());
        pressAlt4();
        expect(setLayout).toHaveBeenCalledWith(4);
    });

    it('房間模式不套版型', () => {
        const setLayout = vi.fn();
        useStreamStore.setState({ setLayout });
        useUIStore.setState({ islandStyle: 'room' });
        renderHook(() => useHotkeys());
        pressAlt4();
        expect(setLayout).not.toHaveBeenCalled();
    });
});
