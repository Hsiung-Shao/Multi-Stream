const faq = {
    'tipLabel': '提示',
    'title': '常见问题 (FAQ)',
    'header_title': '常见问题与疑难解答',
    'header_subtitle': '播放问题、性能调校与数据存储的常见疑问，都在这里找到解答。',

    'cat_compat': '播放与兼容性',
    'cat_compat_blurb': '浏览器、平台与播放相关的疑难解答。',
    'cat_usage': '性能与数据',
    'cat_usage_blurb': '性能调校、数据存储与布局占位的常见疑问。',

    'items.brave_twitch.title': 'Brave 浏览器 Twitch 无法播放',
    'items.brave_twitch.content': '由于 Brave 浏览器的隐私保护机制，Twitch 的反机器人系统 (Kasada) 会检测到 Brave 的浏览器标识并拒绝请求，导致 Twitch 串流无法正常播放（画面卡住或显示错误）。此问题可通过安装 ModHeader 扩展程序，覆写浏览器标识来解决。',
    'items.brave_twitch.install_btn': '安装 ModHeader 扩展程序',
    'items.brave_twitch.download_btn': '下载配置文件 (twitch.json)',
    'items.brave_twitch.step0': '在浏览器的扩展程序列表中找到已安装的 ModHeader 插件',
    'items.brave_twitch.step1': '打开 ModHeader，点击右上方的菜单按钮（三个点图标）',
    'items.brave_twitch.step2': '在菜单中找到并点击「Import profile」',
    'items.brave_twitch.step3': '点击「Load file」按钮，选择刚刚下载的 twitch.json 配置文件导入',
    'items.brave_twitch.tip': '导入完成后，刷新 Twitch 页面即可正常播放。此设置仅影响 Twitch 相关请求的浏览器标识，不会影响其他网站的正常使用。',

    'items.youtube_playback.title': '为什么 YouTube 视频无法播放？',
    'items.youtube_playback.content': '部分 YouTube 视频或直播可能被创作者设定为“不允许嵌入播放”，这类内容无法在第三方平台播放。',

    'items.platform_support.title': '支持哪些平台？',
    'items.platform_support.content': '支持 Twitch、YouTube 与 Kick 直播。Twitch 与 YouTube 功能完整；Kick 可以粘贴频道网址观看和阅读聊天室，部分功能有限制，请看「Kick 直播有哪些限制？」。',

    'items.kick.title': 'Kick 直播有哪些限制？',
    'items.kick.content': 'Kick 的播放器不允许其他网站控制，所以有几件事和 Twitch、YouTube 不同：\n• 添加方式：粘贴频道网址，例如 kick.com/频道名。只输入名称会当成 Twitch 频道；录像与剪辑不支持。\n• 音量：请在 Kick 播放器里调整，本站的音量推杆与总音量调不到它。\n• 静音：媒体控制里不会列出 Kick，请直接在 Kick 播放器里按静音。「全部静音」、总音量调到 0，以及光标停在窗口上按 M 也能让它静音，但播放器会重新加载，约中断 2 秒。您在 Kick 播放器里按过静音或开过声音，本站不会知道，所以 M 有时要按两次。\n• 聊天室：可以阅读；要发言请在新窗口打开聊天室并登录 Kick。\n• 收藏与开播检测目前不支持 Kick。',

    'items.live_detection.title': '开播检测方式',
    'items.live_detection.content': '系统会在进入网站时、进入画布时以及之后每 25 分钟，自动检查您收藏的 Twitch 与 YouTube 频道是否正在直播；在设置里打开「后台自动检测直播状态」则改为每 5 分钟一次。检测到开播时，收藏管理的列表会显示绿点；动态岛的收藏面板则标红点，有取得到时一并显示观看人数。YouTube 频道有节流，开播后最慢可能要 15 分钟以上才会亮起。',

    'items.performance.title': '如何改善性能问题？',
    'items.performance.content': '同时播放多个高画质直播会消耗大量 CPU 与网络带宽。本站没有统一的画质设置，请用各播放器自己的齿轮菜单降低画质，或减少同时播放的数量；同时播放 2 路以上 YouTube 时，可以按提醒上的「暂停其他 YouTube 串流」。标签页在后台超过 30 秒时，Twitch 会自动降到最低画质。按 F3 可以打开性能面板，查看帧率与内存。',

    'items.data_saved.title': '我的设置会被保存吗？',
    'items.data_saved.content': '收藏、收藏列表、标签、设置与自定义布局会保存在你的浏览器里，下次访问时仍在。正在观看的画布则不会永久保存：刷新后画布会清空，10 分钟内回来会询问是否恢复上次的观看画面。要换设备，可以登录账号，让收藏、分类与标签同步到云端（设置与自定义布局不会同步）；也可以到「收藏管理 → 设置 → 导入与备份」导出备份文件，把全部数据搬过去（备份文件也包含自定义布局）。',
    'items.login_optional.title': '一定要登录吗？',
    'items.login_optional.content': '不用。不登录也能使用全部观看功能，收藏与设置只存在这个浏览器。登录（Twitch、Google 或 Discord）只多了三件事：收藏、分类与标签跨设备同步、在合并聊天室用 Twitch 账号发言，以及「我的投稿」。详见教程〈账号与云端收藏同步〉。',
    'items.cloud_vs_backup.title': '云端同步和备份文件有什么不同？',
    'items.cloud_vs_backup.content': '云端同步要登录，会自动进行，只含收藏、分类与标签。备份文件要手动下载与导入，范围比较大（也含设置、自定义布局与歌单），导入时会覆盖那台设备上的现有数据（歌单例外，只会并入）。两者可以并用：登录中导入备份不会删除云端收藏，云端有、备份里没有的收藏，会在下次同步后回到这台设备。',
    'items.signed_out.title': '为什么我被退出登录了？',
    'items.signed_out.content': '同一个账号同时只能在一个设备登录。在新设备登录时，其他设备会被退出登录；被退出登录的那台切回标签页后，账号区会显示「你的账号已在其他设备登录，这台已退出登录」。收藏仍留在这台的浏览器，重新登录就会继续同步。',
    'items.two_factor.title': '怎么保护账号？手机丢失怎么办？',
    'items.two_factor.content': '到「设置 → 账号」开启两步验证：用验证器 App 扫描二维码、输入 6 位数字，再把只显示一次的 8 组备用码存好。之后每次登录都要输入验证码才算完成；不登录也能看直播。手机丢失时，在登录页选「拿不到验证码？改用备用码」，一组就能解除两步验证，之后再重新开启。备用码也丢失的话，无法自动解除，请来信联系。',

    'items.empty_window.title': '空白视窗的用法',
    'items.empty_window.content': '在动态岛按「+」，选择「新增组合」（串流＋聊天室）、「新增串流窗口」或「新增聊天室窗」，画布上会多出空白窗口，可以先占位规划排版。空白的串流窗口里有搜索框，也能从下拉菜单挑一个正在直播的收藏频道；空白的聊天室窗口则从画布上的直播中挑一路显示其聊天室。',

    'items.youtube_search.title': '为什么有些 YouTube 频道搜索不到？',
    'items.youtube_search.content': '动态岛搜索框的 YouTube 频道搜索，是从本站已收录的频道名单中比对，并不是实时搜索整个 YouTube。若搜索不到，通常代表该频道尚未被本站收录，可以到开播周表推荐添加。选择搜索结果后，系统会先检查该频道是否正在直播：正在直播就直接加入画布，没有直播则加入收藏，等开播后再从收藏列表加载。',
    'items.youtube_search.tip': '若想看的频道一直搜索不到，欢迎到 Discord 回报，我们会将它补进收录名单。',
    'items.cookie_window.title': '为什么我看到的是 Google 的 Cookie 窗口？',
    'items.cookie_window.content': '在欧洲经济区、英国与瑞士，询问 Cookie 同意的是 Google 提供的同意工具，不是本站自己的横幅；其他地区则是本站的横幅。所在地区由 Cloudflare 根据你的 IP 地址判断，本站不保存。两种窗口决定的是同一件事：要不要启用 Google Analytics 与广告 Cookie，拒绝也不影响观看功能。之后想更改，到「设置 → 导入与备份」按「管理 Cookie 选项」，就会重新打开 Google 的同意工具。详见隐私政策第 5.5 节。',
    'items.songs.title': '歌回播放列表是什么？',
    'items.songs.content': '歌回播放列表（/songs）把台湾 VTuber 歌回里的歌一首一首拆开，可以挑歌连续播放、建立自己的歌单，再用一条链接分享给朋友。视频用 YouTube 官方嵌入播放器播放，不用登录；自己建的歌单存在这个浏览器里，备份文件也会一起带走。知道某场歌回每首歌的时间，可以到 /songs/submit 投稿。',
    'items.reports.title': '数据报告是什么？',
    'items.reports.content': '数据报告（/reports）是用本站开播周表自己收集的数据写成的原创分析，例如台湾 VTuber 几点开播、每年出道多少人、频道成长有多快。每篇都写明数据期间、数据从哪里来，以及有哪些限制。报告正文目前只有繁体中文与英文。',
  // —— i18n 修補：design 改版新增 key，各語言在地化 ——
  'cat_all': '全部',
  'support_eyebrow': '支持',
  'search_placeholder': '搜索问题，例如「Brave」、「性能」、「YouTube」…',
  'search_found': '找到 {{count}} 条符合「{{query}}」的问题',
  'search_none': '没有符合「{{query}}」的问题',
  'empty_title': '找不到相关问题',
  'empty_desc': '换个关键字试试，或直接到 Discord 问我们。',
  'cta_title': '还是没找到答案？',
  'cta_desc': '加入 Discord 社区问我们，我们很乐意帮忙。',
  'cta_discord': '加入 Discord',
  'foot_home': '首页',
  'foot_about': '关于',
  'foot_privacy': '隐私权政策',
    'search_clear': '清除搜索',
};

export default faq;
