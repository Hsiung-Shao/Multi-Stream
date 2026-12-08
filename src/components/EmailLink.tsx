// 信箱連結：位址在掛上之後才寫進 DOM。
// 正式站的 Cloudflare 開著 Email 混淆，預渲染 HTML 裡的信箱會被改寫，造成 hydration 對不上；
// 這樣做同時讓不執行 JS 的爬蟲抓不到位址。
// 掛上前輸出 <span> 而不是沒有 href 的 <a>：有些爬蟲把沒有 href 的 <a> 當成連到 "null"，
// 依目前網址解析成 /about/null 之類的 404（2026-12 meta-webindexer 實際發生過）。

import { useSyncExternalStore, type ReactNode } from 'react';

const subscribe = () => () => {};

export function EmailLink({ address, subject, className, children, onClick }: {
    address: string;
    subject?: string;
    className?: string;
    /** 連結文字；不給就顯示信箱本身 */
    children?: ReactNode;
    onClick?: () => void;
}) {
    const mounted = useSyncExternalStore(subscribe, () => true, () => false);
    if (!mounted) return <span className={className}>{children ?? 'Email'}</span>;
    const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
    return (
        <a className={className} href={`mailto:${address}${query}`} onClick={onClick}>
            {children ?? address}
        </a>
    );
}
