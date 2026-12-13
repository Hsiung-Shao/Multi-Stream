import { Component, type ErrorInfo, type ReactNode } from 'react';
import i18n from '../i18n/i18n';
import { isChunkLoadError, reloadForStaleChunk } from '../utils/staleChunkReload';

type State = { failed: boolean; reloading: boolean };

/**
 * 最外層的錯誤邊界（boot.tsx 包在整個 App 外，桌機與手機版共用）。
 * 程式檔抓不到（舊分頁遇到新部署）→ 自動重整一次；其他錯誤或重整後仍失敗 → 顯示重新整理按鈕，不留黑畫面。
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
    state: State = { failed: false, reloading: false };

    static getDerivedStateFromError(): Partial<State> {
        return { failed: true };
    }

    componentDidCatch(error: Error, info: ErrorInfo): void {
        if (isChunkLoadError(error) && reloadForStaleChunk()) {
            this.setState({ reloading: true });
            return;
        }
        console.error('[AppErrorBoundary]', error.message, info.componentStack?.split('\n')[1]?.trim());
    }

    render(): ReactNode {
        if (!this.state.failed) return this.props.children;
        if (this.state.reloading) return null;
        return (
            <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background px-6 text-center text-foreground">
                <h1 className="text-lg font-semibold">{i18n.t('common.app_error_title')}</h1>
                <p className="text-sm text-muted-foreground">{i18n.t('common.app_error_desc')}</p>
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                    {i18n.t('common.app_error_reload')}
                </button>
            </div>
        );
    }
}
