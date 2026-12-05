/**
 * 聊天室工具列的「寬度與收合」選單：窄／標準／寬三段，加上收合。作用在畫面上所有聊天室。
 * 合成一顆按鈕而不是兩顆：聊天室只有 3～8 欄寬（窄的時候很窄），多一顆按鈕就會把「顯示哪一路」的下拉選單擠到看不出名字。
 * 也可以直接拖聊天室左緣調寬（見 SimpleCanvas.isChatColumnResize），拖出來的中間值不對應任何一段，三段都不打勾。
 * 收合後焦點交給右緣的展開標籤；從標籤展開回來時焦點回到這顆按鈕（見 chatFocusIntent）。
 */
import { memo, useCallback, useEffect, useRef } from 'react';
import { ArrowLeftRight, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStreamStore } from '../../store/useStreamStore';
import { CHAT_WIDTH_STEPS } from '../../utils/layoutPresets';
import { chatsCollapsed, hasBottomChat } from '../../utils/canvasItemOps';
import { requestChatFocus, consumeChatFocus } from './chatFocusIntent';
import { Button } from '../ui/button';
import { appMenuClass, appMenuItemClass } from '../ui/app-dialog';
import { cn } from '../ui/utils';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
    DropdownMenuSeparator, DropdownMenuTrigger,
} from '../ui/dropdown-menu';

// 工具列本身是拖曳把手：擋掉 pointerdown，點選單時才不會順手拖動視窗
const stopPointerDown = (e: React.PointerEvent) => e.stopPropagation();

// 目前寬度：主色底＋右側打勾（蓋掉 RadioItem 內建的左側圓點）
const levelItemClass = cn(appMenuItemClass, 'group pl-2 [&>span:first-child]:hidden data-[state=checked]:bg-purple-500/15 data-[state=checked]:text-primary-text');

const LEVEL_KEY = {
    3: 'canvas.chat_width_narrow',
    4: 'canvas.chat_width_standard',
    6: 'canvas.chat_width_wide',
} as const satisfies Record<(typeof CHAT_WIDTH_STEPS)[number], string>;

// 聊天室在下方（直式版型）時同一組三段改成調高度
const HEIGHT_KEY = {
    3: 'canvas.chat_height_short',
    4: 'canvas.chat_height_standard',
    6: 'canvas.chat_height_tall',
} as const satisfies Record<(typeof CHAT_WIDTH_STEPS)[number], string>;

export const ChatLayoutMenu = memo(function ChatLayoutMenu() {
    const { t } = useTranslation('common');
    const width = useStreamStore(s => s.chatColumnWidth);
    const bottom = useStreamStore(s => hasBottomChat(s.canvasItems));
    const levelKey = bottom ? HEIGHT_KEY : LEVEL_KEY;

    const triggerRef = useRef<HTMLButtonElement>(null);

    const setWidth = useCallback((value: string) => useStreamStore.getState().setChatColumnWidth(Number(value)), []);
    const collapse = useCallback(() => {
        const store = useStreamStore.getState();
        store.collapseChats();
        // 真的收合了才登記：這顆按鈕會跟著聊天室卸載，焦點交給接著掛載的展開標籤
        if (chatsCollapsed(useStreamStore.getState().canvasItems)) requestChatFocus('expand-tab');
    }, []);

    // 從展開標籤展開回來：焦點接回這顆按鈕（多個聊天室時由第一個掛載的領走）
    useEffect(() => {
        if (consumeChatFocus('layout-menu')) triggerRef.current?.focus();
    }, []);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    ref={triggerRef}
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 rounded-full hover:bg-white/20 text-white/70 hover:text-white nodrag"
                    onPointerDown={stopPointerDown}
                    title={t('canvas.toolbar_chat_layout')}
                    aria-label={t('canvas.toolbar_chat_layout')}
                    data-tour="chat-layout"
                >
                    <ArrowLeftRight size={12} />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={cn('dark', appMenuClass, 'z-[120] min-w-[264px] max-w-[calc(100vw-16px)]')}>
                <DropdownMenuRadioGroup value={String(width)} onValueChange={setWidth}>
                    {CHAT_WIDTH_STEPS.map(w => (
                        <DropdownMenuRadioItem key={w} value={String(w)} className={levelItemClass}>
                            <span className="flex-1">{t(levelKey[w])}</span>
                            <Check aria-hidden className="size-4 opacity-0 group-data-[state=checked]:opacity-100" />
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator className="mx-2" />
                <DropdownMenuItem onSelect={collapse} className={appMenuItemClass}>
                    {t('canvas.toolbar_collapse_chat')}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
});
