import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { AppConfirmDialog } from '../ui/app-dialog';

interface ClearCanvasConfirmProps {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    /** 開啟確認框的按鈕：關閉後焦點還給它。受控的 AlertDialog 沒有 Trigger，Radix 不會自己還焦點 */
    returnFocusRef?: RefObject<HTMLButtonElement | null>;
}

/** 「清空畫面」確認框：指令列、動態島、邊緣停靠三處共用 */
export function ClearCanvasConfirm({ open, onClose, onConfirm, returnFocusRef }: ClearCanvasConfirmProps) {
    const { t } = useTranslation('common');
    const close = () => {
        onClose();
        // 等確認框解除焦點鎖再移焦點
        if (returnFocusRef) window.setTimeout(() => returnFocusRef.current?.focus(), 0);
    };
    return (
        <AppConfirmDialog
            open={open}
            title={t('common.confirm_clear_title')}
            description={t('common.confirm_clear_desc')}
            confirmLabel={t('common.confirm')}
            onConfirm={onConfirm}
            onCancel={close}
            className="z-[60]"
        />
    );
}
