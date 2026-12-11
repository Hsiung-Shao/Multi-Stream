// GET /api/consent-region — 這位訪客的同意視窗該由誰顯示
//
// 回應：{ cmp: boolean }
//   cmp=true：歐洲經濟區、英國、瑞士，改由 Google CMP（AdSense「隱私權與訊息」）收同意，本站橫幅不出現
//   cmp=false：其他地區（含查不到國家），維持本站橫幅
// 只有還沒有同意紀錄的訪客會呼叫，國家來自 Cloudflare 的 request.cf.country，不打外部服務、不碰資料庫。
// 依每位訪客的 IP 決定，所以不能進任何共用快取。

import { jsonResponse, handleOptions } from '../lib/cors.js';
import { isCmpRegion } from '../lib/consent-region.js';

export async function onRequestGet({ request }) {
    return jsonResponse({ cmp: isCmpRegion(request.cf?.country) }, 200, request, { 'Cache-Control': 'private, no-store' });
}

export async function onRequestOptions({ request }) {
    return handleOptions(request);
}
