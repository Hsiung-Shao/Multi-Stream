// 畫布頁 /canvas 的 edge 內文（functions/lib/canvas-edge.js）：
// 不跑 JS 的爬蟲原本只拿到空的 #root（2026-12-09 AdSense 低價值內容調查）。這裡鎖內文、連結、與 i18n 同步、catch-all 接線。
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequest } from '../../functions/[[path]].js';
// @ts-expect-error 同上
import { CANVAS_BODY, CANVAS_GUIDE_SLUGS, renderCanvasBodyHtml } from '../../functions/lib/canvas-edge.js';
import { GUIDE_SLUGS } from '../../src/config/guides';
import { PAGE_PATHS } from '../../src/config/routes';
import zhTWCommon from '../../src/i18n/locales/zh-TW/common';
import enCommon from '../../src/i18n/locales/en/common';

const SITE = 'https://multistreaming.org';

const parseFragment = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
const hrefsOf = (el: ParentNode) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href') as string);

describe('renderCanvasBodyHtml', () => {
    it('headline／intro 與 i18n empty_state 同步（兩語）', () => {
        expect(CANVAS_BODY['zh-TW'].headline).toBe(zhTWCommon['empty_state.headline']);
        expect(CANVAS_BODY['zh-TW'].intro).toBe(zhTWCommon['empty_state.intro']);
        expect(CANVAS_BODY.en.headline).toBe(enCommon['empty_state.headline']);
        expect(CANVAS_BODY.en.intro).toBe(enCommon['empty_state.intro']);
    });

    it('教學 slug 都存在，且兩語都有連結文字', () => {
        for (const slug of CANVAS_GUIDE_SLUGS) {
            expect(GUIDE_SLUGS).toContain(slug);
            expect(CANVAS_BODY['zh-TW'].guides[slug], `zh-TW ${slug}`).toBeTruthy();
            expect(CANVAS_BODY.en.guides[slug], `en ${slug}`).toBeTruthy();
        }
    });

    it('挑台入口都是站內存在的頁面', () => {
        const known = new Set<string>([...Object.values(PAGE_PATHS), '/reports/taiwan-vtuber-streaming-hours']);
        for (const lang of ['zh-TW', 'en'] as const) {
            for (const d of CANVAS_BODY[lang].discover) expect(known.has(d.path), `${lang} ${d.path}`).toBe(true);
        }
    });

    it('zh-TW：一個 h1、三步、連結全部帶 /zh-TW', () => {
        const doc = parseFragment(renderCanvasBodyHtml('zh-TW'));
        expect(doc.querySelectorAll('h1')).toHaveLength(1);
        expect(doc.querySelector('h1')?.textContent).toBe('同時觀看多個直播');
        expect(doc.querySelectorAll('ol > li')).toHaveLength(3);
        const hrefs = hrefsOf(doc);
        expect(hrefs).toContain('/zh-TW/instructions/quick-start');
        expect(hrefs).toContain('/zh-TW/schedule');
        expect(hrefs.every((h) => h.startsWith('/zh-TW/'))).toBe(true);
    });

    it('en：連結不帶語言前綴；未知語言退回英文', () => {
        const hrefs = hrefsOf(parseFragment(renderCanvasBodyHtml('en')));
        expect(hrefs).toContain('/instructions/quick-start');
        expect(hrefs).toContain('/vtubers');
        expect(hrefs.some((h) => h.includes('/zh-TW'))).toBe(false);
        expect(renderCanvasBodyHtml('ja')).toBe(renderCanvasBodyHtml('en'));
    });

    it('內文夠爬蟲判斷這一頁在做什麼（英文 > 150 字）', () => {
        const text = parseFragment(renderCanvasBodyHtml('en')).body.textContent ?? '';
        expect(text.split(/\s+/).filter(Boolean).length).toBeGreaterThan(150);
    });
});

// ── catch-all 接線 ───────────────────────────────────────────────────────────

const SHELL = `<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8" /><title>x</title>
<meta name="title" content="x" /><meta name="description" content="x" /><meta name="robots" content="index, follow" />
<link rel="canonical" href="https://multistreaming.org/" />
<meta property="og:type" content="website" /><meta property="og:url" content="https://multistreaming.org/" />
<meta property="og:title" content="x" /><meta property="og:description" content="x" /><meta property="og:locale" content="zh_TW" />
<meta name="twitter:title" content="x" /><meta name="twitter:description" content="x" /><meta name="twitter:url" content="https://multistreaming.org/" />
<script type="application/ld+json" id="ld-webapp">{}</script></head><body><div id="root"></div></body></html>`;

/** Workers 的 HTMLRewriter 在 Node 不存在：用 jsdom 的 DOMParser 做最小替身（同 vtuberDirectoryEdge.test.ts） */
class FakeHTMLRewriter {
    private rules: Array<[string, { element?: (el: unknown) => void }]> = [];
    on(selector: string, handler: { element?: (el: unknown) => void }) {
        this.rules.push([selector, handler]);
        return this;
    }
    transform(res: Response) {
        const rules = this.rules;
        const body = new ReadableStream<Uint8Array>({
            async start(controller) {
                const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
                for (const [selector, handler] of rules) {
                    doc.querySelectorAll(selector).forEach((node) => {
                        handler.element?.({
                            setAttribute: (k: string, v: string) => node.setAttribute(k, v),
                            getAttribute: (k: string) => node.getAttribute(k),
                            remove: () => node.remove(),
                            setInnerContent: (c: string, o?: { html?: boolean }) => {
                                if (o?.html) node.innerHTML = c;
                                else node.textContent = c;
                            },
                            append: (c: string, o?: { html?: boolean }) => {
                                if (o?.html) node.insertAdjacentHTML('beforeend', c);
                                else node.append(c);
                            },
                        });
                    });
                }
                controller.enqueue(new TextEncoder().encode('<!DOCTYPE html>' + doc.documentElement.outerHTML));
                controller.close();
            },
        });
        return new Response(body, { status: res.status, headers: res.headers });
    }
}

async function callEdge(path: string) {
    const fetchSpy = vi.fn(async () => new Response('[]', { status: 404 }));
    vi.stubGlobal('fetch', fetchSpy);
    const env = {
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_ANON_KEY: 'anon-test',
        ASSETS: { fetch: vi.fn(async () => new Response(SHELL, { status: 200, headers: { 'content-type': 'text/html' } })) },
    };
    const res: Response = await onRequest({ request: new Request(`${SITE}${path}`), env, next: vi.fn() });
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    return { res, doc, fetchSpy };
}

describe('catch-all：/canvas 注入 edge 內文', () => {
    beforeAll(() => vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter));
    afterAll(() => vi.unstubAllGlobals());

    it('/canvas：200、#root 有 h1 與教學連結、不打任何外部請求', async () => {
        const { res, doc, fetchSpy } = await callEdge('/canvas');
        expect(res.status).toBe(200);
        expect(doc.querySelector('#root h1')?.textContent).toBe(CANVAS_BODY.en.headline);
        expect(hrefsOf(doc.querySelector('#root') as Element)).toContain('/instructions/canvas');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('/zh-TW/canvas：繁中內文、lang=zh-TW', async () => {
        const { doc } = await callEdge('/zh-TW/canvas');
        expect(doc.documentElement.getAttribute('lang')).toBe('zh-TW');
        expect(doc.querySelector('#root h1')?.textContent).toBe('同時觀看多個直播');
    });

    it('其他 CSR 頁（/settings）不受影響：#root 仍是空的', async () => {
        const { doc } = await callEdge('/settings');
        expect(doc.querySelector('#root')?.innerHTML).toBe('');
    });
});
