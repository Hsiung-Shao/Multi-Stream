// 信箱連結：預渲染輸出 <span>（不給爬蟲沒有 href 的 <a>，也不露出信箱），掛上後才變成 mailto 連結
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { EmailLink } from '../../src/components/EmailLink';

afterEach(cleanup);

describe('EmailLink', () => {
    it('預渲染：輸出 span、不含信箱與 <a>', () => {
        const html = renderToString(<EmailLink address="me@example.com" className="x" />);
        expect(html).toBe('<span class="x">Email</span>');
    });

    it('預渲染：有 children 就顯示 children', () => {
        const html = renderToString(<EmailLink address="me@example.com">聯絡我</EmailLink>);
        expect(html).not.toContain('<a');
        expect(html).not.toContain('me@example.com');
        expect(html).toContain('聯絡我');
    });

    it('掛上後：mailto 連結帶主旨，文字是信箱本身', () => {
        render(<EmailLink address="me@example.com" subject="合作 洽詢" />);
        const link = screen.getByRole('link');
        expect(link.getAttribute('href')).toBe(`mailto:me@example.com?subject=${encodeURIComponent('合作 洽詢')}`);
        expect(link.textContent).toBe('me@example.com');
    });
});
