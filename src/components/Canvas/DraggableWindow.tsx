/**
 * DraggableWindow - High performance draggable and resizable window
 * Uses CSS Transform for GPU acceleration
 * Features smooth dragging with ghost preview at snap position
 * Supports resizing from all 4 corners
 *
 * HEADERLESS VERSION - drag handlers are passed to children via render props
 *
 * 效能約束（改動前請先讀）：
 * 1. 這個元件是 memo 的，但只有「所有 prop 都維持穩定身分」時才擋得住重繪。
 *    上層 SimpleCanvas 的每一個回呼都必須是穩定的，不可以在 map 裡寫 inline 箭頭。
 * 2. renderProps 必須是 useMemo 出來的：它是內容子樹（CanvasStreamContent /
 *    EmptyWindowContent）唯一的 prop，一旦逐次 render 就是新物件，內容的 memo 全部失效，
 *    拖曳時每一幀都會重新協調所有播放器容器。
 * 3. 拖曳／縮放中的幾何變化由 useDrag / useResize 直接寫 DOM，不進 state。
 *    這裡 render 出來的 transform / width / height 一律取自 pixelPos（props 推導），
 *    互動期間它不變，React 不會碰 DOM，手寫的值不會被蓋掉。
 */

import { memo, useCallback, useMemo, useRef, ReactNode, useEffect } from 'react';
import { useDrag } from './useDrag';
import { useResize } from './useResize';
import { GridConfig, PixelPosition } from './gridConfig';
import { cn } from '../ui/utils';
import { SwapHint } from './SwapHint';
import { resizeLimitsOf } from './sizeLimits';

export interface CanvasWindow {
    id: string;
    gridX: number;
    gridY: number;
    gridW: number;
    gridH: number;
    contentId?: number;
    type: 'stream' | 'chat';
}

/**
 * 視窗的「串流身分」：有內容用串流 id，空視窗退回視窗 id。
 * useHotkeys 的 R / M / Delete / F 都拿 hoveredWindowId 去比對 streams，所以 hover
 * 必須上報這個值——它與視窗 id 不同，兩邊各算一次就是「快捷鍵對空視窗有效、對真的
 * 在播的視窗沒反應」那個 bug 的來源。
 * 劇場模式不能用它（同一路的畫面視窗與聊天室視窗共用同一個串流 id，會一起被放大），
 * 那條路走 hoveredCanvasItemId。
 */
export const hoverIdOf = (w: CanvasWindow) => (w.contentId ? String(w.contentId) : w.id);

export interface DragHandlers {
    onPointerDown: (e: React.PointerEvent) => void;
    onPointerMove: (e: React.PointerEvent) => void;
    onPointerUp: (e: React.PointerEvent) => void;
    onPointerCancel: (e: React.PointerEvent) => void;
    onLostPointerCapture: (e: React.PointerEvent) => void;
}

export interface WindowRenderProps {
    dragHandlers: DragHandlers;
    isDragging: boolean;
    isResizing: boolean;
    /** 已落地的格線尺寸（縮放進行中不會逐格更新——那會讓內容子樹跟著重繪） */
    gridW: number;
    gridH: number;
    onRemove: () => void;
}

interface DraggableWindowProps {
    window: CanvasWindow;
    gridConfig: GridConfig;
    /** 內容渲染函式；必須是穩定身分（見檔頭效能約束 1） */
    renderContent: (window: CanvasWindow, renderProps: WindowRenderProps) => ReactNode;
    onPositionChange: (id: string, gridX: number, gridY: number, collisionId?: string | null) => void;
    onSizeChange: (id: string, gridX: number, gridY: number, gridW: number, gridH: number) => void;
    onRemove: (id: string) => void;
    onSwapHover: (sourceId: string, targetId: string | null) => void;
    checkDragCollision: (id: string, x: number, y: number, width: number, height: number, screenX?: number, screenY?: number) => string | null;
    /** resize 拖曳中回報目前格線尺寸，讓上層算出鄰居的讓位預覽 */
    onSizePreview?: (id: string, gridX: number, gridY: number, gridW: number, gridH: number) => void;
    /** 本視窗被推擠後的預期落點（像素）。resize 進行中才有值，用來畫 ghost */
    ghostRect?: PixelPosition | null;
    isSwapTarget?: boolean;
    isTheaterMode?: boolean;
    /** 滑鼠進出視窗；離開時兩個參數都傳 null。上層必須給穩定身分的函式 */
    onHoverChange?: (hoveredId: string | null, canvasItemId: string | null) => void;
    /** 拖曳開始／結束時回報（只在邊界觸發，不是每幀）。上層必須給穩定身分的函式 */
    onDragStateChange?: (id: string, dragging: boolean) => void;
    /** 有其他視窗正在拖曳、而本視窗是可交換的落點：顯示「可放在這裡交換」 */
    isSwapCandidate?: boolean;
    /** 房間舞台模式的候場浮窗：有值時改用這組像素位置（不看格線）、疊在舞台之上、不能縮放。上層必須給穩定身分 */
    overlayRect?: PixelPosition | null;
    /** 候場浮窗閒置淡出：只變透明（不移位、仍可被滑鼠碰到，碰到即叫醒） */
    overlayHidden?: boolean;
    /** false 時不畫縮放把手（房間舞台模式） */
    resizable?: boolean;
}

const noop = () => {};
/** 不能拖的視窗（房間舞台模式、候場浮窗）給內容元件的拖曳 handler：一次關掉所有內容元件的拖曳入口（含空槽的拖曳膠囊） */
export const NO_DRAG_HANDLERS: WindowRenderProps['dragHandlers'] = {
    onPointerDown: noop, onPointerMove: noop, onPointerUp: noop, onPointerCancel: noop, onLostPointerCapture: noop,
};

export const DraggableWindow = memo(function DraggableWindow({
    window,
    gridConfig,
    renderContent,
    onPositionChange,
    onSizeChange,
    onRemove,
    onSwapHover,
    checkDragCollision,
    onSizePreview,
    ghostRect,
    isSwapTarget,
    isTheaterMode,
    onHoverChange,
    onDragStateChange,
    isSwapCandidate,
    overlayRect = null,
    overlayHidden = false,
    resizable = true,
}: DraggableWindowProps) {
    const { cellWidth, cellHeight } = gridConfig;

    // 互動期間直接被寫 style 的三個元素
    const nodeRef = useRef<HTMLDivElement>(null);
    const dragGhostRef = useRef<HTMLDivElement>(null);
    const sizeLabelRef = useRef<HTMLDivElement>(null);

    // Calculate pixel position from grid position
    const pixelPos: PixelPosition = useMemo(() => ({
        x: window.gridX * cellWidth,
        y: window.gridY * cellHeight,
        width: window.gridW * cellWidth,
        height: window.gridH * cellHeight
    }), [window.gridX, window.gridY, window.gridW, window.gridH, cellWidth, cellHeight]);

    // Drag collision checker (returns collision ID or null)
    const dragCollisionCheck = useCallback((x: number, y: number, screenX?: number, screenY?: number) => {
        return checkDragCollision(window.id, x, y, pixelPos.width, pixelPos.height, screenX, screenY);
    }, [window.id, pixelPos.width, pixelPos.height, checkDragCollision]);

    // resize 過程中回報格線尺寸給上層算讓位預覽。
    // 由於已 snap 到格線，實際變動遠少於 pointermove 次數，這裡再去重一次，
    // 避免每一幀都觸發上層 setState 而重繪整個畫布。
    const lastPreviewRef = useRef('');
    const handleResizePreview = useCallback((x: number, y: number, width: number, height: number) => {
        if (!onSizePreview) return;
        const gridX = Math.round(x / cellWidth);
        const gridY = Math.round(y / cellHeight);
        const gridW = Math.round(width / cellWidth);
        const gridH = Math.round(height / cellHeight);
        const key = `${gridX},${gridY},${gridW},${gridH}`;
        if (key === lastPreviewRef.current) return;
        lastPreviewRef.current = key;
        onSizePreview(window.id, gridX, gridY, gridW, gridH);
    }, [window.id, cellWidth, cellHeight, onSizePreview]);

    // Handle drag end - convert pixels back to grid
    const handleDragEnd = useCallback((x: number, y: number, collisionId: string | null) => {
        const gridX = Math.round(x / cellWidth);
        const gridY = Math.round(y / cellHeight);

        onPositionChange(window.id, gridX, gridY, collisionId);
        // Clear swap hover
        onSwapHover(window.id, null);
    }, [window.id, cellWidth, cellHeight, onPositionChange, onSwapHover]);

    // Handle resize end - convert pixels back to grid (now includes position)
    const handleResizeEnd = useCallback((x: number, y: number, width: number, height: number) => {
        const gridX = Math.round(x / cellWidth);
        const gridY = Math.round(y / cellHeight);
        const gridW = Math.round(width / cellWidth);
        const gridH = Math.round(height / cellHeight);
        lastPreviewRef.current = '';
        onSizeChange(window.id, gridX, gridY, gridW, gridH);
    }, [window.id, cellWidth, cellHeight, onSizeChange]);

    // Drag hook - 幾何直接寫 DOM，只回報 isDragging 與 collisionId
    const { collisionId, isDragging, dragHandlers } = useDrag({
        cellWidth,
        cellHeight,
        currentX: pixelPos.x,
        currentY: pixelPos.y,
        width: pixelPos.width,
        height: pixelPos.height,
        onDragEnd: handleDragEnd,
        checkCollision: dragCollisionCheck,
        maxRows: 1000, // Allow dragging beyond current bounds to trigger expansion
        nodeRef,
        ghostRef: dragGhostRef,
    });

    // Notify parent of swap hover state
    useEffect(() => {
        if (isDragging) {
            onSwapHover(window.id, collisionId);
        }
    }, [collisionId, isDragging, window.id, onSwapHover]);

    // 拖曳開始／結束通知上層，讓其他視窗標示「可放在這裡交換」（拖曳換位原本沒有任何提示）
    // 用 cleanup 回報結束：拖曳中視窗被卸載（例如按 Delete）時也會清掉，其他視窗的提示層不會殘留
    useEffect(() => {
        if (!isDragging || !onDragStateChange) return;
        onDragStateChange(window.id, true);
        return () => onDragStateChange(window.id, false);
    }, [isDragging, window.id, onDragStateChange]);

    // 尺寸限制：縮放預覽與落地（SimpleCanvas.clampDesired／推擠）用同一組值（resizeLimitsOf），放開才不會彈回
    const { minW: minGridW, minH: minGridH, maxW: maxGridW } = resizeLimitsOf(window);

    // Resize hook - 四角＋四邊把手；幾何同樣直接寫 DOM
    const { isResizing, cornerHandlers } = useResize({
        cellWidth,
        cellHeight,
        currentWidth: pixelPos.width,
        currentHeight: pixelPos.height,
        currentX: pixelPos.x,
        currentY: pixelPos.y,
        minGridW,
        minGridH,
        maxGridW,
        onResizeEnd: handleResizeEnd,
        onResizePreview: handleResizePreview,
        nodeRef,
        sizeLabelRef,
    });

    // Handle remove
    const handleRemove = useCallback(() => {
        onRemove(window.id);
    }, [window.id, onRemove]);

    const handleMouseEnter = useCallback(() => {
        onHoverChange?.(hoverIdOf(window), window.id);
    }, [onHoverChange, window]);

    const handleMouseLeave = useCallback(() => {
        onHoverChange?.(null, null);
    }, [onHoverChange]);

    // Render props for children —— 必須 memo（見檔頭效能約束 2）
    const draggable = resizable && !overlayRect;
    const renderProps: WindowRenderProps = useMemo(() => ({
        dragHandlers: draggable ? dragHandlers : NO_DRAG_HANDLERS,
        isDragging,
        isResizing,
        gridW: window.gridW,
        gridH: window.gridH,
        onRemove: handleRemove
    }), [draggable, dragHandlers, isDragging, isResizing, window.gridW, window.gridH, handleRemove]);

    const renderedChildren = renderContent(window, renderProps);

    // Corner handle base styles
    const cornerHandleClass = cn(
        "absolute w-4 h-4 z-10",
        "opacity-0 group-hover:opacity-100 transition-opacity",
        // Kick 播放器不能被遮：角標不隨視窗 hover 出現，滑到把手上才亮
        "group-has-[[data-platform=kick]]:not-hover:opacity-0",
        "hover:bg-blue-500/30",
        isResizing && "opacity-100 bg-blue-500/50"
    );
    // 下方兩角落在播放器上，會吃掉 Kick 播放鍵的點擊；上方兩角在工具列那一列，四條邊也還能縮放
    const bottomCornerClass = cn(cornerHandleClass, "group-has-[[data-platform=kick]]:hidden");
    // 四條邊的把手：避開四角（角把手 16px），平常透明，滑到上面才亮。
    // 一律只佔視窗外框 4px：把手疊在內容（播放器／聊天室 iframe）之上，這一條裡的點擊會被把手吃掉——
    // 下緣、左右緣原本 6px，右緣會蓋住聊天室捲軸、下緣貼近播放器控制列。
    // 視窗彼此緊貼又 overflow-hidden，把手無法移到視窗外，只能壓到最細。上緣原本就 4px（聊天室工具列離上緣 4px）
    const edgeHandleClass = "absolute z-10 opacity-0 hover:opacity-100 hover:bg-blue-500/30 transition-opacity";

    return (
        <>
            {/* Ghost Preview - shows where window will land */}
            {isDragging && (
                <div
                    ref={dragGhostRef}
                    className="absolute rounded-lg border-2 border-dashed border-purple-400/60 bg-purple-500/10 pointer-events-none"
                    style={{
                        transform: `translate(${pixelPos.x}px, ${pixelPos.y}px)`,
                        width: pixelPos.width,
                        height: pixelPos.height,
                        transition: 'transform 0.1s ease-out'
                    }}
                />
            )}

            {/* 讓位預覽：鄰居正在被推擠時，先畫出它將落到的位置。
                拖曳過程中不真的搬動 iframe——每一幀重排多個直播播放器會嚴重掉幀，
                所以只畫輪廓，放開滑鼠才落地。 */}
            {ghostRect && (
                <div
                    className="absolute rounded-lg border-2 border-dashed border-blue-400/50 bg-blue-500/10 pointer-events-none z-40"
                    style={{
                        transform: `translate(${ghostRect.x}px, ${ghostRect.y}px)`,
                        width: ghostRect.width,
                        height: ghostRect.height,
                        transition: 'transform 0.1s ease-out, width 0.1s ease-out, height 0.1s ease-out'
                    }}
                />
            )}

            {/* Actual Window - NO INTERNAL HEADER */}
            <div
                ref={nodeRef}
                data-canvas-window-id={window.id}
                data-room-wing={overlayRect ? '' : undefined}
                className={cn(
                    "absolute rounded-lg overflow-hidden border border-white/10 bg-slate-900/95",
                    // hover 外框微亮：提示這是可以拖、可以縮放的視窗
                    "shadow-lg group hover:border-purple-400/40",
                    isDragging && "shadow-2xl border-purple-500/50 z-50 opacity-90",
                    isResizing && "border-blue-500/50 z-50",
                    isSwapTarget && "ring-2 ring-green-500 ring-offset-2 ring-offset-slate-950",
                    isTheaterMode && "z-[100] border-purple-500 shadow-2xl",
                    overlayRect && "z-30 rounded-[10px] shadow-[0_10px_30px_rgba(0,0,0,0.55)] hover:border-violet-400"
                )}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                style={isTheaterMode ? {
                    position: 'fixed',
                    top: 0,
                    left: 'var(--canvas-inset-left, 0px)',
                    width: 'calc(100vw - var(--canvas-inset-x, 0px))',
                    height: 'calc(100vh - var(--canvas-inset-y, 0px))',
                    transform: 'none',
                    zIndex: 100,
                } : overlayRect ? {
                    // 淡出時不移位（原型會往右滑 30px）：一移開滑鼠底下就換了元素，觸發 mouseover 叫醒又滑回來，會來回閃
                    transform: `translate(${overlayRect.x}px, ${overlayRect.y}px)`,
                    width: overlayRect.width,
                    height: overlayRect.height,
                    // 淡出時仍可被滑鼠碰到：舞台是播放器 iframe，滑鼠在上面移動網頁收不到，
                    // 只能靠「碰到候場（mouseover）」叫醒；若設 pointer-events:none 就永遠叫不回來
                    opacity: overlayHidden ? 0 : 1,
                    contain: 'layout style paint',
                    transition: 'opacity 0.3s ease, transform 0.15s ease-out, width 0.15s ease-out, height 0.15s ease-out',
                } : {
                    transform: `translate(${pixelPos.x}px, ${pixelPos.y}px)`,
                    width: pixelPos.width,
                    height: pixelPos.height,
                    willChange: isDragging || isResizing ? 'transform, width, height' : 'auto',
                    contain: 'layout style paint',
                    transition: (isDragging || isResizing) ? 'none' : 'transform 0.15s ease-out, width 0.15s ease-out, height 0.15s ease-out'
                }}
            >
                {/* Content fills entire window */}
                <div
                    className="w-full h-full overflow-hidden"
                    style={{ pointerEvents: isDragging || isResizing ? 'none' : 'auto' }}
                >
                    {renderedChildren}
                </div>

                {/* 拖曳換位的落點提示。放在內容之後 append，不會搬動含 iframe 的內容節點 */}
                {(isSwapCandidate || isSwapTarget) && !isDragging && <SwapHint active={!!isSwapTarget} />}

                {resizable && !overlayRect && (<>
                {/* Four Corner Resize Handles */}
                {/* NW - Top Left */}
                <div
                    className={cn(cornerHandleClass, "top-0 left-0 cursor-nw-resize")}
                    {...cornerHandlers.nw}
                    data-corner="nw"
                >
                    <div className="absolute top-0.5 left-0.5 w-2 h-2 border-l-2 border-t-2 border-white/40" />
                </div>

                {/* NE - Top Right */}
                <div
                    className={cn(cornerHandleClass, "top-0 right-0 cursor-ne-resize")}
                    {...cornerHandlers.ne}
                    data-corner="ne"
                >
                    <div className="absolute top-0.5 right-0.5 w-2 h-2 border-r-2 border-t-2 border-white/40" />
                </div>

                {/* SW - Bottom Left */}
                <div
                    className={cn(bottomCornerClass, "bottom-0 left-0 cursor-sw-resize")}
                    {...cornerHandlers.sw}
                    data-corner="sw"
                >
                    <div className="absolute bottom-0.5 left-0.5 w-2 h-2 border-l-2 border-b-2 border-white/40" />
                </div>

                {/* SE - Bottom Right */}
                <div
                    className={cn(bottomCornerClass, "bottom-0 right-0 cursor-se-resize")}
                    {...cornerHandlers.se}
                    data-corner="se"
                >
                    <div className="absolute bottom-0.5 right-0.5 w-2 h-2 border-r-2 border-b-2 border-white/40" />
                </div>

                {/* Four Edge Resize Handles */}
                <div className={cn(edgeHandleClass, "top-0 left-4 right-4 h-1 cursor-n-resize")} {...cornerHandlers.n} data-edge="n" />
                <div className={cn(edgeHandleClass, "bottom-0 left-4 right-4 h-1 cursor-s-resize")} {...cornerHandlers.s} data-edge="s" />
                <div className={cn(edgeHandleClass, "left-0 top-4 bottom-4 w-1 cursor-w-resize")} {...cornerHandlers.w} data-edge="w" />
                <div className={cn(edgeHandleClass, "right-0 top-4 bottom-4 w-1 cursor-e-resize")} {...cornerHandlers.e} data-edge="e" />
                </>)}

                {/* Size indicator during resize —— 文字由 useResize 直接寫，不走 state */}
                {isResizing && (
                    <div
                        ref={sizeLabelRef}
                        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/80 text-white text-xs px-3 py-1.5 rounded z-20"
                    >
                        {window.gridW} × {window.gridH}
                    </div>
                )}
            </div>
        </>
    );
});
