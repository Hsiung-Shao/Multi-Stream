// 教學文章的截圖：點圖放大（lightbox）。
// - 觸發鈕是真實 <button>（鍵盤 Enter／Space 可開），Radix Dialog 負責 Esc／點背景關閉、焦點鎖定與關閉後把焦點還給原圖
// - 彈窗內預設「符合視窗」；按「原尺寸」（或點圖）切成實際像素，超出時可上下左右捲動（手機看小字用）
// - 預渲染頁（InstructionsPage）可用：render 本體不碰 window／document；彈窗內容只在開啟後才掛載
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import { Maximize2, Minimize2, ZoomIn } from 'lucide-react';
import { Dialog, DialogTrigger } from '../ui/dialog';
import { AppDialogContent, AppDialogHeader } from '../ui/app-dialog';
import { ScrollBar } from '../ui/scroll-area';
import { Button } from '../ui/button';
import { cn } from '../ui/utils';

export interface TutorialFigureProps {
    src: string;
    alt: string;
    caption?: string;
    w: number;
    h: number;
}

/** 彈窗本體：開啟時才掛載，關閉即卸載（縮放狀態每次開啟都從「符合視窗」開始） */
function LightboxBody({ src, alt, w, h }: { src: string; alt: string; w: number; h: number }) {
    const { t } = useTranslation('tutorial');
    const [actual, setActual] = useState(false);
    const toggle = () => setActual((v) => !v);
    return (
        <>
            <div className="flex shrink-0 items-center justify-end gap-2 px-5 pb-3">
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-[13px]" aria-pressed={actual} onClick={toggle}>
                    {actual ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />}
                    {actual ? t('lightbox.fit') : t('lightbox.actual')}
                </Button>
            </div>
            {/* 兩個方向的捲軸：原尺寸時圖片比視窗寬也比視窗高 */}
            <ScrollAreaPrimitive.Root type="auto" className="relative mx-5 mb-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-background">
                <ScrollAreaPrimitive.Viewport className="h-auto min-h-0 w-full flex-1 rounded-[inherit] [&>div]:!block">
                    <img
                        src={src}
                        alt={alt}
                        width={w}
                        height={h}
                        decoding="async"
                        onClick={toggle}
                        className={cn(
                            'mx-auto block select-none',
                            actual
                                ? 'max-w-none cursor-zoom-out'
                                // 符合視窗：寬不超過彈窗、高不超過畫面（扣掉標題列、按鈕列與邊距）
                                : 'h-auto max-h-[calc(min(92dvh,56rem)-9.5rem)] w-auto max-w-full cursor-zoom-in object-contain',
                        )}
                        style={actual ? { width: w, height: h } : undefined}
                    />
                </ScrollAreaPrimitive.Viewport>
                <ScrollBar orientation="vertical" />
                <ScrollBar orientation="horizontal" />
                <ScrollAreaPrimitive.Corner />
            </ScrollAreaPrimitive.Root>
        </>
    );
}

export function TutorialFigure({ src, alt, caption, w, h }: TutorialFigureProps) {
    const { t } = useTranslation('tutorial');
    const title = caption || alt;
    return (
        <figure className="tut-fig">
            <Dialog>
                <DialogTrigger asChild>
                    <button type="button" className="tut-img-btn" aria-label={t('lightbox.open', { alt })}>
                        <img className="tut-img" src={src} alt={alt} width={w} height={h} loading="lazy" decoding="async" />
                        <span className="tut-img-zoom" aria-hidden="true"><ZoomIn size={16} /></span>
                    </button>
                </DialogTrigger>
                <AppDialogContent
                    className="sm:max-w-none"
                    // 彈窗寬度跟著圖：小圖不必撐滿整個畫面；大圖最多到視窗寬（留邊）
                    style={{ width: `min(${w + 42}px, calc(100vw - 2rem))`, maxWidth: 'calc(100vw - 2rem)' }}
                >
                    <AppDialogHeader title={title} description={t('lightbox.hint')} />
                    <LightboxBody src={src} alt={alt} w={w} h={h} />
                </AppDialogContent>
            </Dialog>
            {caption && <figcaption className="tut-fig-cap">{caption}</figcaption>}
        </figure>
    );
}
