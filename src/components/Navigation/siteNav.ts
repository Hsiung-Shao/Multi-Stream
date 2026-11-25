// 非畫布頁的導覽列（StaticPageHeader）與頁尾（SiteFooter）共用的連結清單。
// 新頁面要出現在導覽裡，加在這裡即可。

import type { RoutePage } from '../../config/routes';
import { guidePage, isGuidePage } from '../../config/guides';
import { isSchedulePersonPage } from '../../config/schedulePerson';
import { DISCORD_URL, GITHUB_REPO_URL } from '../../config/links';
import type { PageType } from '../../store/useUIStore';

/** 站內連結用 to（走 RouteLink，自動帶語言前綴）；外部連結用 href，label 是不翻譯的專有名詞 */
export type NavItem = { to: RoutePage; labelKey: string } | { href: string; label: string };

export interface NavGroupDef {
    id: string;
    titleKey: string;
    items: NavItem[];
}

export const navItemId = (item: NavItem): string => ('to' in item ? item.to : item.label.toLowerCase());

const page = (to: RoutePage, labelKey: string): NavItem => ({ to, labelKey });

const L = {
    canvas: page('canvas', 'common:landing.footer.canvas'),
    schedule: page('schedule', 'schedule:title'),
    scheduleSubmit: page('scheduleSubmit', 'schedule:contribute.title'),
    vtubers: page('vtubers', 'schedule:person.breadcrumb.directory'),
    songs: page('songs', 'songs:title'),
    songsSubmit: page('songsSubmit', 'songs:catalog.submitLink'),
    instructions: page('instructions', 'common:landing.footer.tutorial'),
    quickStart: page(guidePage('quick-start'), 'common:landing.footer.guide.quickStart'),
    guideTwitch: page(guidePage('watch-multiple-twitch-streams'), 'common:landing.footer.guide.twitch'),
    guideYoutube: page(guidePage('watch-multiple-youtube-streams'), 'common:landing.footer.guide.youtube'),
    guideEmbed: page(guidePage('embed-schedule'), 'common:landing.footer.guide.embed'),
    guideAccount: page(guidePage('account'), 'common:landing.footer.guide.account'),
    faq: page('faq', 'common:landing.footer.faq'),
    compare: page('compare', 'compare:title'),
    report: page('reports', 'reports:title'),
    status: page('status', 'status:title'),
    privacy: page('privacy', 'common:landing.footer.privacy'),
    terms: page('terms', 'common:landing.footer.terms'),
    about: page('about', 'common:landing.footer.about'),
    creator: page('creator', 'common:landing.footer.creator'),
    support: page('support', 'common:landing.footer.support'),
    discord: { href: DISCORD_URL, label: 'Discord' },
    github: { href: GITHUB_REPO_URL, label: 'GitHub' },
} satisfies Record<string, NavItem>;

/** 導覽列平放的連結 */
export const HEADER_PRIMARY: NavItem[] = [L.schedule, L.songs, L.instructions, L.faq];

/** 導覽列的下拉群組 */
export const HEADER_GROUPS: NavGroupDef[] = [
    { id: 'explore', titleKey: 'common:landing.footer.group.explore', items: [L.vtubers, L.report, L.compare, L.guideEmbed] },
    { id: 'about', titleKey: 'common:landing.footer.group.about', items: [L.about, L.creator, L.support, L.status, L.discord, L.github] },
];

export const FOOTER_GROUPS: NavGroupDef[] = [
    { id: 'use', titleKey: 'common:landing.footer.group.use', items: [L.canvas, L.schedule, L.vtubers, L.songs, L.songsSubmit, L.scheduleSubmit] },
    { id: 'guides', titleKey: 'common:landing.footer.group.guides', items: [L.instructions, L.quickStart, L.guideTwitch, L.guideYoutube, L.guideEmbed, L.guideAccount] },
    { id: 'help', titleKey: 'common:landing.footer.group.help', items: [L.faq, L.compare, L.report, L.status, L.privacy, L.terms] },
    { id: 'about', titleKey: 'common:landing.footer.group.about', items: [L.about, L.creator, L.support, L.discord, L.github] },
];

/** 歌回播放清單的左欄沒有全站導覽列，另外放幾個主要入口（週表與投稿左欄本來就有） */
export const SONGS_SIDEBAR_LINKS: NavItem[] = [L.canvas, L.instructions, L.faq, L.about];

/** 導覽列的「目前所在區塊」：子頁（個人週表、投稿、教學文章）也讓上層項目亮著 */
export function isNavActive(current: PageType, to: RoutePage): boolean {
    if (current === to) return true;
    if (to === 'schedule') return current === 'scheduleSubmit' || isSchedulePersonPage(current);
    if (to === 'songs') return current === 'songsSubmit';
    if (to === 'instructions') return isGuidePage(current);
    if (to === 'reports') return current === 'reportStreamHours' || current === 'reportDebutTrends' || current === 'reportSubscriberGrowth';
    return false;
}
