import { Dialog } from "../ui/dialog";
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from "../ui/app-dialog";
import { Button } from "../ui/button";
import { Kbd } from "../Navigation/Kbd";
import { useUIStore } from "../../store/useUIStore";
import { useTranslation } from "react-i18next";

interface Hotkey {
    keys: string;
    description: string;
}

function HotkeySection({ title, hint, items }: { title: string; hint?: string; items: Hotkey[] }) {
    return (
        <section className="min-w-0">
            <h3 className="text-[13px] font-medium">
                {title}
                {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
            </h3>
            <dl>
                {items.map(item => (
                    <div key={item.keys} className="flex min-h-9 items-center justify-between gap-3 border-b border-border py-1.5 text-[13px]">
                        <dt className="min-w-0">{item.description}</dt>
                        <dd className="shrink-0"><Kbd>{item.keys}</Kbd></dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

export const HotkeyHelpDialog = () => {
    const { t } = useTranslation('common'); // We will add keys to common.ts later
    const isOpen = useUIStore((state) => state.isHotkeyHelpOpen);
    const setOpen = useUIStore((state) => state.setHotkeyHelpOpen);
    // 只在畫布頁（CanvasTour 有掛）顯示「重看導覽」
    const canReplayTour = useUIStore((state) => state.canvasTourAvailable);
    const isRoom = useUIStore((state) => state.islandStyle === 'room');
    const replayTour = () => {
        setOpen(false);
        useUIStore.getState().setCanvasTourOpen(true);
    };
    const reportProblem = () => {
        setOpen(false);
        useUIStore.getState().openFeedback({ kind: 'bug' });
    };

    const globalHotkeys: Hotkey[] = [
        { keys: "Ctrl /", description: t('hotkeys.help', "Show this help") },
        { keys: "Ctrl K", description: t('hotkeys.search', "Search / Add Stream") },
        ...(isRoom ? [] : [{ keys: "Alt 1-6, 9", description: t('hotkeys.layouts', "Switch Layouts") }]),
        { keys: "Ctrl S", description: t('hotkeys.quick_save', "Quick Save Layout") },
        { keys: "Ctrl M", description: t('hotkeys.master_mute', "Master Mute Toggle") },
        // 房間模式才有的按鍵（useRoomHotkeys）
        ...(isRoom ? [
            { keys: "G", description: t('hotkeys.room_view') },
            { keys: "1-9", description: t('hotkeys.room_focus') },
        ] : []),
    ];

    const windowHotkeys: Hotkey[] = [
        { keys: "R", description: t('hotkeys.window_reload', "Reload Stream") },
        { keys: "M", description: t('hotkeys.window_mute', "Mute Window") },
        { keys: "Del", description: t('hotkeys.window_remove', "Remove Window") },
        { keys: "F", description: t('hotkeys.window_fullscreen', "Maximize Window") },
        { keys: "T", description: t('hotkeys.window_theater', "Theater Mode") },
    ];

    return (
        <Dialog open={isOpen} onOpenChange={setOpen}>
            <AppDialogContent className="dark sm:max-w-[620px]">
                <AppDialogHeader
                    title={t('hotkeys.title', "Keyboard Shortcuts")}
                    description={t('hotkeys.subtitle', "Manage your studio efficiently with these shortcuts.")}
                />
                <AppDialogBody>
                    <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
                        <HotkeySection title={t('hotkeys.section_global', "Global Controls")} items={globalHotkeys} />
                        <HotkeySection
                            title={t('hotkeys.section_window', "Window Actions")}
                            hint={t('hotkeys.hover_tip', "Hover over a window to use")}
                            items={windowHotkeys}
                        />
                    </div>
                </AppDialogBody>
                <AppDialogFooter>
                    <Button variant="outline" size="sm" className="text-[13px]" onClick={reportProblem}>
                        {t('hotkeys.report')}
                    </Button>
                    {canReplayTour && (
                        <Button variant="outline" size="sm" className="text-[13px]" onClick={replayTour}>
                            {t('hotkeys.replay_tour')}
                        </Button>
                    )}
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
};
