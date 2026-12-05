import { useTranslation } from 'react-i18next';
import { switchLanguage, languageItemHandlers } from '../../i18n/switchLanguage';
import { useUIStore } from '../../store/useUIStore';
import { useEffectiveTheme } from '../../hooks/useEffectiveTheme';
import { Button } from '../ui/button';
import { RouteLink } from '../Navigation/RouteLink';
import { SiteFooter } from '../SiteFooter';
import { StreamSearchBox } from '../StreamSearchBox';
import { MonitorPlay, MessageSquare, Layout, Zap, ArrowRight, Github, Twitch, Youtube, HelpCircle, BookOpen, Check, Trophy, Users, Laptop, Sun, Moon, Globe, ChevronDown } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '../ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion';
import { SEO } from '../SEO';
import { DISCORD_URL, GITHUB_REPO_URL } from '../../config/links';
import { guidePage } from '../../config/guides';
import { SUPPORTED_LANGUAGES } from '../../i18n/languages';

const MULTIVIEW_GUIDES = [
    { slug: 'watch-multiple-twitch-streams', labelKey: 'landing.guides.twitch' },
    { slug: 'watch-multiple-youtube-streams', labelKey: 'landing.guides.youtube' },
] as const;

// 「更多」下拉的外觀，與 ui/app-dialog 的 appMenuClass／appMenuItemClass 相同；
// 這裡抄一份而不 import，免得首頁首屏多載整組彈窗元件
const moreMenuClass = 'min-w-40 rounded-[10px] border-border bg-card p-1 text-foreground shadow-xl';
const moreItemClass = 'min-h-9 gap-2.5 rounded-md px-2 text-[13px]';

export function LandingPage() {
    const { t, i18n } = useTranslation();
    const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;
    const theme = useEffectiveTheme();
    const toggleTheme = useUIStore(s => s.toggleTheme);


    return (
        <>
        <div className="min-h-screen bg-background text-foreground flex flex-col overflow-x-hidden selection:bg-primary selection:text-primary-foreground">
            <SEO title={tx('seo:home.title')} description={tx('seo:home.description')} />
            <FaqJsonLd />

            {/* Header（寬度分段；容器內寬 = 斷點寬 − 32，依各語系文字寬度估算）
                - <sm：Logo 文字（可換行）＋ GitHub／主題／開始使用（與原本相同）
                - sm～lg（容器 608～736）：Logo 只留圖，平放「開台週表」「歌回」，其餘收進「更多」（含 GitHub）
                - lg～xl（容器 992）：Logo 文字與 GitHub 圖示回來，次要連結仍在「更多」
                - ≥xl（容器 1248）：全部平放；在 lg 就全平放，中、英文都會超出 992 */}
            <header className="fixed top-0 w-full z-50 border-b border-white/10 bg-background/80 backdrop-blur-md">
                <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                        <img src="/logo.png" alt="MultiStream Hub" width="40" height="40" className="w-10 h-10 shrink-0 rounded-lg shadow-lg" />
                        <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-gray-400 sm:hidden lg:inline lg:whitespace-nowrap">
                            MultiStream Hub
                        </span>
                    </div>
                    <nav className="flex shrink-0 items-center gap-1 lg:gap-2">
                        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="schedule">{tx('schedule:title')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="songs">{tx('songs:title')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="about">{t('landing.footer.about')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="instructions">{t('landing.footer.tutorial')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="faq">{t('landing.footer.faq')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <RouteLink to="support">{t('landing.footer.support', '支持我們')}</RouteLink>
                        </Button>
                        <Button asChild variant="ghost" size="sm" className="hidden xl:inline-flex text-muted-foreground hover:text-foreground text-sm">
                            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
                                Discord
                            </a>
                        </Button>
                        {/* 窄寬度的次要連結：Radix trigger 自帶 aria-haspopup="menu"；選項用 asChild 讓連結本身就是 menuitem */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm" className="hidden sm:inline-flex xl:hidden text-muted-foreground hover:text-foreground text-sm">
                                    {t('mobile.settings.more')}
                                    <ChevronDown className="size-3.5" aria-hidden="true" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className={moreMenuClass}>
                                <DropdownMenuItem asChild className={moreItemClass}>
                                    <RouteLink to="about">{t('landing.footer.about')}</RouteLink>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild className={moreItemClass}>
                                    <RouteLink to="instructions">{t('landing.footer.tutorial')}</RouteLink>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild className={moreItemClass}>
                                    <RouteLink to="faq">{t('landing.footer.faq')}</RouteLink>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild className={moreItemClass}>
                                    <RouteLink to="support">{t('landing.footer.support', '支持我們')}</RouteLink>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem asChild className={moreItemClass}>
                                    <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Discord</a>
                                </DropdownMenuItem>
                                {/* sm～lg 頂列的 GitHub 圖示收起，改放這裡 */}
                                <DropdownMenuItem asChild className={`${moreItemClass} lg:hidden`}>
                                    <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
                                        <Github className="size-4" aria-hidden="true" />
                                        GitHub
                                    </a>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <a
                            href={GITHUB_REPO_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="GitHub"
                            className="text-muted-foreground hover:text-foreground transition-colors p-2 sm:hidden lg:inline-flex"
                        >
                            <Github className="w-5 h-5" />
                        </a>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={toggleTheme}
                            aria-label={t('landing.aria.toggle_theme', '切換深色／淺色模式')}
                            className="text-muted-foreground hover:text-foreground transition-colors"
                        >
                            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                        </Button>
                        <Button asChild className="font-semibold">
                            <RouteLink to="canvas">{t('landing.start_button')}</RouteLink>
                        </Button>
                    </nav>
                </div>
            </header>

            {/* Hero Section */}
            <main className="flex-1 flex flex-col">
                <section className="relative pt-32 pb-20 md:pt-48 md:pb-32 overflow-hidden">
                    {/* Background Effects */}
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[500px] opacity-30 pointer-events-none">
                        <div className="absolute inset-0 bg-gradient-to-b from-primary/40 to-transparent blur-[100px] rounded-full" />
                    </div>

                    <div className="container mx-auto px-4 relative z-10 text-center">
                        <div className="animate-fade-in-up duration-700">
                            <h1 className="text-5xl md:text-7xl font-extrabold tracking-tight mb-6">
                                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-white via-gray-200 to-gray-400 pb-2">
                                    {t('landing.hero_title')}
                                </span>
                            </h1>
                            <p className="text-xl md:text-2xl text-muted-foreground max-w-3xl mx-auto mb-4 leading-relaxed">
                                {t('landing.hero_subtitle')}
                            </p>

                            {/* 規格一行（免費/免註冊/16 路/音量/聊天室）；完整 GEO 定義段移到截圖下方獨立區塊，首屏不堆字 */}
                            <p className="text-sm md:text-base text-muted-foreground/70 max-w-2xl mx-auto mb-10 tracking-wide">
                                {t('landing.hero_brief')}
                            </p>

                            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                                <Button
                                    asChild
                                    size="lg"
                                    className="h-14 px-8 text-lg rounded-full group bg-primary hover:bg-primary/90 shadow-lg shadow-primary/25 transition-all hover:scale-105"
                                >
                                    <RouteLink to="canvas" id="landing-start-btn">
                                        {t('landing.start_button')}
                                        <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
                                    </RouteLink>
                                </Button>
                            </div>

                            {/* 快速入口：貼網址或搜尋頻道直接開始（與動態島搜尋同一套，成功後導向 /canvas） */}
                            <div className="mt-6 flex justify-center">
                                <StreamSearchBox size="lg" navigateToCanvas />
                            </div>
                        </div>

                        {/* Feature Preview / UI Mockup placeholder */}
                        {/* min-h 預留 hero mockup 空間，避免下方 features 區段 fade-in 動畫造成 layout shift（CLS） */}
                        {/* 不加淡入動畫：這張圖是 LCP 元素，從 opacity 0 開始會延後 LCP 的 render（2026-09 PageSpeed） */}
                        <div className="mt-20 relative min-h-[260px] md:min-h-[400px]">
                            <div className="relative rounded-xl border border-white/10 bg-black/40 backdrop-blur-sm shadow-2xl p-2 md:p-4 max-w-5xl mx-auto overflow-hidden">
                                {/* 真實產品截圖（3 直播 + 3 聊天室）；近 LCP 元素故 eager + fetchpriority high */}
                                <img
                                    src="/screenshots/canvas-hero.webp"
                                    // 1200w：桌機 DPR1（sizes 1024px）原本只能跳到 1600w（111 KB），改抓 65 KB
                                    srcSet="/screenshots/canvas-hero-800.webp 800w, /screenshots/canvas-hero-1200.webp 1200w, /screenshots/canvas-hero.webp 1600w"
                                    sizes="(max-width: 1024px) 100vw, 1024px"
                                    alt={t('landing.hero_screenshot_alt', 'MultiStream Hub 畫布同時播放三個直播視窗與聊天室')}
                                    width={1600}
                                    height={900}
                                    loading="eager"
                                    decoding="async"
                                    // elementtiming：src/main.tsx 等這張圖畫出來才啟動主程式（它是手機 LCP 元素，常比 FCP 晚）
                                    {...({ fetchpriority: 'high', elementtiming: 'lcp-hero' } as Record<string, string>)}
                                    className="w-full h-auto rounded-lg border border-white/5"
                                />
                            </div>
                        </div>
                    </div>
                </section>

                {/* GEO 定義段：含規格數字的可引用描述（供搜尋/AI 引擎摘錄），獨立成區塊、有 H2，不擠在 Hero */}
                <section className="py-14 md:py-16 border-t border-white/5">
                    <div className="container mx-auto px-4 max-w-3xl">
                        <h2 className="text-2xl md:text-3xl font-bold mb-4 text-center">{t('landing.what_title')}</h2>
                        <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                            {t('landing.hero_definition')}
                        </p>
                        {/* 首頁直連兩篇多視窗教學：只靠 /instructions 轉一層時 Google 遲遲沒收錄（2026-12） */}
                        <ul className="mt-5 flex flex-col items-center gap-1">
                            {MULTIVIEW_GUIDES.map(({ slug, labelKey }) => (
                                <li key={slug}>
                                    <Button asChild variant="link" className="h-auto whitespace-normal text-center text-balance underline text-primary">
                                        <RouteLink to={guidePage(slug)}>{t(labelKey)}</RouteLink>
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                {/* Features Section */}
                <section className="py-20 bg-secondary/20">
                    <div className="container mx-auto px-4">
                        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
                            <FeatureCard
                                icon={<MonitorPlay className="w-8 h-8 text-blue-400" />}
                                title={t('landing.feature.multiview')}
                                desc={t('landing.feature.multiview_desc')}
                                delay="0"
                            />
                            <FeatureCard
                                icon={<MessageSquare className="w-8 h-8 text-green-400" />}
                                title={t('landing.feature.chat')}
                                desc={t('landing.feature.chat_desc')}
                                delay="100"
                            />
                            <FeatureCard
                                icon={<Layout className="w-8 h-8 text-purple-400" />}
                                title={t('landing.feature.layout')}
                                desc={t('landing.feature.layout_desc')}
                                delay="200"
                            />
                            <FeatureCard
                                icon={<Zap className="w-8 h-8 text-yellow-400" />}
                                title={t('landing.feature.performance')}
                                desc={t('landing.feature.performance_desc')}
                                delay="300"
                            />
                        </div>
                    </div>
                </section>

                {/* Use Cases Section */}
                <section className="py-20 bg-background relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-primary/5 rounded-full blur-[100px] pointer-events-none" />
                    <div className="container mx-auto px-4 relative z-10">
                        <div className="text-center mb-16">
                            <h2 className="text-3xl md:text-4xl font-bold mb-4">{t('landing.usecases.title')}</h2>
                        </div>
                        <div className="grid md:grid-cols-3 gap-8">
                            <UseCaseCard
                                icon={<Trophy className="w-10 h-10 text-yellow-500" />}
                                title={t('landing.usecases.esports')}
                                desc={t('landing.usecases.esports_desc')}
                                delay="0"
                            />
                            <UseCaseCard
                                icon={<Users className="w-10 h-10 text-pink-500" />}
                                title={t('landing.usecases.collabs')}
                                desc={t('landing.usecases.collabs_desc')}
                                delay="100"
                            />
                            <UseCaseCard
                                icon={<Laptop className="w-10 h-10 text-blue-500" />}
                                title={t('landing.usecases.multitasking')}
                                desc={t('landing.usecases.multitasking_desc')}
                                delay="200"
                            />
                        </div>
                    </div>
                </section>

                {/* How it Works Section */}
                <section className="py-20 border-y border-white/5">
                    <div className="container mx-auto px-4">
                        <h2 className="text-3xl font-bold text-center mb-16">{t('landing.howto.title')}</h2>
                        <div className="grid md:grid-cols-3 gap-8 relative">
                            {/* Connecting Line (Mobile Hidden) */}
                            <div className="hidden md:block absolute top-12 left-[20%] right-[20%] h-0.5 bg-gradient-to-r from-transparent via-primary/50 to-transparent" />

                            <HowToStep
                                step="1"
                                icon={<BookOpen className="w-6 h-6" />}
                                title={t('landing.howto.step1')}
                                desc={t('landing.howto.step1_desc')}
                            />
                            <HowToStep
                                step="2"
                                icon={<Layout className="w-6 h-6" />}
                                title={t('landing.howto.step2')}
                                desc={t('landing.howto.step2_desc')}
                            />
                            <HowToStep
                                step="3"
                                icon={<MonitorPlay className="w-6 h-6" />}
                                title={t('landing.howto.step3')}
                                desc={t('landing.howto.step3_desc')}
                            />
                        </div>
                    </div>
                </section>

                {/* Supported Platforms Section */}
                <section className="py-20 relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background/50 pointer-events-none" />
                    <div className="container mx-auto px-4 relative z-10 text-center">
                        <h2 className="text-3xl md:text-4xl font-bold mb-12 text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-red-600">
                            {t('landing.platforms.title')}
                        </h2>
                        <div className="flex flex-col md:flex-row items-center justify-center gap-12 font-bold mb-12">
                            {/* Twitch */}
                            <div className="flex flex-col items-center gap-4 group">
                                <div className="p-6 rounded-2xl bg-[#9146FF]/10 border border-[#9146FF]/20 flex items-center justify-center shadow-lg shadow-purple-900/10 group-hover:scale-110 transition-transform duration-300">
                                    <Twitch className="w-16 h-16 text-[#9146FF]" />
                                </div>
                                <span className="text-xl text-[#9146FF]">{t('landing.platforms.twitch')}</span>
                            </div>

                            <div className="text-4xl text-muted-foreground/30 font-light">+</div>

                            {/* YouTube */}
                            <div className="flex flex-col items-center gap-4 group">
                                <div className="p-6 rounded-2xl bg-[#FF0000]/10 border border-[#FF0000]/20 flex items-center justify-center shadow-lg shadow-red-900/10 group-hover:scale-110 transition-transform duration-300">
                                    <Youtube className="w-16 h-16 text-[#FF0000]" />
                                </div>
                                <span className="text-xl text-[#FF0000]">{t('landing.platforms.youtube')}</span>
                            </div>
                        </div>
                        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
                            {t('landing.platforms.desc')}
                        </p>
                    </div>
                </section>

                {/* Privacy & Stats */}
                <section className="py-20 bg-secondary/10">
                    <div className="container mx-auto px-4">
                        <div className="grid md:grid-cols-2 gap-12 items-center">
                            <div className="order-2 md:order-1">
                                <div className="bg-card/30 rounded-2xl p-8 border border-white/5 relative overflow-hidden">
                                    <div className="absolute top-0 right-0 p-4 opacity-10">
                                        <Layout className="w-40 h-40" />
                                    </div>
                                    <div className="relative z-10 space-y-4">
                                        <div className="flex items-center gap-3 text-green-400 mb-6">
                                            <div className="p-2 bg-green-400/10 rounded-full">
                                                <Zap className="w-6 h-6" />
                                            </div>
                                            <span className="font-semibold tracking-wider text-sm uppercase">{t('landing.privacy.eyebrow')}</span>
                                        </div>
                                        <h3 className="text-2xl font-bold">{t('landing.privacy.title')}</h3>
                                        <p className="text-muted-foreground leading-relaxed">
                                            {t('landing.privacy.desc')}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <div className="order-1 md:order-2 space-y-6">
                                <h3 className="text-3xl font-bold mb-4">{t('landing.favorites.title')}</h3>
                                <p className="text-lg text-muted-foreground mb-6">
                                    {t('landing.favorites.desc')}
                                </p>
                                <ul className="space-y-4">
                                    <li className="flex items-center gap-3">
                                        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary">
                                            <Check className="w-4 h-4" />
                                        </div>
                                        <span className="text-foreground/80">{t('landing.favorites.feature1')}</span>
                                    </li>
                                    <li className="flex items-center gap-3">
                                        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary">
                                            <Check className="w-4 h-4" />
                                        </div>
                                        <span className="text-foreground/80">{t('landing.favorites.feature2')}</span>
                                    </li>
                                    <li className="flex items-center gap-3">
                                        <div className="flex items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary">
                                            <Check className="w-4 h-4" />
                                        </div>
                                        <span className="text-foreground/80">{t('landing.favorites.feature3')}</span>
                                    </li>

                                </ul>
                            </div>
                        </div>
                    </div>
                </section>

                {/* FAQ Section */}
                <section className="py-20 border-t border-white/5">
                    <div className="container mx-auto px-4 max-w-3xl">
                        <div className="text-center mb-12">
                            <h2 className="text-3xl font-bold flex items-center justify-center gap-2">
                                <HelpCircle className="w-8 h-8 text-primary" />
                                {t('landing.faq.title')}
                            </h2>
                        </div>
                        <Accordion type="single" collapsible className="w-full">
                            <AccordionItem value="item-brave">
                                <AccordionTrigger>{t('landing.faq.q_brave')}</AccordionTrigger>
                                <AccordionContent className="text-muted-foreground">
                                    {t('landing.faq.a_brave')}
                                    <Button asChild variant="link" className="px-1 h-auto text-primary">
                                        <RouteLink to="faq">{t('landing.faq.brave_link')}</RouteLink>
                                    </Button>
                                </AccordionContent>
                            </AccordionItem>
                            <AccordionItem value="item-1">
                                <AccordionTrigger>{t('landing.faq.q1')}</AccordionTrigger>
                                <AccordionContent className="text-muted-foreground">
                                    {t('landing.faq.a1')}
                                </AccordionContent>
                            </AccordionItem>
                            <AccordionItem value="item-2">
                                <AccordionTrigger>{t('landing.faq.q2')}</AccordionTrigger>
                                <AccordionContent className="text-muted-foreground">
                                    {t('landing.faq.a2')}
                                </AccordionContent>
                            </AccordionItem>
                            <AccordionItem value="item-3">
                                <AccordionTrigger>{t('landing.faq.q3')}</AccordionTrigger>
                                <AccordionContent className="text-muted-foreground">
                                    {t('landing.faq.a3')}
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>
                </section>

                {/* CTA Section */}
                <section className="py-32 relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-t from-primary/10 via-transparent to-transparent opacity-50" />
                    <div className="container mx-auto px-4 text-center relative z-10">
                        <h2 className="text-4xl md:text-5xl font-bold mb-8">
                            {t('landing.cta.title')}
                        </h2>
                        <p className="text-xl text-muted-foreground mb-12 max-w-2xl mx-auto">
                            {t('landing.cta.desc')}
                        </p>
                        <Button
                            asChild
                            size="lg"
                            className="h-16 px-10 text-xl rounded-full shadow-2xl shadow-primary/30 hover:scale-105 transition-transform"
                        >
                            <RouteLink to="canvas">{t('landing.start_button')}</RouteLink>
                        </Button>
                    </div>
                </section>
            </main>

            <SiteFooter className="mt-0" analyticsCategory="LandingPage">
                {/* 語言切換:首頁沒有 StaticPageHeader,切換器放頁尾 */}
                <Select value={i18n.language} onValueChange={switchLanguage}>
                    <SelectTrigger aria-label={t('landing.aria.language', '選擇語言')} className="w-[140px] h-9 bg-background/50 border-white/10">
                        <div className="flex items-center gap-2">
                            <Globe className="w-4 h-4" />
                            <SelectValue />
                        </div>
                    </SelectTrigger>
                    <SelectContent>
                        {SUPPORTED_LANGUAGES.map((lang) => (
                            <SelectItem key={lang.value} value={lang.value} {...languageItemHandlers(lang.value)}>
                                {lang.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </SiteFooter>
        </div>
        </>
    );
}

function FeatureCard({ icon, title, desc, delay }: { icon: React.ReactNode, title: string, desc: string, delay: string }) {
    return (
        <div
            className="p-6 rounded-2xl bg-card/50 border border-white/5 hover:border-primary/50 hover:bg-card transition-all duration-300 hover:-translate-y-1 group animate-fade-in-up"
            style={{ animationDelay: `${delay}ms` }}
        >
            <div className="mb-4 p-3 rounded-lg bg-secondary/50 inline-block group-hover:scale-110 transition-transform duration-300">
                {icon}
            </div>
            {/* h2：features 是 hero(h1)後的第一個內容區段，用 h2 避免 heading 跳級（a11y heading-order） */}
            <h2 className="text-xl font-bold mb-2 text-foreground">{title}</h2>
            <p className="text-muted-foreground leading-relaxed">{desc}</p>
        </div>
    );
}

function HowToStep({ step, icon, title, desc }: { step: string, icon: React.ReactNode, title: string, desc: string }) {
    return (
        <div className="relative text-center group">
            <div className="w-16 h-16 mx-auto rounded-full bg-secondary border border-white/10 flex items-center justify-center mb-6 relative z-10 group-hover:scale-110 group-hover:bg-primary group-hover:border-primary transition-all duration-300">
                <div className="text-foreground group-hover:text-white transition-colors duration-300">
                    {icon}
                </div>
                <div className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold border-2 border-background">
                    {step}
                </div>
            </div>
            <h3 className="text-xl font-bold mb-2">{title}</h3>
            <p className="text-muted-foreground">{desc}</p>
        </div>
    )
}

function UseCaseCard({ icon, title, desc, delay }: { icon: React.ReactNode, title: string, desc: string, delay: string }) {
    return (
        <div
            className="group relative p-8 rounded-2xl bg-secondary/30 border border-white/5 hover:bg-secondary/50 transition-all duration-300 animate-fade-in-up overflow-hidden"
            style={{ animationDelay: `${delay}ms` }}
        >
            <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:scale-150 transition-transform duration-500 pointer-events-none">
                {icon}
            </div>
            <div className="relative z-10">
                <div className="mb-6 p-4 rounded-xl bg-background/50 inline-block border border-white/5 shadow-sm group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300">
                    {icon}
                </div>
                <h3 className="text-2xl font-bold mb-3">{title}</h3>
                <p className="text-muted-foreground leading-relaxed">{desc}</p>
            </div>
        </div>
    );
}

// FAQPage JSON-LD：對應本頁可見的 FAQ 手風琴(landing.faq.q1–q3),讓 Google 有機會在 SERP 顯示富摘要。
// i18n 切換語言時會 re-render，schema 內容跟著切到對應語言版本。
// /faq 頁有自己完整的 FAQPage JSON-LD(FAQPage.tsx 經 SEO 元件注入)。
function FaqJsonLd() {
    const { t } = useTranslation('common');
    const data = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [1, 2, 3].map(n => ({
            '@type': 'Question',
            name: t(`landing.faq.q${n}`),
            acceptedAnswer: {
                '@type': 'Answer',
                text: t(`landing.faq.a${n}`),
            },
        })),
    };
    // Escape `<` 為 `<`，避免 i18n 內容若含 `</script>` 破壞 close tag（Google 官方建議）
    const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: safeJson }}
        />
    );
}
