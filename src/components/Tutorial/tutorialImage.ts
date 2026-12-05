// 教學截圖依介面語言換圖：繁中原圖在 /docs/tutorial/<檔名>，其他語言的版本在 /docs/tutorial/<lang>/<檔名>。
// 只有清單（tutorialImageManifest.ts，由 scripts/capture-tutorial.mjs 依實際檔案產生）裡有的才引用，
// 其餘一律退回繁中原圖，不會指到不存在的檔案（tests/components/tutorialImages.test.ts 比對清單與檔案）。
// 純函式、不碰 window：預渲染（en、zh-TW）與瀏覽器得到同一個 src／寬高。
import { TUTORIAL_IMAGE_LOCALES } from './tutorialImageManifest';

/** 有在地化截圖目錄的語言（繁中是根目錄的原圖，不在這裡） */
export const TUTORIAL_IMAGE_LANGS = ['en', 'zh-CN', 'ja', 'ko'] as const;
export type TutorialImageLang = typeof TUTORIAL_IMAGE_LANGS[number];

export const TUTORIAL_IMAGE_DIR = '/docs/tutorial/';

/**
 * i18n 語言 → 截圖語言；null＝用繁中原圖。
 * 對齊 i18n.ts 的語言載入：zh-TW／zh-CN／ja／ko／en 各自有翻譯，其他語言（含 zh-HK 等）介面顯示英文 → 英文截圖。
 */
export function tutorialImageLang(i18nLang: string | undefined): TutorialImageLang | null {
    if (!i18nLang) return null;
    if (i18nLang === 'zh-TW') return null;
    if ((TUTORIAL_IMAGE_LANGS as readonly string[]).includes(i18nLang)) return i18nLang as TutorialImageLang;
    const base = i18nLang.split('-')[0];
    if (base === 'ja' || base === 'ko') return base;
    return 'en';
}

export interface ResolvedTutorialImage {
    src: string;
    w: number;
    h: number;
}

/** 有該語言版本就用它（寬高以在地化檔為準），否則繁中原圖 */
export function resolveTutorialImage(file: string, w: number, h: number, lang: TutorialImageLang | null): ResolvedTutorialImage {
    const local = lang ? TUTORIAL_IMAGE_LOCALES[file]?.[lang] : undefined;
    if (lang && local) return { src: `${TUTORIAL_IMAGE_DIR}${lang}/${file}`, w: local[0], h: local[1] };
    return { src: TUTORIAL_IMAGE_DIR + file, w, h };
}
