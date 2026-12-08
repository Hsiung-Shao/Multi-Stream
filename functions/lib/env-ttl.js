// 從環境變數讀快取秒數（Cloudflare Pages → Settings → Variables and Secrets；改完要重新部署才生效）。
// 沒設、空字串、不是整數或負數＝用預設值；超過上限就用上限；0＝呼叫端關閉該層快取。

/**
 * @param {Record<string, unknown> | undefined} env
 * @param {string} name 環境變數名稱
 * @param {number} defaultSeconds 沒設或格式不對時的值
 * @param {number} maxSeconds 上限
 * @returns {number}
 */
export function ttlSecondsFromEnv(env, name, defaultSeconds, maxSeconds) {
    const raw = env?.[name];
    if (raw === undefined || raw === null) return defaultSeconds;
    const text = String(raw).trim();
    if (!/^\d+$/.test(text)) return defaultSeconds;
    return Math.min(Number(text), maxSeconds);
}
