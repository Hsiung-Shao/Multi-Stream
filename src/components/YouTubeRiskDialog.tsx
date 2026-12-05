import React from 'react';
import { Dialog } from './ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from './ui/app-dialog';
import { NoteBox } from './ui/app-form';
import { Button } from './ui/button';
import { AlertTriangle, AlertOctagon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface YouTubeRiskDialogProps {
    open: boolean;
    streamCount: number;
    onClose: () => void;
    onPauseOthers?: () => void;
    onDontRemind: () => void;
}

export const YouTubeRiskDialog: React.FC<YouTubeRiskDialogProps> = ({
    open,
    streamCount,
    onClose,
    onPauseOthers,
    onDontRemind
}) => {
    const { t } = useTranslation('youtubeRisk');

    const isStrongWarning = streamCount >= 4;

    // Custom interpolation helper since the basic I18nContext might not support it
    const formatText = (key: any, replacements: Record<string, string | number>) => {
        let text = t(key);
        Object.keys(replacements).forEach(placeholder => {
            text = text.replace(`{${placeholder}}`, String(replacements[placeholder]));
        });
        return text;
    };

    return (
        <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
            <AppDialogContent className="sm:max-w-[480px]" aria-describedby="youtube-risk-body">
                <AppDialogHeader title={t('title' as any)} />

                <AppDialogBody>
                    {/* 4 路以上改紅色加重提醒 */}
                    <NoteBox
                        id="youtube-risk-body"
                        data-tone={isStrongWarning ? 'red' : 'amber'}
                        tone={isStrongWarning ? 'red' : 'amber'}
                        icon={isStrongWarning ? <AlertOctagon aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
                    >
                        {formatText('body' as any, { n: streamCount })}
                    </NoteBox>

                    <div className="text-xs leading-[18px] text-muted-foreground">
                        <h4 className="mb-1 font-medium text-foreground">{t('disclaimer.title' as any)}</h4>
                        <ul className="list-disc pl-[18px]">
                            <li>{t('disclaimer.item1' as any)}</li>
                            <li>{t('disclaimer.item2' as any)}</li>
                            <li>{t('disclaimer.item3' as any)}</li>
                        </ul>
                    </div>
                </AppDialogBody>

                <AppDialogFooter>
                    <Button variant="ghost" size="sm" onClick={onDontRemind} className="-ml-3 mr-auto text-[13px]">
                        {t('sessionIgnore' as any)}
                    </Button>
                    {onPauseOthers && (
                        <Button variant="outline" size="sm" className="text-[13px]" onClick={onPauseOthers}>
                            {t('pauseOthers' as any)}
                        </Button>
                    )}
                    <Button size="sm" className="text-[13px]" onClick={onClose}>
                        {t('confirm' as any)}
                    </Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
};
