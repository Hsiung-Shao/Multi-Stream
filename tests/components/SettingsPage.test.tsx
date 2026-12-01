// 設定頁：五個區塊與錨點導覽、備份還原入口、彈窗/整頁兩種版型（只依介面規格撰寫）
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../src/i18n/i18n';

// 帳號區塊會經 getSupabase 連網，換成未登入的假 client
const { getSupabase } = vi.hoisted(() => {
    const client = {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
        rpc: vi.fn(() => ({ abortSignal: async () => ({ data: [], error: null }) })),
    };
    return { getSupabase: vi.fn(async () => client) };
});
vi.mock('../../src/lib/supabase', () => ({ getSupabase }));

import { SettingsPage } from '../../src/components/Pages/SettingsPage';
import { SettingsSections } from '../../src/features/settings/SettingsSections';

const SECTIONS = [
    { id: 'account', label: '帳號' },
    { id: 'appearance', label: '外觀' },
    { id: 'playback', label: '播放' },
    { id: 'data', label: '資料與備份' },
    { id: 'about', label: '關於' },
];

const fav = (id: string) => ({
    id, url: `https://twitch.tv/${id}`, name: `name-${id}`, platform: 'twitch', channelId: id,
    videoId: null, categoryId: null, tagIds: [], addedAt: '2026-01-01T00:00:00.000Z',
});

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => { localStorage.clear(); });

describe('SettingsPage', () => {
    it('S3 五個區塊 id 都存在，導覽連結的 href 與文字依序為 帳號/外觀/播放/資料與備份/關於', () => {
        const { container } = render(<SettingsPage />);
        for (const s of SECTIONS) expect(container.querySelector(`#${s.id}`), `缺少 #${s.id}`).toBeTruthy();

        const navLinks = screen.getAllByRole('link').filter(a => (a.getAttribute('href') ?? '').startsWith('#'));
        expect(navLinks.map(a => a.getAttribute('href'))).toEqual(SECTIONS.map(s => `#${s.id}`));
        expect(navLinks.map(a => a.textContent?.trim())).toEqual(SECTIONS.map(s => s.label));
    });

    it('S4 本機有換帳號前的備份時，設定頁看得到「併入目前收藏」按鈕', async () => {
        localStorage.setItem('backup_cloud_switch_1700000000000', JSON.stringify({ favorites: [fav('X')], categories: [], tags: [] }));
        render(<SettingsPage />);
        expect(await screen.findByRole('button', { name: /併入目前收藏/ })).toBeTruthy();
    });

    it('S4 沒有備份時不會出現「併入目前收藏」按鈕', () => {
        render(<SettingsPage />);
        expect(screen.queryByRole('button', { name: /併入目前收藏/ })).toBeNull();
    });
});

describe('SettingsSections 版型', () => {
    it('S5 modal 版有「在獨立頁面開啟」連結且 href 結尾是 /settings，並有帳號區塊', () => {
        const { container } = render(<SettingsSections variant="modal" />);
        const link = screen.getByRole('link', { name: /在獨立頁面開啟/ });
        expect(link.getAttribute('href')).toMatch(/\/settings$/);
        expect(container.querySelector('#account')).toBeTruthy();
    });

    it('S5 page 版沒有「在獨立頁面開啟」連結，但一樣有帳號區塊', () => {
        const { container } = render(<SettingsSections variant="page" />);
        expect(screen.queryByRole('link', { name: /在獨立頁面開啟/ })).toBeNull();
        expect(container.querySelector('#account')).toBeTruthy();
    });
});
