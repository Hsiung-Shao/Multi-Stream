import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Dialog, DialogClose, DialogDescription, DialogTitle } from '../ui/dialog';
import { AppDialogBody, AppDialogContent } from '../ui/app-dialog';
import { fieldClass } from '../ui/app-form';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { cn } from '../ui/utils';
import { useStreamStore, MAX_STREAMS, MAX_STREAMS_REACHED } from '../../store/useStreamStore';

interface MobileAddStreamModalProps {
    open: boolean;
    onClose: () => void;
}

export function MobileAddStreamModal({ open, onClose }: MobileAddStreamModalProps) {
    const { t } = useTranslation();
    const addStream = useStreamStore(s => s.addStream);
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = useCallback(async () => {
        if (!url.trim()) return;
        setLoading(true);
        setError('');

        try {
            const result = await addStream(url.trim());
            if (result.success) {
                setUrl('');
                onClose();
            } else {
                setError(result.message === MAX_STREAMS_REACHED
                    ? t('quick_add.max_streams', { max: MAX_STREAMS })
                    : result.message || t('mobile.add_stream.error', '無法新增串流'));
            }
        } catch {
            setError(t('mobile.add_stream.error', '無法新增串流'));
        } finally {
            setLoading(false);
        }
    }, [url, addStream, onClose, t]);

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            {/* 全螢幕、固定深色（手機畫布殼層是深色的） */}
            <AppDialogContent
                className="dark left-0 top-0 z-[60] h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 rounded-none border-0 sm:max-w-none"
                // 全螢幕沒有「外面」；點到浮在上面的 toast 不能把畫面關掉
                onInteractOutside={(e) => e.preventDefault()}
            >
                {/* Header */}
                <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border pl-4 pr-2">
                    <DialogTitle className="min-w-0 flex-1 text-base font-semibold">
                        {t('mobile.add_stream.title', '新增串流')}
                    </DialogTitle>
                    <DialogClose asChild>
                        <Button variant="ghost" size="icon" className="size-10 text-muted-foreground" aria-label={t('common.close')} title={t('common.close')}>
                            <X className="size-5" />
                        </Button>
                    </DialogClose>
                </div>

                {/* Content */}
                <AppDialogBody className="px-4">
                    <DialogDescription className="text-[13px] leading-5">
                        {t('mobile.add_stream.desc', '輸入 Twitch、YouTube 或 Kick 頻道網址、Twitch 頻道名稱或 YouTube 影片 ID')}
                    </DialogDescription>

                    <Input
                        type="url"
                        value={url}
                        onChange={(e) => { setUrl(e.target.value); setError(''); }}
                        placeholder="twitch.tv/… · youtube.com/… · kick.com/…"
                        aria-label={t('mobile.add_stream.desc', '輸入 Twitch、YouTube 或 Kick 頻道網址、Twitch 頻道名稱或 YouTube 影片 ID')}
                        className={cn(fieldClass, 'h-11')}
                        autoFocus
                        onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
                    />

                    {error && (
                        <p role="alert" className="break-words text-[13px] text-red-400">{error}</p>
                    )}

                    <Button
                        onClick={handleSubmit}
                        disabled={!url.trim() || loading}
                        className="h-11 w-full shrink-0"
                    >
                        {loading
                            ? t('mobile.add_stream.loading', '新增中...')
                            : t('mobile.add_stream.submit', '新增串流')
                        }
                    </Button>

                    {/* Quick tips */}
                    <div className="rounded-lg border border-border p-3 text-xs">
                        <p className="mb-1.5">
                            {t('mobile.add_stream.tips_title', '支援格式')}
                        </p>
                        <ul className="flex flex-col gap-1.5 break-all text-muted-foreground">
                            <li className="font-mono">twitch.tv/channelname</li>
                            <li className="font-mono">youtube.com/watch?v=VIDEO_ID</li>
                            <li className="font-mono">youtube.com/@channelname/live</li>
                            <li className="font-mono">kick.com/channelname</li>
                            <li>{t('mobile.add_stream.tips_direct', '直接輸入 Twitch 頻道名稱')}</li>
                        </ul>
                    </div>
                </AppDialogBody>
            </AppDialogContent>
        </Dialog>
    );
}
