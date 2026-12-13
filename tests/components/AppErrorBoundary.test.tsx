import { lazy, Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../../src/components/AppErrorBoundary';
import { isChunkLoadError } from '../../src/utils/staleChunkReload';

const reload = vi.fn();

beforeEach(() => {
    sessionStorage.clear();
    reload.mockReset();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** 模擬舊分頁切頁：lazy 頁面的程式檔已不在新部署上 */
function StalePage() {
    const Page = lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://x/assets/PrivacyPage-old.js')));
    return (
        <Suspense fallback={null}>
            <Page />
        </Suspense>
    );
}

function Broken(): never {
    throw new Error('boom');
}

describe('AppErrorBoundary', () => {
    it('程式檔抓不到時自動重整一次，不顯示錯誤畫面', async () => {
        render(<AppErrorBoundary><StalePage /></AppErrorBoundary>);
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('剛重整過又失敗就改顯示重新整理按鈕，不會無限重整', async () => {
        sessionStorage.setItem('ms_stale_chunk_reload_at', String(Date.now()));
        render(<AppErrorBoundary><StalePage /></AppErrorBoundary>);
        const alert = await screen.findByRole('alert');
        expect(reload).not.toHaveBeenCalled();
        alert.querySelector('button')!.click();
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('一般錯誤不自動重整，直接顯示錯誤畫面', async () => {
        render(<AppErrorBoundary><Broken /></AppErrorBoundary>);
        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(reload).not.toHaveBeenCalled();
    });

    it('辨識各瀏覽器的動態 import 失敗訊息', () => {
        expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
        expect(isChunkLoadError(new TypeError('error loading dynamically imported module: x'))).toBe(true);
        expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    });
});
