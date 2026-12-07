/**
 * 每路音量（level）＝播放器實際播的音量，0～100，可以有小數。2026-12 起取代「推桿 × 總音量」：
 * 面板上的數字跟播放器上看到的一樣（用戶回報「推桿 38、播放器 11%」看不懂）。
 *
 * 總音量只是「整組一起調」的把手：拉動時所有路等比例變大變小；平常不會自己變，
 * 只有某一路被拉得比總音量還大聲時，總音量才跟著升上去。所以永遠成立：每路 ≤ 總音量。
 *
 * 舊資料（畫面、已存布局、雲端布局、備份）存的是 `volume`＝推桿值，播放音量＝volume × 總音量 ÷ 100。
 * 讀取時沒有 level 就用這個公式換算，聽起來和改版前一樣；寫入時一律寫 level、拿掉 volume。
 */

/** 存的精度：等比例縮放很多次再拉回來，比例也不會跑掉（0.4 縮到 1/20 再放大仍是 0.4） */
const STORE_PRECISION = 1e4;

export const clampLevel = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));

export const roundStoredLevel = (v: number) => Math.round(clampLevel(v) * STORE_PRECISION) / STORE_PRECISION;

/** 一路目前的實際音量；舊資料（只有 volume）用目前的總音量換算 */
export function streamLevel(stream: { level?: number; volume?: number }, master: number): number {
    if (typeof stream.level === 'number' && Number.isFinite(stream.level)) return clampLevel(stream.level);
    return roundStoredLevel(((stream.volume ?? 100) * master) / 100);
}

/** 新增一路的預設音量：不超過目前總音量，免得大家都很小聲時突然冒出一路 50% */
export function defaultNewLevel(master: number): number {
    return master > 0 ? Math.min(50, master) : 50;
}

/** 顯示：小於 1 顯示一位小數（有聲音至少 0.1，不顯示成 0 看起來像靜音），其餘取整數 */
export function formatLevel(v: number): string {
    if (!(v > 0)) return '0';
    if (v < 1) return Math.max(0.1, Math.round(v * 10) / 10).toFixed(1);
    return String(Math.round(v));
}

/** 使用者輸入的音量：小於 1 取到一位小數，其餘取整數；不是數字回 null */
export function parseLevelInput(raw: string): number | null {
    const s = raw.trim().replace('%', '');
    if (s === '') return null;
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const v = clampLevel(n);
    return v < 1 ? Math.round(v * 10) / 10 : Math.round(v);
}

/**
 * 播放器真正收到、也會讀回來的音量：Twitch、YouTube 都只到整數 %（2026-12 實測 Twitch setVolume(0.004) 讀回 0、
 * 0.125 讀回 0.13），有聲音時至少 1，免得 0.4 被 Twitch 當成 0 而沒聲音。
 * 小數仍存在 level 裡：拉高總音量時各路照比例放大，比例不會因為取整而跑掉。
 * 套用與比對「使用者有沒有在播放器裡調過」都用這個值，取整才不會被當成使用者調整。
 */
export function playerVolume(level: number): number {
    const v = clampLevel(level);
    return v > 0 ? Math.max(1, Math.round(v)) : 0;
}

/** 小於 1 的音量實際會播 1%（播放器最低 1%；面板提示用） */
export const isBelowPlayerMinimum = (level: number) => level > 0 && level < 1;

/** 轉成新格式：寫入 level、拿掉舊的 volume（舊資料用寫入當下的總音量換算） */
export function materializeLevel<T extends { level?: number; volume?: number }>(stream: T, master: number): Omit<T, 'volume'> & { level: number } {
    const { volume: _legacy, ...rest } = stream;
    return { ...rest, level: streamLevel(stream, master) };
}

/** 總音量 from → to：所有路等比例縮放（from 必須大於 0） */
export function scaleLevels(levels: readonly number[], from: number, to: number): number[] {
    if (!(from > 0) || to < 0) return [...levels];
    return levels.map(l => roundStoredLevel((l * to) / from));
}
