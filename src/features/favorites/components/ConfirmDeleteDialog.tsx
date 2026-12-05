import { useTranslation } from 'react-i18next';
import { AppConfirmDialog } from '../../../components/ui/app-dialog';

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
        <AppConfirmDialog
            open={open}
            title={title}
            description={description}
            confirmLabel={t('common.delete')}
            onCancel={onCancel}
            onConfirm={onConfirm}
        />
    );
}
