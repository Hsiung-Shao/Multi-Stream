/**
 * NewCanvasPage - High Performance Canvas Page
 * Uses SimpleCanvas instead of react-grid-layout
 */

import { useEffect, useCallback, useMemo } from 'react';
import { DynamicIsland } from '../Navigation/DynamicIsland';
import { DynamicIslandEdgeDock, EDGE_DOCK_SIZE } from '../Navigation/DynamicIslandEdgeDock';
import { RoomShell, ROOM_HANDLE_HEIGHT } from '../Navigation/RoomShell';
import { RoomPrompt } from '../Canvas/RoomPrompt';
import { SimpleCanvas, CanvasWindow, WindowRenderProps } from '../Canvas';
import { limitsOf } from '../Canvas/SimpleCanvas';
import { CanvasTour } from '../Canvas/CanvasTour';
import { ChatCollapsedTab, COLLAPSED_TAB_WIDTH } from '../Canvas/ChatCollapsedTab';
import { isCollapsedChat, chatsCollapsed } from '../../utils/canvasItemOps';
import { resolveChainFill } from '../Canvas/pushResize';
import { GRID_COLS } from '../Canvas/gridConfig';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore } from '../../store/useUIStore';
import { CanvasWindowBody } from './CanvasWindowBody';
import { CanvasEmptyState } from '../Canvas/CanvasEmptyState';
import { useTranslation } from 'react-i18next';
import { SEO } from '../SEO';
import { SEO_CANVAS } from '../../seo/defaults';

/** 平常就看得到的把手會壓在播放器上；Kick 播放器不准被遮，畫布上有 Kick 時讓出它們佔的那一條（像素） */
function useKickCanvasInset(hasKick: boolean, chatCollapsed: boolean) {
    const islandStyle = useUIStore(s => s.islandStyle);
    const side = useUIStore(s => s.islandEdgeSide);
    const size = useUIStore(s => s.islandEdgeSize);
    if (!hasKick) return { left: 0, right: 0, bottom: 0 };
    const dock = islandStyle === 'edgeDock' ? EDGE_DOCK_SIZE[size].w : 0;
    const collapsedTab = chatCollapsed ? COLLAPSED_TAB_WIDTH : 0;
    return {
        left: side === 'left' ? dock : 0,
        right: Math.max(side === 'right' ? dock : 0, collapsedTab),
        bottom: islandStyle === 'room' ? ROOM_HANDLE_HEIGHT : 0,
    };
}

export const NewCanvasPage = () => {
    const { t } = useTranslation();
    const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
    const setLayoutMode = useStreamStore(s => s.setLayoutMode);
    const islandStyle = useUIStore(s => s.islandStyle);
    const streams = useStreamStore(s => s.streams);
    const canvasItems = useStreamStore(s => s.canvasItems);
    const updateCanvasLayout = useStreamStore(s => s.updateCanvasLayout);
    const removeCanvasItem = useStreamStore(s => s.removeCanvasItem);
    const setChatColumnWidth = useStreamStore(s => s.setChatColumnWidth);
    const showCollapsedTab = useStreamStore(s => chatsCollapsed(s.canvasItems));

    useEffect(() => {
        setLayoutMode('canvas');
    }, [setLayoutMode]);

    // 進入 canvas 時觸發一次本地收藏直播查詢:交給常駐的 GlobalLiveStatusChecker 處理
    // (checkNow 以模組層級的 inflight 去重,整個分頁同時只跑一輪,不會與 5 分鐘背景輪詢重複)
    useEffect(() => {
        window.dispatchEvent(new CustomEvent('refreshFavoritesStatus'));
    }, []);

    // Optimize: Preload Player APIs based on current streams
    useEffect(() => {
        if (streams.length > 0) {
            import('../../utils/apiLoader').then(({ apiLoader }) => {
                const urls = streams.map(s => s.originalUrl);
                apiLoader.preloadPlayerApisForUrls(urls);
            });
        }
    }, [streams]);

    // Convert canvasItems to SimpleCanvas windows format。
    // 刻意「不」在這裡帶入串流標題：標題由 CanvasWindowBody 自己訂閱。
    // 這裡一旦依賴 streams，任何一路的音量／靜音／開台狀態變動都會重建整張畫布。
    // 收合的聊天室（寬 0，見 canvasItemOps）不交給 SimpleCanvas：推擠、碰撞、連鎖填補都看不到它
    const windows: CanvasWindow[] = useMemo(() => {
        return canvasItems.filter(item => !isCollapsedChat(item)).map(item => ({
            id: item.i,
            gridX: item.layout.x,
            gridY: item.layout.y,
            gridW: item.layout.w,
            gridH: item.layout.h,
            contentId: item.contentId ?? undefined,
            type: item.type as 'stream' | 'chat',
        }));
    }, [canvasItems]);

    // Handle window update
    const handleWindowUpdate = useCallback((updatedWindows: CanvasWindow[]) => {
        // Convert back to canvasItems layout format
        const layout = updatedWindows.map(w => ({
            i: w.id,
            x: w.gridX,
            y: w.gridY,
            w: w.gridW,
            h: w.gridH
        }));
        updateCanvasLayout(layout);
    }, [updateCanvasLayout]);

    // Handle window remove
    const handleWindowRemove = useCallback((id: string) => {
        const before = useStreamStore.getState().canvasItems;
        const removed = before.find(item => item.i === id);

        // removeCanvasItem handles stream removal internally based on closeWindowMode
        // DO NOT call removeStream separately - it causes duplicate removal and React Error #301
        removeCanvasItem(id);

        // 「保留空視窗」模式下視窗還在、畫布沒有洞，只有真的少一個才需要補。
        const after = useStreamStore.getState().canvasItems;
        if (!removed || after.length >= before.length) return;

        const rest: CanvasWindow[] = after.filter(item => !isCollapsedChat(item)).map(item => ({
            id: item.i,
            gridX: item.layout.x,
            gridY: item.layout.y,
            gridW: item.layout.w,
            gridH: item.layout.h,
            type: item.type as 'stream' | 'chat',
        }));

        // 直接掃描整張畫布把空白補掉——不必特別指定洞在哪，關掉視窗留下的洞會被掃到，
        // 順帶也會把先前補不動而殘留的空白一併消化。
        const filled = resolveChainFill(rest, {
            gridCols: GRID_COLS,
            limitsOf,
            // 多個方向都補得滿時，優先把空間讓給直播畫面——聊天室變寬沒有意義，
            // 而且它本來就有寬度上限
            prefer: w => (w.type === 'stream' ? 1 : 0),
        });

        // 完全補不動時 resolveChainFill 原樣回傳，這時不必多寫一次
        if (filled.some((w, i) => w !== rest[i])) {
            updateCanvasLayout(filled.map(w => ({
                i: w.id, x: w.gridX, y: w.gridY, w: w.gridW, h: w.gridH,
            })));
        }
    }, [removeCanvasItem, updateCanvasLayout]);

    // Render content for each window - now receives WindowRenderProps。
    // 穩定身分（空 deps）是刻意的：內容改由 CanvasWindowBody 自己訂閱那一路串流，
    // 這裡不能依賴 streams，否則任一路更新就會重繪畫布上所有視窗（見 CanvasWindowBody 檔頭）。
    const renderContent = useCallback((window: CanvasWindow, renderProps: WindowRenderProps) => (
        <CanvasWindowBody
            windowId={window.id}
            contentId={window.contentId}
            type={window.type}
            renderProps={renderProps}
        />
    ), []);

    const hasKick = useStreamStore(s => s.streams.some(x => x.platform === 'kick'));
    const inset = useKickCanvasInset(hasKick, showCollapsedTab);

    return (
        <div className="w-full h-screen bg-black overflow-hidden relative">
            <SEO title={tx('seo:canvas.title')} description={tx('seo:canvas.description')} path={SEO_CANVAS.path} />
            {/* Canvas Layer */}
            <div className="absolute top-0 z-0" style={{
                left: inset.left,
                right: inset.right,
                bottom: inset.bottom,
                '--canvas-inset-left': `${inset.left}px`,
                '--canvas-inset-x': `${inset.left + inset.right}px`,
                '--canvas-inset-y': `${inset.bottom}px`,
            } as React.CSSProperties}>
                {windows.length === 0 && <CanvasEmptyState />}
                <SimpleCanvas
                    windows={windows}
                    onWindowUpdate={handleWindowUpdate}
                    onWindowRemove={handleWindowRemove}
                    renderContent={renderContent}
                    onChatColumnResize={setChatColumnWidth}
                    insetX={inset.left + inset.right}
                    insetY={inset.bottom}
                />
            </div>

            {/* 聊天室收合時，右緣的展開標籤。畫布只剩收合的聊天室時視為空畫布：只顯示空畫布引導，
                不同時冒出一個展開後也只會看到空聊天室的標籤 */}
            {showCollapsedTab && windows.length > 0 && <ChatCollapsedTab />}

            {/* UI Layer (Dynamic Island) */}
            <div className="pointer-events-none absolute inset-0 z-50">
                {islandStyle === 'room' ? <RoomShell /> : islandStyle === 'edgeDock' ? <DynamicIslandEdgeDock /> : <DynamicIsland />}
            </div>

            {/* 舊外殼的使用者第一次進畫布：提示可以換成房間模式（看過一次就不再出現） */}
            <RoomPrompt />

            {/* 首次導覽（portal 到 body）。只有桌機畫布會渲染本頁，手機走 MobileApp 不需要 */}
            <CanvasTour />
        </div>
    );
};
