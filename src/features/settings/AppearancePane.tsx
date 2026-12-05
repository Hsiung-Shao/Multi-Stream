import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Sun, Moon, Monitor } from 'lucide-react';
import { switchLanguage, languageItemHandlers } from '../../i18n/switchLanguage';
import { useUIStore, type IslandStyle } from '../../store/useUIStore';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { cn } from '../../components/ui/utils';
import { track } from '../../utils/analytics';
import { applyRoomLayout, leaveRoomLayout } from '../../components/Navigation/roomActions';
import { Card, Group, Row, SegmentedControl } from './settingsUi';

const Tile = ({ className }: { className?: string }) => <span className={cn('block rounded-[3px] bg-muted', className)} />;
const FourTiles = () => (
    <span className="absolute inset-2 grid grid-cols-2 grid-rows-2 gap-1"><Tile /><Tile /><Tile /><Tile /></span>
);

/** 三種畫布外殼的迷你示意圖（純裝飾） */
function IslandPreview({ style, side, size }: { style: IslandStyle; side: 'left' | 'right'; size: 'sm' | 'md' | 'lg' }) {
    let art: ReactNode;
    if (style === 'original') {
        art = <><FourTiles /><span className="absolute bottom-3 left-1/2 h-3.5 w-[72px] -translate-x-1/2 rounded-full bg-primary" /></>;
    } else if (style === 'edgeDock') {
        art = (
            <>
                <FourTiles />
                <span
                    className={cn('absolute top-1/2 w-2.5 -translate-y-1/2 bg-primary', side === 'left' ? 'left-0 rounded-r-lg' : 'right-0 rounded-l-lg')}
                    style={{ height: { sm: 28, md: 44, lg: 60 }[size] }}
                />
            </>
        );
    } else {
        art = (
            <>
                <span className="absolute inset-2 flex gap-1">
                    <span className="flex flex-1 flex-col gap-1">
                        <Tile className="flex-1" />
                        <span className="grid h-7 grid-cols-3 gap-1"><Tile /><Tile /><Tile /></span>
                        <span className="h-2" />
                    </span>
                    <span className="w-12 rounded-[3px] border border-border bg-card" />
                </span>
                <span className="absolute bottom-[7px] left-[38%] h-[5px] w-9 -translate-x-1/2 rounded-full bg-primary" />
            </>
        );
    }
    return <span aria-hidden="true" className="relative block h-24 overflow-hidden rounded-lg bg-background sm:h-32">{art}</span>;
}

export function AppearancePane() {
    const { t, i18n } = useTranslation('favorites');
    const theme = useUIStore(s => s.theme);
    const setTheme = useUIStore(s => s.setTheme);
    const islandStyle = useUIStore(s => s.islandStyle);
    const setIslandStyle = useUIStore(s => s.setIslandStyle);
    const islandEdgeSize = useUIStore(s => s.islandEdgeSize);
    const setIslandEdgeSize = useUIStore(s => s.setIslandEdgeSize);
    const islandEdgeSide = useUIStore(s => s.islandEdgeSide);
    const setIslandEdgeSide = useUIStore(s => s.setIslandEdgeSide);

    const changeIslandStyle = (next: IslandStyle) => {
        if (next !== islandStyle) track.canvasShellSwitch(islandStyle, next, 'settings');
        if (islandStyle === 'room' && next !== 'room') leaveRoomLayout();
        setIslandStyle(next);
        if (next !== islandStyle && next === 'room') applyRoomLayout();
    };
    const styles: { id: IslandStyle; label: string }[] = [
        { id: 'original', label: t('island_style_original') },
        { id: 'edgeDock', label: t('island_style_edge_dock') },
        { id: 'room', label: t('island_style_room') },
    ];

    return (
        <div className="flex flex-col gap-6">
            <Group title={t('island_style')} note={t('island_style_desc')}>
                <div role="radiogroup" aria-label={t('island_style')} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {styles.map(s => {
                        const on = islandStyle === s.id;
                        return (
                            <button
                                key={s.id}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => changeIslandStyle(s.id)}
                                className={cn(
                                    'flex flex-col gap-2 rounded-xl border bg-card px-2 pb-2.5 pt-2 text-left text-sm text-foreground',
                                    on ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-purple-500/45',
                                )}
                            >
                                <IslandPreview style={s.id} side={islandEdgeSide} size={islandEdgeSize} />
                                <span className="flex items-center gap-2 px-1">
                                    <span aria-hidden="true" className={cn('size-3.5 shrink-0 rounded-full border', on ? 'border-4 border-primary bg-white' : 'border-muted-foreground')} />
                                    {s.label}
                                </span>
                            </button>
                        );
                    })}
                </div>
                {islandStyle === 'edgeDock' && (
                    <Card className="mt-1">
                        <Row label={t('island_size')}>
                            <SegmentedControl
                                label={t('island_size')}
                                value={islandEdgeSize}
                                onChange={setIslandEdgeSize}
                                options={[{ id: 'sm', label: t('island_size_sm') }, { id: 'md', label: t('island_size_md') }, { id: 'lg', label: t('island_size_lg') }]}
                            />
                        </Row>
                        <Row label={t('island_side')}>
                            <SegmentedControl
                                label={t('island_side')}
                                value={islandEdgeSide}
                                onChange={setIslandEdgeSide}
                                options={[{ id: 'left', label: t('island_side_left') }, { id: 'right', label: t('island_side_right') }]}
                            />
                        </Row>
                    </Card>
                )}
            </Group>

            <Card>
                <Row label={t('theme')}>
                    <SegmentedControl
                        label={t('theme')}
                        value={theme}
                        onChange={setTheme}
                        options={[
                            { id: 'light', Icon: Sun, label: t('theme_light') },
                            { id: 'dark', Icon: Moon, label: t('theme_dark') },
                            { id: 'system', Icon: Monitor, label: t('theme_system') },
                        ]}
                    />
                </Row>
                <Row label={t('language')}>
                    <Select value={i18n.language} onValueChange={switchLanguage}>
                        <SelectTrigger className="w-40" aria-label={t('language')}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="zh-TW" {...languageItemHandlers('zh-TW')}>繁體中文</SelectItem>
                            <SelectItem value="zh-CN" {...languageItemHandlers('zh-CN')}>简体中文</SelectItem>
                            <SelectItem value="en" {...languageItemHandlers('en')}>English</SelectItem>
                            <SelectItem value="ja" {...languageItemHandlers('ja')}>日本語</SelectItem>
                            <SelectItem value="ko" {...languageItemHandlers('ko')}>한국어</SelectItem>
                        </SelectContent>
                    </Select>
                </Row>
            </Card>
        </div>
    );
}
