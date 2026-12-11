// Google CMP 與本站同意紀錄的橋接：CMP 每次載入頁面都會再通知一次目前的決定，
// 只有決定跟現有紀錄不同時才能呼叫 setTrackingConsent（它在接受時會補送 page_view，重複呼叫會灌水）。
import { describe, it, expect, vi, beforeEach } from 'vitest';

const setTrackingConsent = vi.fn((accepted: boolean) => {
    localStorage.setItem('cookie_consent', accepted ? 'accepted' : 'rejected');
});
vi.mock('../../src/utils/analytics', () => ({
    hasConsentRecord: () => localStorage.getItem('cookie_consent') !== null,
    isTrackingEnabled: () => localStorage.getItem('cookie_consent') === 'accepted',
    setTrackingConsent: (a: boolean) => setTrackingConsent(a),
}));

type Mod = typeof import('../../src/utils/cmpConsent');
async function fresh(): Promise<Mod> {
    vi.resetModules();
    return import('../../src/utils/cmpConsent');
}

const tc = (eventStatus: string, purpose1: boolean, gdprApplies = true) =>
    ({ gdprApplies, eventStatus, purpose: { consents: { '1': purpose1 } } });

describe('CMP 決定同步', () => {
    beforeEach(() => {
        localStorage.clear();
        setTrackingConsent.mockClear();
        delete window.googlefc;
        delete window.__tcfapi;
    });

    it('使用者在 CMP 按同意：寫回紀錄一次，之後每次載入的 tcloaded 都不再觸發', async () => {
        const { handleTcData, isCmpManaged } = await fresh();
        handleTcData(tc('cmpuishown', false));
        expect(setTrackingConsent).not.toHaveBeenCalled();
        handleTcData(tc('useractioncomplete', true));
        handleTcData(tc('tcloaded', true));
        handleTcData(tc('tcloaded', true));
        expect(setTrackingConsent).toHaveBeenCalledTimes(1);
        expect(setTrackingConsent).toHaveBeenCalledWith(true);
        expect(isCmpManaged()).toBe(true);
    });

    it('拒絕後從 CMP 改成同意：拒絕、同意各一次', async () => {
        const { handleTcData } = await fresh();
        handleTcData(tc('useractioncomplete', false));
        handleTcData(tc('tcloaded', false));
        handleTcData(tc('useractioncomplete', true));
        expect(setTrackingConsent.mock.calls).toEqual([[false], [true]]);
    });

    it('先前在本站橫幅已同意、CMP 也同意：不再觸發', async () => {
        localStorage.setItem('cookie_consent', 'accepted');
        const { handleTcData } = await fresh();
        handleTcData(tc('useractioncomplete', true));
        expect(setTrackingConsent).not.toHaveBeenCalled();
    });

    it('Google 判斷不適用 GDPR：交回本站橫幅，不動紀錄', async () => {
        const { handleTcData, isCmpManaged } = await fresh();
        const fallback = vi.fn();
        handleTcData(tc('tcloaded', true, false), fallback);
        expect(fallback).toHaveBeenCalledTimes(1);
        expect(setTrackingConsent).not.toHaveBeenCalled();
        expect(isCmpManaged()).toBe(false);
    });

    it('startCmpSync 重複呼叫只註冊一個監聽，CMP 就緒後把通知接上', async () => {
        const { startCmpSync } = await fresh();
        const fallback = vi.fn();
        startCmpSync();
        startCmpSync(fallback);
        const queue = window.googlefc!.callbackQueue!;
        expect(queue).toHaveLength(1);

        let listener: ((d: unknown, ok: boolean) => void) | undefined;
        window.__tcfapi = (_cmd, _v, cb) => { listener = cb as typeof listener; };
        queue[0].CONSENT_DATA_READY();
        listener!(tc('useractioncomplete', true), true);
        listener!(tc('tcloaded', true), true);
        expect(setTrackingConsent).toHaveBeenCalledTimes(1);
        listener!(tc('tcloaded', true, false), true);
        expect(fallback).toHaveBeenCalledTimes(1);
    });

    it('fetchConsentRegion：查不到或格式不對回 null', async () => {
        const { fetchConsentRegion } = await fresh();
        const spy = vi.spyOn(globalThis, 'fetch');
        spy.mockResolvedValueOnce(new Response(JSON.stringify({ cmp: true })));
        expect(await fetchConsentRegion()).toBe('cmp');
        spy.mockResolvedValueOnce(new Response(JSON.stringify({ cmp: false })));
        expect(await fetchConsentRegion()).toBe('local');
        spy.mockResolvedValueOnce(new Response('{}'));
        expect(await fetchConsentRegion()).toBeNull();
        spy.mockResolvedValueOnce(new Response('x', { status: 500 }));
        expect(await fetchConsentRegion()).toBeNull();
        spy.mockRejectedValueOnce(new TypeError('offline'));
        expect(await fetchConsentRegion()).toBeNull();
        spy.mockRestore();
    });
});
