/**
 * Cookie 同意橫幅元件
 * 
 * GDPR 合規的 Cookie 同意橫幅，提供「接受」、「拒絕」選項。
 * 使用者的選擇會儲存在 localStorage 中，並控制 GA4 的初始化。
 */

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Cookie, X, Check, Shield } from 'lucide-react';
import { CONSENT_CHANGE_EVENT, hasConsentRecord, isTrackingEnabled, setTrackingConsent } from '../utils/analytics';
import { RouteLink } from './Navigation/RouteLink';
import { loadAdSense, onAdSenseBlocked } from '../utils/adsense';
import { fetchConsentRegion, isCmpManaged, startCmpSync } from '../utils/cmpConsent';

const BANNER_DELAY_MS = 1500;

interface CookieConsentProps {
    onConsentChange?: (accepted: boolean) => void;
}

export function CookieConsent({ onConsentChange }: CookieConsentProps) {
    const { t } = useTranslation('common');
    const [showBanner, setShowBanner] = useState(false);
    const [isAnimating, setIsAnimating] = useState(false);

    useEffect(() => {
        if (hasConsentRecord()) {
            // 已決定過：先前接受過、或決定來自 Google CMP（要讓 CMP 在，才能改選項、同步撤回），載入 AdSense
            if (isTrackingEnabled() || isCmpManaged()) loadAdSense();
            return;
        }
        // 尚未決定：先問地區。歐洲經濟區、英國、瑞士交給 Google CMP，本站橫幅不出現，避免同意兩次
        let disposed = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const startedAt = Date.now();
        const show = () => {
            if (disposed || hasConsentRecord()) return;
            setShowBanner(true);
            setIsAnimating(true);
        };
        // 橫幅還在時到設定頁選了：橫幅跟著收掉，不然之後再按會蓋掉剛選的
        const hide = () => { clearTimeout(timer); setShowBanner(false); };
        window.addEventListener(CONSENT_CHANGE_EVENT, hide);
        fetchConsentRegion().then(region => {
            if (disposed) return;
            if (region === 'local') {
                // 延遲顯示橫幅，避免干擾首次載入
                timer = setTimeout(show, Math.max(0, BANNER_DELAY_MS - (Date.now() - startedAt)));
            } else if (region === 'cmp') {
                // CMP 隨 AdSense 載入；Google 判斷不適用、或腳本被擋（CMP 不會出現）時才退回本站橫幅
                startCmpSync(show);
                onAdSenseBlocked(show);
                loadAdSense();
            }
            // null（查不到）：這次不問也不追蹤，下次進站再查
        });
        return () => { disposed = true; clearTimeout(timer); window.removeEventListener(CONSENT_CHANGE_EVENT, hide); };
    }, []);

    const handleAccept = () => {
        setIsAnimating(false);
        setTimeout(() => {
            setShowBanner(false);
            setTrackingConsent(true);
            loadAdSense();
            onConsentChange?.(true);
        }, 300);
    };

    const handleReject = () => {
        setIsAnimating(false);
        setTimeout(() => {
            setShowBanner(false);
            setTrackingConsent(false);
            onConsentChange?.(false);
        }, 300);
    };

    if (!showBanner) return null;

    return (
        <div
            className={`fixed bottom-0 left-0 right-0 z-[9999] p-2 md:p-4 transition-all duration-300 ${isAnimating ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'
                }`}
        >
            <div className="max-w-4xl mx-auto bg-gray-900/95 backdrop-blur-md border border-gray-700 rounded-xl shadow-2xl p-3 md:p-6">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-2 md:gap-4">
                    {/* 圖示和標題 */}
                    <div className="flex items-center gap-2 md:gap-3 shrink-0">
                        <div className="p-1.5 md:p-2 bg-purple-600/20 rounded-lg">
                            <Cookie className="w-5 h-5 md:w-6 md:h-6 text-purple-400" />
                        </div>
                        <div>
                            <h2 className="font-semibold text-white text-sm md:text-base">
                                {t('cookie.title', 'Cookie 使用同意')}
                            </h2>
                        </div>
                    </div>

                    {/* 說明文字 */}
                    <div className="flex-1 text-xs md:text-sm text-gray-300">
                        <p className="line-clamp-2 md:line-clamp-none">
                            {t('cookie.description', '我們使用 Cookie 和類似技術來改善您的瀏覽體驗、分析網站流量，並提供個人化內容。點擊「接受」即表示您同意我們使用這些技術。')}
                        </p>
                        <RouteLink
                            to="privacy"
                            className="text-purple-400 hover:text-purple-300 underline text-xs mt-1 inline-block"
                        >
                            {t('cookie.privacyLink', '查看隱私權政策')}
                        </RouteLink>
                    </div>

                    {/* 按鈕 */}
                    <div className="flex gap-2 md:gap-3 shrink-0 w-full md:w-auto">
                        <button
                            onClick={handleReject}
                            className="flex-1 md:flex-none px-3 py-1.5 text-sm md:px-4 md:py-2 md:text-base bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                            <X className="w-4 h-4" />
                            <span>{t('cookie.reject', '拒絕')}</span>
                        </button>
                        <button
                            onClick={handleAccept}
                            className="flex-1 md:flex-none px-3 py-1.5 text-sm md:px-4 md:py-2 md:text-base bg-purple-600 hover:bg-purple-500 text-white rounded-lg transition-colors flex items-center justify-center gap-2"
                        >
                            <Check className="w-4 h-4" />
                            <span>{t('cookie.accept', '接受')}</span>
                        </button>
                    </div>
                </div>

                {/* 隱私權圖示 */}
                <div className="hidden md:flex items-center gap-2 mt-3 pt-3 border-t border-gray-700/50">
                    <Shield className="w-3 h-3 text-gray-400" />
                    <span className="text-xs text-gray-400">
                        {t('cookie.privacyNote', '您的隱私對我們很重要。您可以隨時在設定中變更您的選擇。')}
                    </span>
                </div>
            </div>
        </div>
    );
}

export default CookieConsent;
