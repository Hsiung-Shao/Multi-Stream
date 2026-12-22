// 回饋「會一起送出的資訊」：只有版本、頁面種類、畫布路數、瀏覽器、視窗與主題。
// 不含頻道名稱、聊天內容或收藏清單（頁面只記種類，個人週表頁不帶網址裡的人名）。

export interface CanvasStream { platform: string }

/** 目前頁面種類：'schedule:<slug>' → 'schedulePerson'、'instructions:<slug>' → 'instructions' */
export function feedbackPageKind(page: string): string {
    if (page.startsWith('schedule:')) return 'schedulePerson';
    return page.split(':')[0];
}

export type FeedbackPageGroup = 'home' | 'canvas' | 'schedule' | 'songs' | 'status' | 'settings' | 'instructions' | 'other';

const PAGE_GROUPS: Record<string, FeedbackPageGroup> = {
    home: 'home',
    canvas: 'canvas',
    schedule: 'schedule',
    scheduleSubmit: 'schedule',
    schedulePerson: 'schedule',
    vtubers: 'schedule',
    songs: 'songs',
    songsSubmit: 'songs',
    status: 'status',
    settings: 'settings',
    instructions: 'instructions',
};

/** 畫面與後台顯示用的分組 */
export const feedbackPageGroup = (kind: string): FeedbackPageGroup => PAGE_GROUPS[kind] ?? 'other';

const PLATFORM_ORDER = ['twitch', 'youtube', 'kick'];

/** 畫布上各平台的路數，如 'twitch:2,youtube:1'；沒有直播回 undefined */
export function canvasSummary(streams: readonly CanvasStream[]): string | undefined {
    const counts = new Map<string, number>();
    for (const { platform } of streams) {
        if (/^[a-z]{1,20}$/.test(platform)) counts.set(platform, (counts.get(platform) ?? 0) + 1);
    }
    if (!counts.size) return undefined;
    const rank = (p: string) => { const i = PLATFORM_ORDER.indexOf(p); return i < 0 ? PLATFORM_ORDER.length : i; };
    return [...counts].sort(([a], [b]) => rank(a) - rank(b)).slice(0, 6).map(([p, n]) => `${p}:${Math.min(n, 999)}`).join(',');
}

const PLATFORM_NAMES: Record<string, string> = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' };

/** 'twitch:2,youtube:1' → { total: 3, parts: ['Twitch 2', 'YouTube 1'] }；格式不對回 null */
export function parseCanvasSummary(summary: string | null | undefined): { total: number; parts: string[] } | null {
    if (!summary) return null;
    let total = 0;
    const parts: string[] = [];
    for (const piece of summary.split(',')) {
        const m = /^([a-z]+):(\d+)$/.exec(piece);
        if (!m) return null;
        total += Number(m[2]);
        parts.push(`${PLATFORM_NAMES[m[1]] ?? m[1]} ${m[2]}`);
    }
    return { total, parts };
}

const BROWSERS: Array<[string, RegExp]> = [
    ['Edge', /Edg(?:A|iOS)?\/(\d+)/],
    ['Opera', /OPR\/(\d+)/],
    ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
    ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari/],
];

const SYSTEMS: Array<[string, RegExp]> = [
    ['Windows', /Windows/],
    ['Android', /Android/],
    ['iOS', /iPhone|iPad|iPod/],
    ['macOS', /Mac OS X/],
    ['ChromeOS', /CrOS/],
    ['Linux', /Linux/],
];

/** user agent → 'Chrome 141・Windows'；認不出來回原字串 */
export function describeBrowser(userAgent: string): string {
    let browser = '';
    for (const [name, re] of BROWSERS) {
        const m = re.exec(userAgent);
        if (m) { browser = `${name} ${m[1]}`; break; }
    }
    const system = SYSTEMS.find(([, re]) => re.test(userAgent))?.[0] ?? '';
    return [browser, system].filter(Boolean).join('・') || userAgent;
}
