import { PAGE_PATHS } from '../../../config/routes';
import { urlLangOf, withLang } from '../../../../functions/lib/locale.js';

/** 帶入某支影片的投稿頁網址。要用一般連結整頁導覽：投稿頁 mount 後才讀 ?v=，站內切頁會被路由同步把 query 清掉 */
export function songSubmitHref(language: string, videoId: string): string {
    return `${withLang(urlLangOf(language), PAGE_PATHS.songsSubmit)}?v=${videoId}`;
}
