/** 畫布上能播放的直播平台。搜尋、收藏、週表只有 Twitch 與 YouTube，各自有自己的型別 */
export type StreamPlatform = 'twitch' | 'youtube' | 'kick';

/** kick.com 第一段路徑是站內功能頁、不是頻道 */
export const KICK_RESERVED: ReadonlySet<string> = new Set([
  'browse', 'categories', 'category', 'clips', 'following', 'search', 'video', 'videos',
  'dashboard', 'popout', 'settings', 'login', 'signup', 'auth', 'subscriptions', 'transactions',
  'terms-of-service', 'privacy-policy', 'community-guidelines',
]);

interface PlatformStyle {
    name: string;
    /** 聊天室分頁、選單與手機版的標示色 */
    brand: string;
    /** 媒體控制深灰底上用的淺一階 */
    soft: string;
    /** 布局縮圖：聊天格上緣色線、直播格的框與底色 */
    stripe: string;
    thumbCell: string;
}

/** 標示旁一律有頻道名稱，不只靠顏色分辨。順序即多平台並列時的順序 */
export const PLATFORM_STYLE: Record<StreamPlatform, PlatformStyle> = {
    twitch: { name: 'Twitch', brand: '#9146FF', soft: '#a78bfa', stripe: '#be8cff', thumbCell: 'border-purple-300/70 bg-purple-500/30' },
    youtube: { name: 'YouTube', brand: '#FF0000', soft: '#f2555a', stripe: '#ff6e6e', thumbCell: 'border-red-400/75 bg-red-500/25' },
    kick: { name: 'Kick', brand: '#53FC18', soft: '#53FC18', stripe: '#53FC18', thumbCell: 'border-[#53FC18]/75 bg-[#53FC18]/25' },
};

export const STREAM_PLATFORMS = Object.keys(PLATFORM_STYLE) as StreamPlatform[];

/** 平台字串可能來自舊資料或查不到串流：認不得回 undefined，由呼叫端給灰色 */
export const platformStyle = (platform: string | undefined): PlatformStyle | undefined =>
    PLATFORM_STYLE[platform as StreamPlatform];
