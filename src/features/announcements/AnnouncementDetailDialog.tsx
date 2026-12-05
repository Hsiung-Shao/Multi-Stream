/**
 * 公告詳情 Dialog(toast 點「查看詳情」後開啟)
 *
 * 長內文的完整閱讀介面:標題 + 系統公告小字 + 可捲動內文。
 * 前台與 admin 發布預覽共用同一份(1:1);preview 時呼叫端把
 * onDismissForever 傳 noop 即可(按鈕看得到但不寫 storage)。
 */

import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { Button } from '../../components/ui/button';
import type { Announcement } from './types';

interface Props {
    announcement: Pick<Announcement, 'id' | 'title' | 'body'> | null;
    open: boolean;
    onClose: () => void;
    /** 按「不再顯示」時的副作用(前台寫 dismissed flag;預覽傳 noop) */
    onDismissForever?: () => void;
}

export function AnnouncementDetailDialog({ announcement, open, onClose, onDismissForever }: Props) {
    const { t } = useTranslation('announcements');

    if (!announcement) return null;

    const handleOpenChange = (next: boolean) => {
        if (!next) onClose();
    };

    const handleDismissForever = () => {
        onDismissForever?.();
        onClose();
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <AppDialogContent className="sm:max-w-[480px]">
                <AppDialogHeader title={announcement.title} description={t('announcement.title', '系統公告')} />

                {announcement.body && (
                    <AppDialogBody>
                        <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-muted-foreground">
                            {announcement.body}
                        </p>
                    </AppDialogBody>
                )}

                <AppDialogFooter>
                    <Button variant="outline" size="sm" className="text-[13px]" onClick={handleDismissForever}>
                        {t('dontShowAgain', '不再顯示')}
                    </Button>
                    <Button size="sm" className="text-[13px]" onClick={onClose}>
                        {t('close', '關閉')}
                    </Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
}
