// 短暫播放回復提示
//
// 啟動時若偵測到「10 分鐘內」上次有未關閉的串流,彈此提示讓使用者選擇:
//   - 恢復:還原上次的串流 / 布局 / 畫布位置
//   - 重新開始:維持清空的畫布(Esc、關閉鈕同此)
//
// 由 App.tsx 控制 open 與待恢復資料,本元件只負責 UI 與回呼。

import { useTranslation } from 'react-i18next';
import { AppConfirmDialog } from '../ui/app-dialog';

interface RestoreSessionPromptProps {
    open: boolean;
    streamCount: number;
    onRestore: () => void;
    onDiscard: () => void;
}

export function RestoreSessionPrompt({ open, streamCount, onRestore, onDiscard }: RestoreSessionPromptProps) {
    const { t } = useTranslation('common');
    return (
        <AppConfirmDialog
            open={open}
            title={t('restore_session.title')}
            description={t('restore_session.desc', { count: streamCount })}
            confirmLabel={t('restore_session.restore')}
            cancelLabel={t('restore_session.restart')}
            tone="primary"
            onConfirm={onRestore}
            onCancel={onDiscard}
        />
    );
}

export default RestoreSessionPrompt;
