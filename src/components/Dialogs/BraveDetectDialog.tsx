import { useEffect, useState } from 'react';
import { Dialog } from '../ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../ui/app-dialog';
import { NoteBox } from '../ui/app-form';
import { Button } from '../ui/button';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../store/useUIStore';

const BRAVE_DISMISS_KEY = 'brave_twitch_dismissed';

function isBraveBrowser(): boolean {
    return !!(navigator as any).brave;
}

export function BraveDetectDialog() {
    const { t } = useTranslation();
    const setPage = useUIStore(s => s.setPage);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!isBraveBrowser()) return;
        const dismissed = localStorage.getItem(BRAVE_DISMISS_KEY);
        if (dismissed) return;
        setOpen(true);
    }, []);

    const handleClose = () => {
        setOpen(false);
    };

    const handleDontRemind = () => {
        localStorage.setItem(BRAVE_DISMISS_KEY, 'true');
        setOpen(false);
    };

    const handleGoToFAQ = () => {
        setOpen(false);
        setPage('faq');
    };

    return (
        <Dialog open={open} onOpenChange={(val) => !val && handleClose()}>
            <AppDialogContent className="sm:max-w-[480px]" aria-describedby="brave-detect-body">
                <AppDialogHeader title={t('braveDetect.title')} />

                <AppDialogBody>
                    <NoteBox id="brave-detect-body" tone="amber" icon={<AlertTriangle aria-hidden="true" />}>
                        {t('braveDetect.body')}
                    </NoteBox>
                    <p className="text-[13px] leading-5 text-muted-foreground">{t('braveDetect.hint')}</p>
                </AppDialogBody>

                <AppDialogFooter>
                    <Button variant="ghost" size="sm" onClick={handleDontRemind} className="-ml-3 mr-auto text-[13px]">
                        {t('braveDetect.dontRemind')}
                    </Button>
                    <Button variant="outline" size="sm" className="text-[13px]" onClick={handleClose}>
                        {t('braveDetect.close')}
                    </Button>
                    <Button size="sm" onClick={handleGoToFAQ} className="gap-2 text-[13px]">
                        {t('braveDetect.goToFAQ')}
                        <ExternalLink className="size-4" aria-hidden="true" />
                    </Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
}
