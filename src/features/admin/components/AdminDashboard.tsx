/**
 * Admin 後台主框架:頂部 header(標題 + Tabs + 動作鈕)+ 八個分頁。
 *
 * 分頁:總覽(統計儀表板)/ 回饋(列表+篩選)/ 體驗(滿意度、好用與卡住、舊 NPS)/ 公告(CRUD+預覽)/
 * 投稿(使用者推薦的新 VTuber 審核)/ 回報(VTuber、場次、名冊資料錯誤)/ 已知問題(公開狀態頁 /status 的條目)/
 * 歌回(公開頁 /songs 的歌回影片與時間軸)。
 * 各分頁自行管理自己的資料與篩選 state;這裡只負責佈局與全域動作(重新整理/登出)。
 */

import { useState } from 'react';
import { LayoutDashboard, MessagesSquare, Star, Megaphone, LogOut, RefreshCw, UserPlus, Flag, Activity, Music } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../../components/ui/tabs';
import { Button } from '../../../components/ui/button';
import { OverviewTab } from './OverviewTab';
import { FeedbackTab, type FeedbackJump } from './FeedbackTab';
import type { FeedbackFilter } from '../types';
import { RatingsTab } from './RatingsTab';
import { AnnouncementsTab } from './AnnouncementsTab';
import { ContributionsTab } from './ContributionsTab';
import { ReportsTab } from './ReportsTab';
import { KnownIssuesTab } from './KnownIssuesTab';
import { AdminSongsTab } from './AdminSongsTab';
import { useRefetchOnAdminTokenChange } from '../hooks/useAdminSubmissions';

export function AdminDashboard({ onLogout }: { onLogout: () => void }) {
    const queryClient = useQueryClient();
    useRefetchOnAdminTokenChange();
    // 受控：歌回分頁要知道自己是否顯示中（forceMount 下 YouTube 播放器只能在顯示時掛載）
    const [tab, setTab] = useState('overview');
    const [jump, setJump] = useState<FeedbackJump | null>(null);

    const openFeedback = (filter: Partial<FeedbackFilter>) => {
        setJump((prev) => ({ seq: (prev?.seq ?? 0) + 1, filter }));
        setTab('feedback');
    };

    const handleRefresh = () => {
        queryClient.invalidateQueries();
    };

    return (
        <div className="min-h-screen bg-background text-foreground">
            <Tabs value={tab} onValueChange={setTab} className="gap-0">
                {/* Header */}
                <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-xl">
                    <div className="max-w-6xl mx-auto px-4 sm:px-5 h-14 flex items-center gap-3">
                        <h1 className="hidden md:block text-[14px] font-semibold tracking-tight whitespace-nowrap">
                            MultiStream Admin
                        </h1>
                        <TabsList className="h-9">
                            <TabsTrigger value="overview" className="px-2.5 text-[13px]">
                                <LayoutDashboard className="size-3.5" />
                                <span className="hidden sm:inline">總覽</span>
                            </TabsTrigger>
                            <TabsTrigger value="feedback" className="px-2.5 text-[13px]">
                                <MessagesSquare className="size-3.5" />
                                <span className="hidden sm:inline">回饋</span>
                            </TabsTrigger>
                            <TabsTrigger value="ratings" className="px-2.5 text-[13px]">
                                <Star className="size-3.5" />
                                <span className="hidden sm:inline">體驗</span>
                            </TabsTrigger>
                            <TabsTrigger value="announcements" className="px-2.5 text-[13px]">
                                <Megaphone className="size-3.5" />
                                <span className="hidden sm:inline">公告</span>
                            </TabsTrigger>
                            <TabsTrigger value="contributions" className="px-2.5 text-[13px]">
                                <UserPlus className="size-3.5" />
                                <span className="hidden sm:inline">投稿</span>
                            </TabsTrigger>
                            <TabsTrigger value="reports" className="px-2.5 text-[13px]">
                                <Flag className="size-3.5" />
                                <span className="hidden sm:inline">回報</span>
                            </TabsTrigger>
                            <TabsTrigger value="issues" className="px-2.5 text-[13px]">
                                <Activity className="size-3.5" />
                                <span className="hidden sm:inline">已知問題</span>
                            </TabsTrigger>
                            <TabsTrigger value="songs" className="px-2.5 text-[13px]">
                                <Music className="size-3.5" />
                                <span className="hidden sm:inline">歌回</span>
                            </TabsTrigger>
                        </TabsList>
                        <div className="ml-auto flex items-center gap-1">
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={handleRefresh}
                                title="重新整理"
                                className="size-8 text-muted-foreground hover:text-foreground"
                            >
                                <RefreshCw className="size-3.5" />
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onLogout}
                                title="登出"
                                className="size-8 text-muted-foreground hover:text-foreground"
                            >
                                <LogOut className="size-3.5" />
                            </Button>
                        </div>
                    </div>
                </header>

                {/* forceMount + inactive 隱藏:切換 tab 不卸載內容,
                    保留各分頁的篩選/分頁/詳情等 local state(對齊舊版行為) */}
                <main className="max-w-6xl mx-auto w-full px-4 sm:px-5 py-5">
                    <TabsContent value="overview" forceMount className="data-[state=inactive]:hidden">
                        <OverviewTab onOpenFeedback={openFeedback} />
                    </TabsContent>
                    <TabsContent value="feedback" forceMount className="data-[state=inactive]:hidden">
                        <FeedbackTab jump={jump} />
                    </TabsContent>
                    <TabsContent value="ratings" forceMount className="data-[state=inactive]:hidden">
                        <RatingsTab />
                    </TabsContent>
                    <TabsContent value="announcements" forceMount className="data-[state=inactive]:hidden">
                        <AnnouncementsTab />
                    </TabsContent>
                    <TabsContent value="contributions" forceMount className="data-[state=inactive]:hidden">
                        <ContributionsTab />
                    </TabsContent>
                    <TabsContent value="reports" forceMount className="data-[state=inactive]:hidden">
                        <ReportsTab />
                    </TabsContent>
                    <TabsContent value="issues" forceMount className="data-[state=inactive]:hidden">
                        <KnownIssuesTab />
                    </TabsContent>
                    <TabsContent value="songs" forceMount className="data-[state=inactive]:hidden">
                        <AdminSongsTab active={tab === 'songs'} />
                    </TabsContent>
                </main>
            </Tabs>
        </div>
    );
}
