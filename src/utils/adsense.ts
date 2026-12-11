/**
 * Google AdSense 載入器
 *
 * 設計原則（與 GA4 的同意機制一致）：
 * - AdSense 腳本會設定第三方 cookie，因此只在使用者「接受 Cookie」後才注入，
 *   而非在 index.html 無條件載入（歐洲三區例外，見最後一點）。
 * - 未同意時（含 Lighthouse 等首次造訪）不載入 → 不設第三方 cookie、不拖累首屏效能。
 * - idempotent：重複呼叫只會注入一次。
 * - 歐洲經濟區、英國、瑞士的訪客沒有本站橫幅：AdSense 腳本帶著 Google CMP 收同意，
 *   載入時就開始接收 CMP 的決定（見 cmpConsent.ts）。
 */

import { startCmpSync } from './cmpConsent';

const ADSENSE_CLIENT = 'ca-pub-8415424787944153';
let injected = false;
let blocked = false;
const blockedHandlers = new Set<() => void>();

/** 腳本載入失敗（多半是廣告阻擋器）時呼叫；已經失敗過就立刻呼叫 */
export const onAdSenseBlocked = (handler: () => void): void => {
  if (blocked) handler();
  else blockedHandlers.add(handler);
};

export const loadAdSense = (): void => {
  if (injected || typeof document === 'undefined') return;
  startCmpSync();

  // 若頁面上已存在 AdSense 腳本（理論上不會，但保險）則視為已注入
  if (document.querySelector('script[src*="adsbygoogle.js"]')) {
    injected = true;
    return;
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
  script.crossOrigin = 'anonymous';
  script.onerror = () => {
    blocked = true;
    blockedHandlers.forEach(fn => fn());
    blockedHandlers.clear();
  };
  document.head.appendChild(script);
  injected = true;
};
