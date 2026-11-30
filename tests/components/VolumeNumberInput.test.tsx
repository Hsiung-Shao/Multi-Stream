// 音量數字輸入框（V1–V5，只依介面規格撰寫）
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VolumeNumberInput } from '../../src/components/Navigation/VolumeNumberInput';

const setup = (value = 50) => {
    const onCommit = vi.fn();
    const utils = render(<VolumeNumberInput value={value} onCommit={onCommit} label="音量" />);
    const input = screen.getByLabelText('音量') as HTMLInputElement;
    return { onCommit, input, ...utils };
};

describe('VolumeNumberInput', () => {
    it('V1 輸入 35 按 Enter：onCommit(35) 恰一次', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '35' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(35);
    });

    it('V1 輸入 35 後 blur：也只送一次 35', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '35' } });
        fireEvent.blur(input);
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(35);
    });

    it('V2 輸入 150 按 Enter：夾成 100', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '150' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(100);
    });

    it('V2 輸入 -5 後 blur：夾成 0', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '-5' } });
        fireEvent.blur(input);
        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(0);
    });

    it('V2 輸入 33.6 按 Enter：取整後送出（不是小數）', () => {
        const { onCommit, input } = setup();
        fireEvent.change(input, { target: { value: '33.6' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onCommit).toHaveBeenCalledTimes(1);
        const sent = onCommit.mock.calls[0][0] as number;
        expect(Number.isInteger(sent)).toBe(true);
        expect([33, 34]).toContain(sent);
    });

    it('V3 輸入 abc 後 blur：不送值、顯示還原成原值', () => {
        const { onCommit, input } = setup(50);
        fireEvent.change(input, { target: { value: 'abc' } });
        fireEvent.blur(input);
        expect(onCommit).not.toHaveBeenCalled();
        expect(input.value).toBe('50');
    });

    it('V3 清空後 blur：不送值、顯示還原成原值', () => {
        const { onCommit, input } = setup(50);
        fireEvent.change(input, { target: { value: '' } });
        fireEvent.blur(input);
        expect(onCommit).not.toHaveBeenCalled();
        expect(input.value).toBe('50');
    });

    it('V4 改成 80 後按 Escape：不送值、顯示原值', () => {
        const { onCommit, input } = setup(50);
        fireEvent.change(input, { target: { value: '80' } });
        expect(input.value).toBe('80');
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(onCommit).not.toHaveBeenCalled();
        expect(input.value).toBe('50');
    });

    it('V5 外部 value 改成 60：輸入框跟著顯示 60', () => {
        const { input, rerender, onCommit } = setup(50);
        expect(input.value).toBe('50');
        rerender(<VolumeNumberInput value={60} onCommit={onCommit} label="音量" />);
        expect(input.value).toBe('60');
    });
});
