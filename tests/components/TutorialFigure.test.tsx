// 教學截圖點圖放大：鍵盤開啟、Esc 關閉後焦點回到原圖、原尺寸切換、預渲染（renderToString）不碰瀏覽器 API
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { TutorialFigure } from '../../src/components/Tutorial/TutorialFigure';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => (o?.alt ? `${key}:${o.alt}` : key) }),
}));

// Radix ScrollArea 在 jsdom 需要 ResizeObserver
class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver ??= RO;

afterEach(cleanup);

const props = { src: '/docs/tutorial/a.webp', alt: '示意圖', caption: '圖說', w: 1440, h: 900 };

describe('TutorialFigure', () => {
    it('預渲染輸出原圖、寬高與圖說，彈窗內容不在 HTML 裡', () => {
        const html = renderToString(<TutorialFigure {...props} />);
        expect(html).toContain('src="/docs/tutorial/a.webp"');
        expect(html).toContain('width="1440"');
        expect(html).toContain('height="900"');
        expect(html).toContain('圖說');
        expect(html).not.toContain('lightbox.hint');
    });

    it('按鈕開啟彈窗；Esc 關閉後焦點回到原圖按鈕', async () => {
        render(<TutorialFigure {...props} />);
        const trigger = screen.getByRole('button', { name: 'lightbox.open:示意圖' });
        trigger.focus();
        fireEvent.click(trigger);
        const dialog = await screen.findByRole('dialog');
        expect(dialog).toHaveTextContent('圖說');
        fireEvent.keyDown(dialog, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(document.activeElement).toBe(trigger);
    });

    it('「原尺寸」切成實際像素並可切回；重新開啟從符合視窗開始', async () => {
        render(<TutorialFigure {...props} />);
        fireEvent.click(screen.getByRole('button', { name: 'lightbox.open:示意圖' }));
        const dialog = await screen.findByRole('dialog');
        const toggle = screen.getByRole('button', { name: 'lightbox.actual' });
        expect(toggle).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(toggle);
        const big = dialog.querySelector('img')!;
        expect(big.style.width).toBe('1440px');
        expect(screen.getByRole('button', { name: 'lightbox.fit' })).toHaveAttribute('aria-pressed', 'true');
        // 點圖也能切回
        fireEvent.click(big);
        expect(dialog.querySelector('img')!.style.width).toBe('');
        fireEvent.click(screen.getByRole('button', { name: 'lightbox.actual' }));
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        fireEvent.click(screen.getByRole('button', { name: 'lightbox.open:示意圖' }));
        expect(await screen.findByRole('button', { name: 'lightbox.actual' })).toHaveAttribute('aria-pressed', 'false');
    });
});
