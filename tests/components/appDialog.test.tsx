// 共用彈窗骨架：確認框的開關、取消、非同步與進行中行為
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, renderHook, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { AppConfirmDialog, type AppConfirmDialogProps } from '../../src/components/ui/app-dialog';
import { useRoomHotkeys } from '../../src/components/Navigation/useRoomHotkeys';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const setup = (props: Partial<AppConfirmDialogProps> = {}) => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<AppConfirmDialog open title="刪除嗎" confirmLabel="刪除" onConfirm={onConfirm} onCancel={onCancel} {...props} />);
    return { onConfirm, onCancel };
};

afterEach(cleanup);

describe('AppConfirmDialog', () => {
    it('開啟時焦點在「取消」，不是關閉鈕或危險鈕', () => {
        setup();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'common.cancel' }));
    });

    it('取消與右上角關閉鈕都只呼叫 onCancel', () => {
        const { onConfirm, onCancel } = setup();
        fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        expect(onCancel).toHaveBeenCalledTimes(2);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('確認鈕先呼叫 onConfirm，再呼叫 onCancel 讓呼叫端關窗', () => {
        const calls: string[] = [];
        setup({ onConfirm: () => calls.push('confirm'), onCancel: () => calls.push('close') });
        fireEvent.click(screen.getByRole('button', { name: '刪除' }));
        expect(calls).toEqual(['confirm', 'close']);
    });

    it('確認框開著時，房間模式快捷鍵不動作', () => {
        const handlers = { onTogglePalette: vi.fn(), onToggleMode: vi.fn(), onFocusIndex: vi.fn() };
        renderHook(() => useRoomHotkeys(handlers));
        const press = () => {
            fireEvent.keyDown(window, { key: 'g' });
            fireEvent.keyDown(window, { key: '2' });
            fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        };
        setup();
        press();
        expect(Object.values(handlers).map(h => h.mock.calls.length)).toEqual([0, 0, 0]);
        cleanup();
        renderHook(() => useRoomHotkeys(handlers));
        press();
        expect(Object.values(handlers).map(h => h.mock.calls.length)).toEqual([1, 1, 1]);
    });

    it('keepOpenOnConfirm：按確認不觸發關閉', () => {
        const { onConfirm, onCancel } = setup({ keepOpenOnConfirm: true });
        fireEvent.click(screen.getByRole('button', { name: '刪除' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('受控開啟、關閉後把焦點還給原本的按鈕', async () => {
        const Host = () => {
            const [open, setOpen] = useState(false);
            return (
                <>
                    <button type="button" onClick={() => setOpen(true)}>開啟</button>
                    <AppConfirmDialog open={open} title="刪除嗎" confirmLabel="刪除" onConfirm={() => {}} onCancel={() => setOpen(false)} />
                </>
            );
        };
        render(<Host />);
        const opener = screen.getByRole('button', { name: '開啟' });
        opener.focus();
        fireEvent.click(opener);
        fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });

    it('pending：按鈕停用、Esc 不關；error 顯示在彈窗內', () => {
        const { onCancel } = setup({ keepOpenOnConfirm: true, pending: true, error: '失敗了' });
        for (const name of ['common.cancel', 'common.close', '刪除']) {
            expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled, name).toBe(true);
        }
        fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
        expect(onCancel).not.toHaveBeenCalled();
        expect(screen.getByRole('alert').textContent).toBe('失敗了');
    });
});
