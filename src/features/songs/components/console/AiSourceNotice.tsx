/** 資料來源提醒：歌曲資料由 AI 蒐集整理，可能有誤；附回報入口（/songs 沒有右下角的意見回饋鈕）。 */
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../../../store/useUIStore';

export function AiSourceNotice() {
    const { t } = useTranslation('songs');
    return (
        <span>
            {t('aiNotice.text')}
            <button
                type="button"
                onClick={() => useUIStore.getState().openFeedback({ kind: 'bug', area: 'songs' })}
                className="ml-1 font-bold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
                {t('aiNotice.report')}
            </button>
        </span>
    );
}
