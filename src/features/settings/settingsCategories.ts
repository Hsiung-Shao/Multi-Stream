/** 設定的五個分類（id 供 /settings 左側導覽跳轉，也是收藏管理設定模式的分頁） */
export const SETTINGS_SECTION_IDS = ['account', 'appearance', 'playback', 'data', 'about'] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

export const SETTINGS_NAV_KEY: Record<SettingsSectionId, string> = {
    account: 'favorites:settingsPage.nav_account',
    appearance: 'favorites:settingsPage.nav_appearance',
    playback: 'favorites:settingsPage.nav_playback',
    data: 'favorites:settingsPage.nav_data',
    about: 'favorites:settingsPage.nav_about',
};

/** 匯入收藏的三種來源 */
export type ImportSource = 'twitch' | 'url' | 'file';
