/**
 * Google CMP（AdSense「隱私權與訊息」的歐洲法規訊息）與本站同意紀錄的橋接
 *
 * - 歐洲經濟區、英國、瑞士的訪客由 CMP 收同意，本站橫幅不出現；其他地區維持本站橫幅。
 *   地區由 /api/consent-region 判斷，只有還沒有同意紀錄的訪客會問。
 * - CMP 的決定寫回 cookie_consent，GA4 照舊只看這一份紀錄，不會有第二套載入或計數。
 * - CMP 每次載入頁面都會再通知一次目前的決定（tcloaded），所以只有跟現有紀錄不同才呼叫
 *   setTrackingConsent；它在接受時會補送 page_view，重複呼叫就會讓瀏覽數灌水。
 */

import { hasConsentRecord, isTrackingEnabled, setTrackingConsent } from './analytics';

/** 同意由誰收：'cmp' 表示這位訪客的決定來自 Google CMP，設定頁改用 CMP 的「管理選項」 */
const SOURCE_KEY = 'consent_source';
const REGION_TIMEOUT_MS = 4000;

export type ConsentRegion = 'cmp' | 'local';

interface TcData {
    gdprApplies?: boolean;
    eventStatus?: string;
    purpose?: { consents?: Record<string, boolean | undefined> };
}

declare global {
    interface Window {
        __tcfapi?: (command: 'addEventListener', version: number, callback: (data: TcData | null, success: boolean) => void) => void;
        googlefc?: {
            callbackQueue?: Array<Record<string, () => void>>;
            showRevocationMessage?: () => void;
        };
    }
}

/** 查不到（逾時、網路錯誤、格式不對）回 null：呼叫端這次就不問，下次進站再查 */
export async function fetchConsentRegion(): Promise<ConsentRegion | null> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REGION_TIMEOUT_MS);
    try {
        const res = await fetch('/api/consent-region', { signal: ctrl.signal, cache: 'no-store' });
        if (!res.ok) return null;
        const body: unknown = await res.json();
        const cmp = (body as { cmp?: unknown } | null)?.cmp;
        if (typeof cmp !== 'boolean') return null;
        return cmp ? 'cmp' : 'local';
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function isCmpManaged(): boolean {
    try {
        return localStorage.getItem(SOURCE_KEY) === 'cmp';
    } catch {
        return false;
    }
}

/** CMP 的決定寫回本站紀錄；跟現有紀錄相同時什麼都不做 */
export function applyCmpDecision(accepted: boolean): void {
    try {
        localStorage.setItem(SOURCE_KEY, 'cmp');
    } catch { /* 寫不進去也照樣套用這次的決定 */ }
    if (hasConsentRecord() && isTrackingEnabled() === accepted) return;
    setTrackingConsent(accepted);
}

/**
 * 處理一則 CMP 通知。GA4 的 Cookie 對應 TCF 目的 1（在裝置上儲存或讀取資訊）。
 * gdprApplies=false 表示 Google 判斷這位訪客不需要 CMP（地區判斷跟我們不同），交回本站橫幅。
 */
export function handleTcData(data: TcData | null, onNotApplicable?: () => void): void {
    if (!data) return;
    if (data.gdprApplies === false) {
        onNotApplicable?.();
        return;
    }
    if (data.gdprApplies !== true) return;
    if (data.eventStatus !== 'tcloaded' && data.eventStatus !== 'useractioncomplete') return;
    applyCmpDecision(data.purpose?.consents?.['1'] === true);
}

let listening = false;
const notApplicableHandlers = new Set<() => void>();

/**
 * 開始接收 CMP 通知（idempotent，只會註冊一次）。CMP 隨 AdSense 腳本載入，
 * 沒有發布歐洲法規訊息、或腳本被擋時，佇列不會被處理，這裡就不會有任何動作。
 */
export function startCmpSync(onNotApplicable?: () => void): void {
    if (onNotApplicable) notApplicableHandlers.add(onNotApplicable);
    if (listening || typeof window === 'undefined') return;
    listening = true;
    const fc = (window.googlefc = window.googlefc || {});
    const queue = (fc.callbackQueue = fc.callbackQueue || []);
    queue.push({
        CONSENT_DATA_READY: () => {
            window.__tcfapi?.('addEventListener', 2.2, (data, success) => {
                if (success) handleTcData(data, () => notApplicableHandlers.forEach(fn => fn()));
            });
        },
    });
}

/** 設定頁用：重新打開 CMP 的選項視窗 */
export function openCmpChoices(): void {
    window.googlefc?.showRevocationMessage?.();
}
