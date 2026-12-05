import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { SiteFooter } from '../../src/components/SiteFooter';
import { useUIStore } from '../../src/store/useUIStore';
import { PAGE_PATHS } from '../../src/config/routes';
import { withLang } from '../../functions/lib/locale.js';
import { DISCORD_URL, GITHUB_REPO_URL } from '../../src/config/links';
import i18n from '../../src/i18n/i18n';

// 真 i18n 鎖 zh-TW(jsdom 預設 en-US),對著實際文案斷言
beforeAll(async () => {
    await i18n.changeLanguage('zh-TW');
});

vi.mock('../../src/store/useUIStore');
vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn() }));

describe('SiteFooter', () => {
    const openModal = vi.fn();
    const setPage = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        (useUIStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
            (selector: (s: { openModal: typeof openModal; setPage: typeof setPage }) => unknown) =>
                selector({ openModal, setPage }),
        );
    });

    it('links every static page with a real href (crawlable)', () => {
        render(<SiteFooter />);
        const expected: Array<[string, keyof typeof PAGE_PATHS]> = [
            ['關於我們', 'about'],
            ['使用教學', 'instructions'],
            ['常見問題', 'faq'],
            ['支持我們', 'support'],
            ['隱私權政策', 'privacy'],
            ['服務條款', 'terms'],
        ];
        for (const [label, page] of expected) {
            expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', withLang('zh-TW', PAGE_PATHS[page]));
        }
        // 文案來自其他 namespace 的項目用 href 反查
        const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
        for (const page of ['canvas', 'schedule', 'scheduleSubmit', 'vtubers', 'songs', 'songsSubmit', 'compare', 'reportStreamHours', 'status', 'creator',
            'instructions:quick-start', 'instructions:watch-multiple-twitch-streams', 'instructions:watch-multiple-youtube-streams',
            'instructions:embed-schedule', 'instructions:account'] as Array<keyof typeof PAGE_PATHS>) {
            expect(hrefs, page).toContain(withLang('zh-TW', PAGE_PATHS[page]));
        }
    });

    it('opens external links (Discord, GitHub) in a new tab with noopener', () => {
        render(<SiteFooter />);
        for (const [name, url] of [['Discord', DISCORD_URL], ['GitHub', GITHUB_REPO_URL]]) {
            const link = screen.getByRole('link', { name });
            expect(link).toHaveAttribute('href', url);
            expect(link).toHaveAttribute('target', '_blank');
            expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        }
    });

    it('groups links into 功能／教學／說明／關於 lists', () => {
        render(<SiteFooter />);
        const names = (group: string) => within(screen.getByRole('list', { name: group }))
            .getAllByRole('link').map((a) => a.textContent);
        expect(names('功能')).toEqual(['多直播畫布', '開台週表', 'VTuber 名錄', '歌回播放清單', '投稿歌回時間軸', '新增 VTuber']);
        expect(names('教學')).toEqual(['使用教學', '快速開始', '同時看多個 Twitch', '同時看多個 YouTube', '嵌入開台週表', '帳號與同步']);
        expect(names('說明')).toEqual(['常見問題', '多直播觀看工具比較', '台灣 VTuber 開台時段報告', '服務狀態', '隱私權政策', '服務條款']);
        expect(names('關於')).toEqual(['關於我們', '創建者與合作', '支持我們', 'Discord', 'GitHub']);
    });

    it('does not duplicate the global feedback FAB', () => {
        render(<SiteFooter />);
        expect(screen.queryByRole('button', { name: '意見回饋' })).toBeNull();
    });

    it('internal links use client-side routing on plain click', () => {
        render(<SiteFooter />);
        fireEvent.click(screen.getByRole('link', { name: '關於我們' }));
        expect(setPage).toHaveBeenCalledWith('about');
    });

    it('renders copyright, disclaimer and the labelled nav', () => {
        render(<SiteFooter />);
        expect(screen.getByText(/MultiStream Hub\. All rights reserved/)).toBeInTheDocument();
        expect(screen.getByText(/Twitch 或 YouTube 無官方關聯/)).toBeInTheDocument();
        expect(screen.getByRole('navigation', { name: '網站導覽' })).toBeInTheDocument();
    });
});
