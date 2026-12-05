import { useTranslation } from 'react-i18next';
import { useUIStore } from '../../store/useUIStore';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { Switch } from '../../components/ui/switch';
import { Line, Lines, Section } from './settingsUi';

export function PlaybackPane() {
    const { t } = useTranslation('favorites');
    const autoMuteNewStream = useUIStore(s => s.autoMuteNewStream);
    const setAutoMuteNewStream = useUIStore(s => s.setAutoMuteNewStream);
    const youtubeRiskWarning = useUIStore(s => s.youtubeRiskWarning);
    const setYoutubeRiskWarning = useUIStore(s => s.setYoutubeRiskWarning);
    const bgLiveDetect = useUIStore(s => s.bgLiveDetect);
    const setBgLiveDetect = useUIStore(s => s.setBgLiveDetect);
    const closeWindowMode = useUIStore(s => s.closeWindowMode);
    const setCloseWindowMode = useUIStore(s => s.setCloseWindowMode);

    return (
        <Section title={t('settingsPage.nav_playback')}>
            <Lines>
                <Line label={t('auto_mute_new')} desc={t('auto_mute_new_desc')}>
                    <Switch aria-label={t('auto_mute_new')} checked={autoMuteNewStream} onCheckedChange={setAutoMuteNewStream} />
                </Line>
                <Line label={t('yt_risk_warn')} desc={t('yt_risk_warn_desc')}>
                    <Switch aria-label={t('yt_risk_warn')} checked={youtubeRiskWarning} onCheckedChange={setYoutubeRiskWarning} />
                </Line>
                <Line label={t('bg_live_detect')} desc={t('bg_live_detect_desc')}>
                    <Switch aria-label={t('bg_live_detect')} checked={bgLiveDetect} onCheckedChange={setBgLiveDetect} />
                </Line>
                <Line label={t('settings.close_window_mode')} desc={t('settings.close_window_mode_desc')}>
                    <Select value={closeWindowMode} onValueChange={(val: 'remove' | 'empty') => setCloseWindowMode(val)}>
                        <SelectTrigger className="w-40" aria-label={t('settings.close_window_mode')}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="remove">{t('settings.mode_remove')}</SelectItem>
                            <SelectItem value="empty">{t('settings.mode_empty')}</SelectItem>
                        </SelectContent>
                    </Select>
                </Line>
            </Lines>
        </Section>
    );
}
