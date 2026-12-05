import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../store/useUIStore';
import { track } from '../../utils/analytics';
import { applyRoomLayout } from '../Navigation/roomActions';
import { Button } from '../ui/button';
import { CANVAS_TOUR_DONE_KEY } from './CanvasTour';

const tourDone = () => {
    try { return localStorage.getItem(CANVAS_TOUR_DONE_KEY) === '1'; } catch { return true; }
};

/**
 * 舊外殼的使用者進畫布時，提示可以換成房間模式。按任一鍵後不再出現（設定裡仍可切換）。
 * fixed 浮層、不推擠版面（畫布首次導覽曾是 CLS 主嫌）。
 */
export const RoomPrompt = () => {
    const { t } = useTranslation('common');
    const islandStyle = useUIStore(s => s.islandStyle);
    const seen = useUIStore(s => s.roomPromptSeen);
    // 導覽開著或還沒看完時先不出現：會被導覽遮罩蓋住，曝光數也會灌水
    const tourOpen = useUIStore(s => s.isCanvasTourOpen);
    const visible = islandStyle !== 'room' && !seen && !tourOpen && tourDone();

    useEffect(() => {
        if (visible) track.roomPrompt('shown');
    }, [visible]);

    if (!visible) return null;

    const accept = () => {
        const ui = useUIStore.getState();
        track.canvasShellSwitch(ui.islandStyle, 'room', 'prompt');
        track.roomPrompt('accept');
        ui.setIslandStyle('room');
        ui.setRoomPromptSeen(true);
        applyRoomLayout();
    };
    const dismiss = () => {
        track.roomPrompt('dismiss');
        useUIStore.getState().setRoomPromptSeen(true);
    };

    return (
        <div
            role="dialog"
            aria-labelledby="room-prompt-title"
            aria-describedby="room-prompt-desc"
            // z-[45]：要低於 Dialog（z-50），否則會蓋住設定視窗右上角的按鈕
            className="dark fixed top-4 right-4 z-[45] w-[352px] max-w-[calc(100%-32px)] rounded-[14px] border border-border bg-card px-5 py-4 text-foreground shadow-2xl"
        >
            <h2 id="room-prompt-title" className="text-base font-semibold leading-6">{t('room.prompt_title')}</h2>
            <p id="room-prompt-desc" className="mt-1 text-[13px] leading-5 text-muted-foreground">{t('room.prompt_desc')}</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" className="text-[13px]" onClick={dismiss}>
                    {t('room.prompt_dismiss')}
                </Button>
                <Button size="sm" className="text-[13px]" onClick={accept}>
                    {t('room.prompt_accept')}
                </Button>
            </div>
        </div>
    );
};
