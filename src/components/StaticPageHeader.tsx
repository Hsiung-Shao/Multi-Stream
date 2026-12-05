// 非畫布頁（首頁、靜態內容頁、週表、投稿、狀態頁…）共用的導覽列。
// ≥lg：Logo、平放連結、兩組下拉、語言、主題、CTA；<lg：Logo、頁面標題、語言、主題、CTA、選單鈕（<sm 主題鈕收進選單）。
// 下拉的內容收合時只是 CSS 隱藏、一直在 DOM 裡：預渲染 HTML 與爬蟲在每一頁都拿得到這些內部連結。
// 高度固定 61px（ScheduleToolbar 用 top-[61px] 黏在下面）。會在 Node 預渲染：render 本體不碰 window。

import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type RefObject } from 'react';
import { ArrowRight, ChevronDown, Globe, Menu, Moon, Sun, X, Github } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { switchLanguage, languageItemHandlers } from '../i18n/switchLanguage';
import { useUIStore } from '../store/useUIStore';
import { useEffectiveTheme } from '../hooks/useEffectiveTheme';
import { Button } from './ui/button';
import { cn } from './ui/utils';
import { RouteLink } from './Navigation/RouteLink';
import { NavAnchor, useNavText } from './Navigation/NavAnchor';
import { HEADER_GROUPS, HEADER_PRIMARY, isNavActive, navItemId, type NavGroupDef, type NavItem } from './Navigation/siteNav';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { SUPPORTED_LANGUAGES } from '../i18n/languages';
import { GITHUB_REPO_URL } from '../config/links';
import { logEvent } from '../utils/analytics';

interface StaticPageHeaderProps {
    /** 已翻譯的頁面標題：窄螢幕顯示在 Logo 旁；首頁不傳（顯示品牌名） */
    title?: string;
    /** 首頁：固定在視窗頂端、右側主按鈕寫「開始使用」 */
    landing?: boolean;
    /** GA 事件 category,沿用各頁既有命名以維持報表連續性 */
    analyticsCategory?: string;
}

// 只有手機選單用得到：lazy 載入，不進首頁首屏；碰到選單鈕時先下載
const loadScrollArea = () => import('./ui/scroll-area').then((m) => ({ default: m.ScrollArea }));
const ScrollArea = lazy(loadScrollArea);

const barLink = 'inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[active]:text-foreground';
const panelLink = 'flex min-h-9 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[active]:bg-foreground/[0.07] data-[active]:text-foreground';

/** 展開中的選單：點外面或按 Esc 收合；Esc 時焦點回到開關鈕 */
function useDismiss(open: boolean, close: () => void, container: RefObject<HTMLElement | null>, trigger: RefObject<HTMLButtonElement | null>) {
    useEffect(() => {
        if (!open) return;
        const onPointer = (e: PointerEvent) => {
            if (!container.current?.contains(e.target as Node)) close();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            close();
            trigger.current?.focus();
        };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, close, container, trigger]);
}

function NavList({ items, linkClass, onNavigate }: { items: NavItem[]; linkClass: string; onNavigate: (id: string) => void }) {
    const page = useUIStore((s) => s.page);
    return (
        <>
            {items.map((item) => (
                <li key={navItemId(item)}>
                    <NavAnchor
                        item={item}
                        className={linkClass}
                        current={'to' in item && page === item.to}
                        active={'to' in item && isNavActive(page, item.to)}
                        onNavigate={onNavigate}
                    />
                </li>
            ))}
        </>
    );
}

/** 桌機下拉：disclosure 樣式（按鈕＋清單），清單收合時用 hidden 藏起來而不是卸載 */
function NavGroup({ group, onNavigate }: { group: NavGroupDef; onNavigate: (id: string) => void }) {
    const tx = useNavText();
    const page = useUIStore((s) => s.page);
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    const box = useRef<HTMLLIElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const listId = useId();
    useDismiss(open, close, box, trigger);
    const active = group.items.some((item) => 'to' in item && isNavActive(page, item.to));

    return (
        <li
            ref={box}
            className="relative"
            onBlur={(e) => {
                // 鍵盤 Tab 出去就收合；relatedTarget 為 null（Safari 點連結不給焦點）不處理，交給點外面的判斷
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
            }}
        >
            <button
                ref={trigger}
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                data-active={active || undefined}
                onClick={() => setOpen((v) => !v)}
                className={barLink}
            >
                {tx(group.titleKey)}
                <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            </button>
            <ul
                id={listId}
                className={cn('absolute left-0 top-full mt-1.5 w-max min-w-44 rounded-[10px] border border-border bg-card p-1 shadow-xl', !open && 'hidden')}
            >
                <NavList items={group.items} linkClass={panelLink} onNavigate={(id) => { close(); onNavigate(id); }} />
            </ul>
        </li>
    );
}

export function StaticPageHeader({ title, landing = false, analyticsCategory = 'StaticPageHeader' }: StaticPageHeaderProps) {
    const { t, i18n } = useTranslation('common');
    const tx = useNavText();
    const toggleTheme = useUIStore((s) => s.toggleTheme);
    const theme = useEffectiveTheme();
    const [menuOpen, setMenuOpen] = useState(false);
    const closeMenu = useCallback(() => setMenuOpen(false), []);
    const header = useRef<HTMLElement>(null);
    const menuButton = useRef<HTMLButtonElement>(null);
    const menuId = useId();
    useDismiss(menuOpen, closeMenu, header, menuButton);
    const track = (id: string) => logEvent(analyticsCategory, 'nav_click', id);
    const switchTheme = () => {
        toggleTheme();
        logEvent(analyticsCategory, 'toggle_theme', theme === 'dark' ? 'light' : 'dark');
    };
    const themeIcon = theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />;

    const languageSelect = (
        <Select value={i18n.language} onValueChange={switchLanguage}>
            <SelectTrigger
                aria-label={t('header.language')}
                className="h-9 w-9 shrink-0 justify-center border-border bg-card px-0 text-foreground xl:w-auto xl:min-w-[128px] xl:justify-between xl:px-3 [&>svg:last-child]:hidden xl:[&>svg:last-child]:block"
            >
                <Globe className="size-4 shrink-0" />
                <span className="hidden truncate xl:inline"><SelectValue /></span>
            </SelectTrigger>
            <SelectContent>
                {SUPPORTED_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.value} value={lang.value} {...languageItemHandlers(lang.value)}>{lang.label}</SelectItem>
                ))}
            </SelectContent>
        </Select>
    );

    return (
        <header ref={header} className={cn('top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md', landing ? 'fixed' : 'sticky')}>
            <div className="mx-auto flex h-[60px] w-full max-w-7xl items-center gap-1.5 px-4 sm:gap-2">
                <RouteLink
                    to="home"
                    aria-label="MultiStream Hub"
                    title={t('header.backHome')}
                    className="flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <img src="/logo.png" alt="" width="32" height="32" className="size-8 shrink-0 rounded-lg" />
                    {/* 沒有頁面標題時（首頁、404）手機也顯示品牌名：可折兩行，太窄就只留圖 */}
                    <span className={cn('text-sm font-bold leading-tight text-foreground sm:text-base xl:whitespace-nowrap', title ? 'hidden xl:inline' : 'max-[359px]:hidden lg:hidden xl:inline')}>
                        MultiStream Hub
                    </span>
                </RouteLink>
                {title && <span className="min-w-0 truncate text-sm font-semibold text-foreground lg:hidden">{title}</span>}

                <nav aria-label={t('header.mainNav')} className="ml-2 hidden lg:block">
                    <ul className="flex items-center gap-0.5">
                        <NavList items={HEADER_PRIMARY} linkClass={barLink} onNavigate={track} />
                        {HEADER_GROUPS.map((group) => (
                            <NavGroup key={group.id} group={group} onNavigate={track} />
                        ))}
                    </ul>
                </nav>

                <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
                    {languageSelect}
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('header.toggleTheme')}
                        onClick={switchTheme}
                        className="hidden text-muted-foreground hover:text-foreground sm:inline-flex"
                    >
                        {themeIcon}
                    </Button>
                    <a
                        href={GITHUB_REPO_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="GitHub"
                        className="hidden p-2 text-muted-foreground transition-colors hover:text-foreground xl:inline-flex"
                    >
                        <Github className="size-5" aria-hidden="true" />
                    </a>
                    <RouteLink
                        to="canvas"
                        onClick={() => track('canvas')}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
                    >
                        {landing ? tx('common:landing.start_button') : (
                            <>
                                <span className="hidden sm:inline">{t('header.toCanvas')}</span>
                                <span className="sm:hidden">Canvas</span>
                                <ArrowRight size={14} aria-hidden="true" />
                            </>
                        )}
                    </RouteLink>
                    <Button
                        ref={menuButton}
                        variant="ghost"
                        size="icon"
                        aria-label={t('header.menu')}
                        aria-expanded={menuOpen}
                        aria-controls={menuOpen ? menuId : undefined}
                        onClick={() => setMenuOpen((v) => !v)}
                        onPointerEnter={() => void loadScrollArea()}
                        onFocus={() => void loadScrollArea()}
                        className="text-foreground lg:hidden"
                    >
                        {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
                    </Button>
                </div>
            </div>

            {/* 手機選單展開才渲染：同一批連結桌機導覽列已經在 DOM 裡 */}
            {menuOpen && (
                <Suspense fallback={null}>
                <div id={menuId} className="absolute inset-x-0 top-full border-b border-border bg-background shadow-xl lg:hidden">
                    <ScrollArea className="[&>[data-radix-scroll-area-viewport]]:max-h-[calc(100dvh-61px)] [&>div>div]:!block">
                        <nav aria-label={t('header.mainNav')} className="grid grid-cols-2 items-start gap-x-3 gap-y-4 p-4">
                            {[{ id: 'use', titleKey: 'common:landing.footer.group.use', items: HEADER_PRIMARY }, ...HEADER_GROUPS].map((group) => (
                                <div key={group.id} className="min-w-0">
                                    <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{tx(group.titleKey)}</p>
                                    <ul>
                                        <NavList items={group.items} linkClass={cn(panelLink, 'min-h-10')} onNavigate={(id) => { closeMenu(); track(id); }} />
                                    </ul>
                                </div>
                            ))}
                        </nav>
                        <div className="border-t border-border p-4 sm:hidden">
                            <Button variant="outline" className="w-full" onClick={switchTheme}>
                                {themeIcon}
                                {t('header.toggleTheme')}
                            </Button>
                        </div>
                    </ScrollArea>
                </div>
                </Suspense>
            )}
        </header>
    );
}
