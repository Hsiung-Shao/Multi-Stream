// 預渲染輸出不能讓爬蟲拼出 /null 網址（2026-12-07 Cloudflare 看到 meta-webindexer 打 /null、/about/null、/instructions/null）。
// 爬蟲會把「沒有 href 的 <a>」當成連到 null，有些甚至用 regex 抓連結、連 <style> 註解裡的 <a> 也算進去，
// 所以這裡刻意不剝掉 <style>／<script>，跟最笨的爬蟲看到一樣的東西。
import { describe, it, expect } from 'vitest';
import { render, PRERENDER_LANGS, PRERENDER_ROUTES } from '../../src/entry-server';

const CASES = PRERENDER_LANGS.flatMap((lang) => PRERENDER_ROUTES.map((route) => [route, lang] as const));

/** 開頭標籤沒有 href 的 <a>（含 <a> 這種純文字出現在 style 註解裡的情況） */
const anchorsWithoutHref = (html: string) =>
    [...html.matchAll(/<a(?=[\s>/])[^>]*>/gi)].map((m) => m[0]).filter((tag) => !/\shref\s*=/i.test(tag));

/** href／src／action 等網址屬性的值是 null／undefined，或路徑最後一段是 null／undefined */
const nullUrls = (html: string) =>
    [...html.matchAll(/\s(?:href|src|srcset|action|poster|content)\s*=\s*"([^"]*)"/gi)]
        .map((m) => m[1])
        .filter((v) => /(?:^|\/)(?:null|undefined)(?:[/?#\s,]|$)/.test(v));

describe('預渲染頁不會產生 /null 連結', () => {
    it.each(CASES)('%s（%s）：沒有缺 href 的 <a>、沒有 null 網址', async (route, lang) => {
        const html = await render(route, lang);
        expect(anchorsWithoutHref(html), `${lang} ${route} 有沒有 href 的 <a>`).toEqual([]);
        expect(nullUrls(html), `${lang} ${route} 有 null 網址`).toEqual([]);
    }, 60_000);
});
