// Cookie 橫幅與 Google CMP 分工：同一位訪客只會被問一次。
//   歐洲三區（cmp）→ 載入 AdSense（帶 CMP），本站橫幅不出現；Google 判斷不適用或腳本被擋才退回本站橫幅
//   其他地區（local）→ 本站橫幅
//   查不到地區 → 這次都不問
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';

const loadAdSense = vi.fn();
let blockedHandler: (() => void) | null = null;
vi.mock('../../src/utils/adsense', () => ({
    loadAdSense: () => loadAdSense(),
    onAdSenseBlocked: (fn: () => void) => { blockedHandler = fn; },
}));

let region: 'cmp' | 'local' | null = 'local';
let notApplicable: (() => void) | null = null;
vi.mock('../../src/utils/cmpConsent', () => ({
    fetchConsentRegion: () => Promise.resolve(region),
    isCmpManaged: () => localStorage.getItem('consent_source') === 'cmp',
    startCmpSync: (fn?: () => void) => { if (fn) notApplicable = fn; },
}));

vi.mock('../../src/components/Navigation/RouteLink', () => ({
    RouteLink: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import { CookieConsent } from '../../src/components/CookieConsent';

async function mount() {
    const view = render(<CookieConsent />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { vi.advanceTimersByTime(2000); });
    return view;
}
const bannerShown = (c: HTMLElement) => c.querySelectorAll('button').length > 0;

describe('CookieConsent 與 Google CMP 分工', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        localStorage.clear();
        loadAdSense.mockClear();
        blockedHandler = null;
        notApplicable = null;
    });
    afterEach(() => vi.useRealTimers());

    it('其他地區：顯示本站橫幅，不載入 AdSense', async () => {
        region = 'local';
        const { container } = await mount();
        expect(bannerShown(container)).toBe(true);
        expect(loadAdSense).not.toHaveBeenCalled();
    });

    it('歐洲三區：只載入 CMP，本站橫幅不出現', async () => {
        region = 'cmp';
        const { container } = await mount();
        expect(loadAdSense).toHaveBeenCalledTimes(1);
        expect(bannerShown(container)).toBe(false);
    });

    it('歐洲三區但 Google 判斷不適用：退回本站橫幅', async () => {
        region = 'cmp';
        const { container } = await mount();
        await act(async () => { notApplicable!(); });
        expect(bannerShown(container)).toBe(true);
    });

    it('歐洲三區但 AdSense 被擋（CMP 不會出現）：退回本站橫幅', async () => {
        region = 'cmp';
        const { container } = await mount();
        await act(async () => { blockedHandler!(); });
        expect(bannerShown(container)).toBe(true);
    });

    it('CMP 已經做了決定之後才收到不適用通知：不再跳本站橫幅', async () => {
        region = 'cmp';
        const { container } = await mount();
        localStorage.setItem('cookie_consent', 'accepted');
        await act(async () => { notApplicable!(); });
        expect(bannerShown(container)).toBe(false);
    });

    it('查不到地區：這次不問也不載入', async () => {
        region = null;
        const { container } = await mount();
        expect(bannerShown(container)).toBe(false);
        expect(loadAdSense).not.toHaveBeenCalled();
    });

    it('決定來自 CMP 的回訪者：載入 AdSense 讓 CMP 在，即使拒絕過', async () => {
        localStorage.setItem('cookie_consent', 'rejected');
        localStorage.setItem('consent_source', 'cmp');
        const { container } = await mount();
        expect(loadAdSense).toHaveBeenCalledTimes(1);
        expect(bannerShown(container)).toBe(false);
    });

    it('本站橫幅拒絕過的回訪者：不載入 AdSense', async () => {
        localStorage.setItem('cookie_consent', 'rejected');
        await mount();
        expect(loadAdSense).not.toHaveBeenCalled();
    });
});
