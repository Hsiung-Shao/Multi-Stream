// 後台「每日週表排程」健康卡：正常／異常／未知，讀不到不可顯示成正常
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../../src/features/admin/hooks/useAdminAnnouncements', () => ({ apiFetch: (path: string) => h.apiFetch(path) }));

import { SchedulePostsHealthCard } from '../../../src/features/admin/components/SchedulePostsHealthCard';

const health = (o: Record<string, unknown>) => ({ health: { status: 'ok', last_finished_at: '2026-12-22T02:05:00Z', problems: [], sources: {}, ...o } });

function renderCard() {
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    return render(<QueryClientProvider client={client}><SchedulePostsHealthCard /></QueryClientProvider>);
}
const status = () => screen.findByRole('status', {}, { timeout: 3000 });

// 大括號不能省：beforeEach 回傳函式會被 vitest 當成 cleanup 呼叫
beforeEach(() => {
    h.apiFetch.mockReset();
});

describe('SchedulePostsHealthCard', () => {
    it('正常：顯示「正常」與最後完成時間', async () => {
        h.apiFetch.mockResolvedValue(health({}));
        renderCard();
        expect(await status()).toHaveTextContent('正常');
        expect(screen.getByText(/最後完成：/)).toBeInTheDocument();
        expect(h.apiFetch).toHaveBeenCalledWith('/api/admin/schedule-health');
    });

    it('異常：顯示「異常」與每個問題的說明', async () => {
        h.apiFetch.mockResolvedValue(health({ status: 'alert', problems: [{ code: 'stalled', detail: '超過 30 小時沒有跑完' }, { code: 'source_x', detail: 'X 來源成功 1/10' }] }));
        renderCard();
        expect(await status()).toHaveTextContent('異常');
        expect(screen.getByText('超過 30 小時沒有跑完')).toBeInTheDocument();
        expect(screen.getByText('X 來源成功 1/10')).toBeInTheDocument();
    });

    it('還沒有任何一輪跑完：未知', async () => {
        h.apiFetch.mockResolvedValue(health({ status: 'unknown', last_finished_at: null }));
        renderCard();
        expect(await status()).toHaveTextContent('未知');
        expect(screen.getByText('還沒有任何一輪跑完')).toBeInTheDocument();
    });

    it('讀不到：未知，不是正常', async () => {
        h.apiFetch.mockRejectedValue(new Error('500'));
        renderCard();
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('未知'), { timeout: 3000 });
        expect(screen.queryByText('正常')).toBeNull();
    });
});
