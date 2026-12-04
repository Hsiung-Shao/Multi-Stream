// 首頁直連兩篇多視窗教學（SEO 內鏈）：href 要跟著語言走，錨點文字要是翻譯過的內容
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { LandingPage } from '../../src/components/Pages/LandingPage';
import { useUIStore } from '../../src/store/useUIStore';
import i18n from '../../src/i18n/i18n';

vi.mock('../../src/store/useUIStore');
vi.mock('../../src/hooks/useEffectiveTheme', () => ({ useEffectiveTheme: () => 'light' }));
vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn() }));
vi.mock('../../src/components/SiteFooter', () => ({ SiteFooter: () => <footer /> }));
vi.mock('../../src/components/StreamSearchBox', () => ({ StreamSearchBox: () => <div /> }));
vi.mock('../../src/components/SEO', () => ({ SEO: () => null }));

const ui = { theme: 'light', toggleTheme: vi.fn(), openModal: vi.fn(), setPage: vi.fn() };
(useUIStore as unknown as ReturnType<typeof vi.fn>).mockImplementation((selector: (s: typeof ui) => unknown) => selector(ui));

describe('首頁的多視窗教學連結', () => {
    it.each([
        ['zh-TW', '/zh-TW'],
        ['en', ''],
    ])('%s：兩篇教學各有一條真實連結', async (lang, prefix) => {
        await i18n.changeLanguage(lang);
        const { container, unmount } = render(<LandingPage />);
        for (const slug of ['watch-multiple-twitch-streams', 'watch-multiple-youtube-streams']) {
            const links = container.querySelectorAll(`a[href="${prefix}/instructions/${slug}"]`);
            expect(links).toHaveLength(1);
            const text = links[0].textContent?.trim();
            expect(text).toBeTruthy();
            expect(text).not.toMatch(/^landing\./);
        }
        unmount();
    });
});
