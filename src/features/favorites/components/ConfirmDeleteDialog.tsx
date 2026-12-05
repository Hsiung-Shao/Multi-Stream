import { useTranslation } from 'react-i18next';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
    AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../../../components/ui/alert-dialog';

/** 收藏管理共用的刪除確認框（取代瀏覽器原生 confirm） */
export function ConfirmDeleteDialog({ open, title, description, onCancel, onConfirm }: {
    open: boolean;
    title: string;
    description?: string;
    onCancel: () => void;
    onConfirm: () => void;
}) {
    const { t } = useTranslation('common');
    return (
        <AlertDialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
            <AlertDialogContent className="border-border bg-card text-foreground" {...(description ? {} : { 'aria-describedby': undefined })}>
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                    <AlertDialogAction onClick={onConfirm} className="bg-red-600 text-white hover:bg-red-500">
                        {t('common.delete')}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
