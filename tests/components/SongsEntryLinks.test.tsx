// 歌回入口：首頁導覽列（開台週表之後）與手機設定頁都有連到 /songs 的連結
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { LandingPage } from '../../src/components/Pages/LandingPage';
import { MobileSettingsPage } from '../../src/components/Mobile/MobileSettingsPage';
import { useUIStore } from '../../src/store/useUIStore';
import { DISCORD_URL } from '../../src/config/links';
import i18n from '../../src/i18n/i18n';

// 真 i18n 鎖 zh-TW（jsdom 預設 en-US）
beforeAll(async () => {
    await i18n.changeLanguage('zh-TW');
});

vi.mock('../../src/store/useUIStore');
vi.mock('../../src/hooks/useEffectiveTheme', () => ({ useEffectiveTheme: () => 'light' }));
vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn() }));
vi.mock('../../src/components/SiteFooter', () => ({ SiteFooter: () => <footer /> }));
vi.mock('../../src/components/StreamSearchBox', () => ({ StreamSearchBox: () => <div /> }));
vi.mock('../../src/components/SEO', () => ({ SEO: () => null }));

const ui = { page: 'home', theme: 'light', toggleTheme: vi.fn(), openModal: vi.fn(), setPage: vi.fn() };
(useUIStore as unknown as ReturnType<typeof vi.fn>).mockImplementation((selector: (s: typeof ui) => unknown) => selector(ui));

const hrefs = (root: HTMLElement) => Array.from(root.querySelectorAll('a')).map((a) => a.getAttribute('href'));

describe('歌回入口', () => {
    it('首頁導覽列有 /songs 連結，且排在 /schedule 之後', () => {
        const { container } = render(<LandingPage />);
        const links = hrefs(container);
        const schedule = links.indexOf('/zh-TW/schedule');
        const songs = links.indexOf('/zh-TW/songs');
        expect(schedule).toBeGreaterThanOrEqual(0);
        expect(songs).toBeGreaterThan(schedule);
        const songsLink = container.querySelector('a[href="/zh-TW/songs"]');
        expect(songsLink?.textContent?.trim()).toBeTruthy();
        // 文字是翻譯過的頁面標題，不是 i18n key
        expect(songsLink?.textContent).not.toMatch(/^songs:|\.title$/);
    });

    it('手機設定頁有指向 /songs 的連結', () => {
        const { container } = render(<MobileSettingsPage />);
        expect(hrefs(container)).toContain('/zh-TW/songs');
        expect(container.querySelector('a[href="/zh-TW/songs"]')?.textContent?.trim()).toBeTruthy();
    });
});

describe('首頁導覽列', () => {
    it('平放連結與下拉群組的內部連結都在 DOM 裡（收合只是隱藏，爬蟲拿得到）', () => {
        const { container } = render(<LandingPage />);
        const nav = container.querySelector('header nav') as HTMLElement;
        const list = hrefs(nav);
        for (const href of [
            '/zh-TW/schedule', '/zh-TW/songs', '/zh-TW/instructions', '/zh-TW/faq',
            '/zh-TW/vtubers', '/zh-TW/reports/taiwan-vtuber-streaming-hours', '/zh-TW/compare', '/zh-TW/instructions/embed-schedule',
            '/zh-TW/about', '/zh-TW/about/creator', '/zh-TW/support', '/zh-TW/status', DISCORD_URL,
        ]) {
            expect(list, href).toContain(href);
        }
    });

    it('下拉群組：按鈕展開、Esc 收合', () => {
        const { container } = render(<LandingPage />);
        const nav = container.querySelector('header nav') as HTMLElement;
        const explore = within(nav).getByRole('button', { name: '探索' });
        const panel = () => document.getElementById(explore.getAttribute('aria-controls') as string) as HTMLElement;
        expect(explore).toHaveAttribute('aria-expanded', 'false');
        expect(panel()).toHaveClass('hidden');
        fireEvent.click(explore);
        expect(explore).toHaveAttribute('aria-expanded', 'true');
        expect(panel()).not.toHaveClass('hidden');
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(explore).toHaveAttribute('aria-expanded', 'false');
        expect(explore).toHaveFocus();
    });

    it('手機選單：展開才渲染，點連結後收合', async () => {
        render(<LandingPage />);
        const toggle = screen.getByRole('button', { name: '選單' });
        const navs = () => screen.getAllByRole('navigation', { name: '主要導覽' });
        expect(navs()).toHaveLength(1);
        fireEvent.click(toggle);
        await waitFor(() => expect(navs()).toHaveLength(2));
        fireEvent.click(within(navs()[1]).getByRole('link', { name: '常見問題' }));
        expect(ui.setPage).toHaveBeenCalledWith('faq');
        expect(navs()).toHaveLength(1);
    });
});
