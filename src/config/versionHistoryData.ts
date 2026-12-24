export interface VersionData {
    version: string;
    dateKey: string;
    changeKeys: string[];
}

export const versionHistoryData: VersionData[] = [
    {
        version: 'v4.1.0',
        dateKey: 'versionHistory:v4.1.0.date',
        changeKeys: [
            'versionHistory:v4.1.0.kick',
            'versionHistory:v4.1.0.kickLimits',
            'versionHistory:v4.1.0.link',
            'versionHistory:v4.1.0.help',
            'versionHistory:v4.1.0.platform',
            'versionHistory:v4.1.0.groups',
            'versionHistory:v4.1.0.docs',
        ],
    },
    {
        version: 'v4.0.0',
        dateKey: 'versionHistory:v4.0.0.date',
        changeKeys: [
            'versionHistory:v4.0.0.account',
            'versionHistory:v4.0.0.twoFactor',
            'versionHistory:v4.0.0.login',
            'versionHistory:v4.0.0.room',
            'versionHistory:v4.0.0.chat',
            'versionHistory:v4.0.0.media',
            'versionHistory:v4.0.0.panels',
            'versionHistory:v4.0.0.layouts',
            'versionHistory:v4.0.0.settings',
            'versionHistory:v4.0.0.dialogs',
            'versionHistory:v4.0.0.backup',
            'versionHistory:v4.0.0.feedback',
            'versionHistory:v4.0.0.songs',
            'versionHistory:v4.0.0.site',
            'versionHistory:v4.0.0.fixes',
            'versionHistory:v4.0.0.docs',
        ],
    },
    {
        version: 'v3.9.0',
        dateKey: 'versionHistory:v3.9.0.date',
        changeKeys: [
            'versionHistory:v3.9.0.songs',
            'versionHistory:v3.9.0.playlists',
            'versionHistory:v3.9.0.submit',
            'versionHistory:v3.9.0.schedule',
            'versionHistory:v3.9.0.privacy',
        ],
    },
    {
        version: 'v3.8.0',
        dateKey: 'versionHistory:v3.8.0.date',
        changeKeys: [
            'versionHistory:v3.8.0.communitySchedule',
            'versionHistory:v3.8.0.submitSchedule',
        ],
    },
    {
        version: 'v3.7.0',
        dateKey: 'versionHistory:v3.7.0.date',
        changeKeys: [
            'versionHistory:v3.7.0.guides',
            'versionHistory:v3.7.0.clearData',
            'versionHistory:v3.7.0.backup',
            'versionHistory:v3.7.0.hotkeys',
            'versionHistory:v3.7.0.favorites',
            'versionHistory:v3.7.0.languages',
            'versionHistory:v3.7.0.privacy',
            'versionHistory:v3.7.0.schedule',
        ],
    },
    {
        version: 'v3.6.1',
        dateKey: 'versionHistory:v3.6.1.date',
        changeKeys: [
            'versionHistory:v3.6.1.addInfo',
        ],
    },
    {
        version: 'v3.6.0',
        dateKey: 'versionHistory:v3.6.0.date',
        changeKeys: [
            'versionHistory:v3.6.0.schedule',
            'versionHistory:v3.6.0.personPage',
            'versionHistory:v3.6.0.contribute',
            'versionHistory:v3.6.0.favoritesRefresh',
            'versionHistory:v3.6.0.keepFilters',
        ],
    },
    {
        version: 'v3.5.0',
        dateKey: 'versionHistory:v3.5.0.date',
        changeKeys: [
            'versionHistory:v3.5.0.sharedChat',
            'versionHistory:v3.5.0.fillLayout',
            'versionHistory:v3.5.0.toolbar',
            'versionHistory:v3.5.0.tour',
            'versionHistory:v3.5.0.search',
            'versionHistory:v3.5.0.favorites',
            'versionHistory:v3.5.0.emptyWindow',
            'versionHistory:v3.5.0.perf',
            'versionHistory:v3.5.0.liveStatus',
            'versionHistory:v3.5.0.fixes',
            'versionHistory:v3.5.0.keepData',
        ],
    },
    {
        version: 'v3.4.0',
        dateKey: 'versionHistory:v3.4.0.date',
        changeKeys: [
            'versionHistory:v3.4.0.layoutResize',
            'versionHistory:v3.4.0.layoutAutoFill',
            'versionHistory:v3.4.0.layoutCloseFill',
            'versionHistory:v3.4.0.chatPopout',
            'versionHistory:v3.4.0.mobileVolume',
            'versionHistory:v3.4.0.closeWindowLayoutFix',
        ],
    },
    {
        version: 'v3.3.1',
        dateKey: 'versionHistory:v3.3.1.date',
        changeKeys: [
            'versionHistory:v3.3.1.chatToolbarNoOverlay',
        ],
    },
    {
        version: 'v3.3.0',
        dateKey: 'versionHistory:v3.3.0.date',
        changeKeys: [
            'versionHistory:v3.3.0.dynamicIslandEdgeDock',
        ],
    },
    {
        version: 'v3.2.0',
        dateKey: 'versionHistory:v3.2.0.date',
        changeKeys: [
            'versionHistory:v3.2.0.youtubeChannelSearch',
            'versionHistory:v3.2.0.dynamicIslandUx',
        ],
    },
    {
        version: 'v3.1.2',
        dateKey: 'versionHistory:v3.1.2.date',
        changeKeys: [
            'versionHistory:v3.1.2.favoritesNaming',
        ],
    },
    {
        version: 'v3.1.1',
        dateKey: 'versionHistory:v3.1.1.date',
        changeKeys: [
            'versionHistory:v3.1.1.favoritesNameFix',
            'versionHistory:v3.1.1.favoritesLoadFix',
            'versionHistory:v3.1.1.favoritesLiveCheck',
            'versionHistory:v3.1.1.i18nFix',
        ],
    },
    {
        version: 'v3.1.0',
        dateKey: 'versionHistory:v3.1.0.date',
        changeKeys: [
            'versionHistory:v3.1.0.announcements',
            'versionHistory:v3.1.0.sessionRestore',
            'versionHistory:v3.1.0.feedback',
            'versionHistory:v3.1.0.tutorial',
            'versionHistory:v3.1.0.faq',
            'versionHistory:v3.1.0.favoritesAbout',
            'versionHistory:v3.1.0.favoritesTag',
            'versionHistory:v3.1.0.muteToggle',
            'versionHistory:v3.1.0.pageRedesign',
            'versionHistory:v3.1.0.perf',
            'versionHistory:v3.1.0.youtubeCache',
            'versionHistory:v3.1.0.fixes',
        ],
    },
    {
        version: 'v3.0.5',
        dateKey: 'versionHistory:v3.0.5.date',
        changeKeys: [
            'versionHistory:v3.0.5.change1',
        ],
    },
    {
        version: 'v3.0.4',
        dateKey: 'versionHistory:v3.0.4.date',
        changeKeys: [
            'versionHistory:v3.0.4.change1',
        ],
    },
    {
        version: 'v3.0.3',
        dateKey: 'versionHistory:v3.0.3.date',
        changeKeys: [
            'versionHistory:v3.0.3.change1',
        ],
    },
    {
        version: 'v3.0.2',
        dateKey: 'versionHistory:v3.0.2.date',
        changeKeys: [
            'versionHistory:v3.0.2.change1',
        ],
    },
    {
        version: 'v3.0.1',
        dateKey: 'versionHistory:v3.0.1.date',
        changeKeys: [
            'versionHistory:v3.0.1.change1',
            'versionHistory:v3.0.1.change2',
        ],
    },
    {
        version: 'v3.0.0',
        dateKey: 'versionHistory:v3.0.0.date',
        changeKeys: [
            'versionHistory:v3.0.0.landing',
            'versionHistory:v3.0.0.canvas',
            'versionHistory:v3.0.0.dynamicIsland',
            'versionHistory:v3.0.0.favorites',
            'versionHistory:v3.0.0.redesign',
            'versionHistory:v3.0.0.faq',
        ],
    },
    {
        version: 'v2.3.0',
        dateKey: 'versionHistory:v2.3.0.date',
        changeKeys: [
            'versionHistory:v2.3.0.change1',
            'versionHistory:v2.3.0.change2',
            'versionHistory:v2.3.0.change3',
        ],
    },
    {
        version: 'v2.2.1',
        dateKey: 'versionHistory:v2.2.1.date',
        changeKeys: [
            'versionHistory:v2.2.1.change1',
            'versionHistory:v2.2.1.change2',
        ],
    },
    {
        version: 'v2.2.0',
        dateKey: 'versionHistory:v2.2.0.date',
        changeKeys: [
            'versionHistory:v2.2.0.change1',
            'versionHistory:v2.2.0.change2',
            'versionHistory:v2.2.0.change3',
            'versionHistory:v2.2.0.change4',
        ],
    },
    {
        version: 'v2.1.0',
        dateKey: 'versionHistory:v2.1.0.date',
        changeKeys: [
            'versionHistory:v2.1.0.change1',
            'versionHistory:v2.1.0.change2',
        ],
    },
    {
        version: 'v2.0.2',
        dateKey: 'versionHistory:v2.0.2.date',
        changeKeys: [
            'versionHistory:v2.0.2.change1',
            'versionHistory:v2.0.2.change2',
            'versionHistory:v2.0.2.change3',
        ],
    },
    {
        version: 'v2.0.1',
        dateKey: 'versionHistory:v2.0.1.date',
        changeKeys: [
            'versionHistory:v2.0.1.change1',
            'versionHistory:v2.0.1.change2',
            'versionHistory:v2.0.1.change3',
            'versionHistory:v2.0.1.change4',
        ],
    },
    {
        version: 'v2.0.0',
        dateKey: 'versionHistory:v2.0.0.date',
        changeKeys: [
            'versionHistory:v2.0.0.change1',
            'versionHistory:v2.0.0.change2',
            'versionHistory:v2.0.0.change3',
            'versionHistory:v2.0.0.change4',
        ],
    },
    {
        version: 'v1.7.1',
        dateKey: 'versionHistory:v1.7.1.date',
        changeKeys: [
            'versionHistory:v1.7.1.change1',
            'versionHistory:v1.7.1.change2',
        ],
    },
    {
        version: 'v1.7.0',
        dateKey: 'versionHistory:v1.7.0.date',
        changeKeys: [
            'versionHistory:v1.7.0.change1',
            'versionHistory:v1.7.0.change2',
            'versionHistory:v1.7.0.change3',
            'versionHistory:v1.7.0.change4',
            'versionHistory:v1.7.0.change5',
            'versionHistory:v1.7.0.change6',
            'versionHistory:v1.7.0.change7',
            'versionHistory:v1.7.0.change8',
            'versionHistory:v1.7.0.change9',
        ],
    },
    {
        version: 'v1.6.2',
        dateKey: 'versionHistory:v1.6.2.date',
        changeKeys: [
            'versionHistory:v1.6.2.change1',
            'versionHistory:v1.6.2.change2',
            'versionHistory:v1.6.2.change3',
        ],
    },
    {
        version: 'v1.6.1',
        dateKey: 'versionHistory:v1.6.1.date',
        changeKeys: [
            'versionHistory:v1.6.1.change1',
            'versionHistory:v1.6.1.change2',
            'versionHistory:v1.6.1.change3',
            'versionHistory:v1.6.1.change4',
        ],
    },
    {
        version: 'v1.6.0',
        dateKey: 'versionHistory:v1.6.0.date',
        changeKeys: [
            'versionHistory:v1.6.0.change1',
            'versionHistory:v1.6.0.change2',
            'versionHistory:v1.6.0.change3',
            'versionHistory:v1.6.0.change4',
            'versionHistory:v1.6.0.change5',
        ],
    },
    {
        version: 'v1.5.0',
        dateKey: 'versionHistory:v1.5.0.date',
        changeKeys: [
            'versionHistory:v1.5.0.change1',
            'versionHistory:v1.5.0.change2',
            'versionHistory:v1.5.0.change3',
            'versionHistory:v1.5.0.change4',
            'versionHistory:v1.5.0.change5',
        ],
    },
    {
        version: 'v1.4.1',
        dateKey: 'versionHistory:v1.4.1.date',
        changeKeys: [
            'versionHistory:v1.4.1.change1',
            'versionHistory:v1.4.1.change2',
        ],
    },
    {
        version: 'v1.3.0',
        dateKey: 'versionHistory:v1.3.0.date',
        changeKeys: [
            'versionHistory:v1.3.0.change1',
            'versionHistory:v1.3.0.change2',
            'versionHistory:v1.3.0.change3',
            'versionHistory:v1.3.0.change4',
            'versionHistory:v1.3.0.change5',
        ],
    },
    {
        version: 'v1.2.0',
        dateKey: 'versionHistory:v1.2.0.date',
        changeKeys: [
            'versionHistory:v1.2.0.change1',
            'versionHistory:v1.2.0.change2',
            'versionHistory:v1.2.0.change3',
            'versionHistory:v1.2.0.change4',
            'versionHistory:v1.2.0.change5',
            'versionHistory:v1.2.0.change6',
            'versionHistory:v1.2.0.change7',
            'versionHistory:v1.2.0.change8',
        ],
    },
    {
        version: 'v1.1.0',
        dateKey: 'versionHistory:v1.1.0.date',
        changeKeys: [
            'versionHistory:v1.1.0.change1',
            'versionHistory:v1.1.0.change2',
            'versionHistory:v1.1.0.change3',
            'versionHistory:v1.1.0.change4',
        ],
    },
    {
        version: 'v1.0.0',
        dateKey: 'versionHistory:v1.0.0.date',
        changeKeys: [
            'versionHistory:v1.0.0.change1',
            'versionHistory:v1.0.0.change2',
            'versionHistory:v1.0.0.change3',
            'versionHistory:v1.0.0.change4',
            'versionHistory:v1.0.0.change5',
            'versionHistory:v1.0.0.change6',
        ],
    },
];
