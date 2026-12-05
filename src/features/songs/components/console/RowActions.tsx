/**
 * 歌曲列右側的操作鈕（播放、加入佇列、加入歌單等）。平常就有外框與底色，看得出可以按；播放鈕用主色。
 * 底色用 foreground 的透明度，在目前播放列（bg-muted）上仍看得出邊界。
 * 用 Button 的 default variant 再覆寫：ghost／outline 帶 dark: 前綴的 hover 樣式，蓋不掉。
 */
import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { ListPlus, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../../components/ui/button';
import { cn } from '../../../../components/ui/utils';

const toneClass = {
    default: 'border-foreground/20 bg-foreground/[0.07] text-foreground hover:border-primary/70 hover:bg-foreground/[0.14] hover:text-primary data-[state=open]:border-primary/70 data-[state=open]:text-primary',
    play: 'border-primary/60 bg-primary/15 text-primary hover:border-primary hover:bg-primary hover:text-primary-foreground',
} as const;

/** 同一套外觀的 <a>（開 YouTube、修正時間軸這類圖示連結） */
export const rowActionLinkClass = cn(
    'inline-flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    toneClass.default,
);

/** forwardRef：當 DropdownMenuTrigger asChild 的子元素時要接住 ref 與事件 */
export const RowActionButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & { tone?: keyof typeof toneClass }>(
    ({ tone = 'default', className, ...props }, ref) => (
        <Button ref={ref} type="button" size="icon" className={cn('size-8 shrink-0 rounded-full border', toneClass[tone], className)} {...props} />
    ),
);
RowActionButton.displayName = 'RowActionButton';

/** 播放＋加入佇列（加入歌單選單由呼叫端接在後面）。songTitle 有給時按鈕名稱是「播放：歌名」 */
export function PlayQueueButtons({ songTitle, playText, onPlay, onQueue }: {
    songTitle?: string;
    /** 播放鈕文字；預設「播放」 */
    playText?: string;
    onPlay: () => void;
    onQueue: () => void;
}) {
    const { t } = useTranslation('songs');
    const play = playText ?? t('catalog.play');
    const queue = t('catalog.addToQueue');
    const named = (text: string) => (songTitle === undefined ? text : `${text}：${songTitle}`);
    return (
        <>
            <RowActionButton tone="play" onClick={onPlay} aria-label={named(play)} title={play}>
                <Play className="size-3.5 fill-current" aria-hidden="true" />
            </RowActionButton>
            <RowActionButton onClick={onQueue} aria-label={named(queue)} title={queue}>
                <ListPlus className="size-3.5" aria-hidden="true" />
            </RowActionButton>
        </>
    );
}
