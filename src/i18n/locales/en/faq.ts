const faq = {
    'tipLabel': 'Tip',
    'title': 'FAQ',
    'header_title': 'FAQ & Troubleshooting',
    'header_subtitle': 'Answers to common questions about playback, performance, and data storage.',

    'cat_compat': 'Playback & Compatibility',
    'cat_compat_blurb': 'Troubleshooting for browsers, platforms, and playback issues.',
    'cat_usage': 'Performance & Data',
    'cat_usage_blurb': 'Common questions about performance tuning, data storage, and layout placeholders.',

    'items.brave_twitch.title': 'Twitch Not Working on Brave Browser',
    'items.brave_twitch.content': 'Due to Brave\'s privacy protection, Twitch\'s anti-bot system (Kasada) detects the Brave browser signature and rejects requests, causing Twitch streams to fail (frozen screen or errors). This can be fixed by installing the ModHeader extension to override the browser signature.',
    'items.brave_twitch.install_btn': 'Install ModHeader Extension',
    'items.brave_twitch.download_btn': 'Download Profile (twitch.json)',
    'items.brave_twitch.step0': 'Find the installed ModHeader extension in your browser\'s extension list',
    'items.brave_twitch.step1': 'Open ModHeader and click the menu button (three dots icon) in the top right',
    'items.brave_twitch.step2': 'Find and click "Import profile" in the menu',
    'items.brave_twitch.step3': 'Click "Load file" and select the downloaded twitch.json profile to import',
    'items.brave_twitch.tip': 'After importing, refresh the Twitch page to start streaming normally. This setting only affects browser signatures for Twitch-related requests and won\'t impact other websites.',

    'items.youtube_playback.title': 'Why won\'t YouTube videos play?',
    'items.youtube_playback.content': 'Some YouTube videos or streams are restricted from embedding by content creators and cannot be played on third-party platforms.',

    'items.platform_support.title': 'Which platforms are supported?',
    'items.platform_support.content': 'Twitch, YouTube and Kick live streams. Twitch and YouTube have the full feature set. For Kick you can paste a channel URL to watch and read chat, with some limits: see “What are the limits for Kick streams?”.',

    'items.kick.title': 'What are the limits for Kick streams?',
    'items.kick.content': 'Kick does not let other sites control its player, so a few things work differently from Twitch and YouTube:\n• Adding: paste a channel URL such as kick.com/channel. A name on its own is treated as a Twitch channel. Past broadcasts and clips are not supported.\n• Volume: adjust it inside the Kick player. Our volume faders and master volume cannot reach it.\n• Mute: Kick is not listed in media controls, so mute it inside the Kick player. “Mute all”, setting the master volume to 0, and hovering the window and pressing M also mute it, but the player reloads, which takes about 2 seconds. If you muted or unmuted inside the Kick player, this site cannot tell, so you may need to press M twice.\n• Chat: you can read it here. To send messages, open chat in a new window and sign in to Kick there.\n• Favorites and live detection do not support Kick yet.',

    'items.live_detection.title': 'Live Detection',
    'items.live_detection.content': 'Your favorite Twitch and YouTube channels are checked automatically when you open the site, when you enter the canvas and every 25 minutes after that; turning on “Auto-detect live status in background” in settings checks every 5 minutes instead. Live channels show a green dot in Favorites Manager and a red dot in the favorites panel on the dynamic island, with the viewer count when it is available. YouTube channels are throttled, so one can take 15 minutes or more to show as live after going live.',

    'items.performance.title': 'How to improve performance?',
    'items.performance.content': 'Playing several high-quality streams at once uses a lot of CPU and bandwidth. There is no site-wide quality setting — lower the quality from each player’s own gear menu, or play fewer streams at once; when 2 or more YouTube streams are playing, use “Pause Others” on the warning. Twitch drops to the lowest quality automatically after the tab has been in the background for 30 seconds. Press F3 for a performance panel showing frame rate and memory.',

    'items.data_saved.title': 'Are my settings saved?',
    'items.data_saved.content': 'Your favorites, lists, tags, settings and custom layouts are saved in your browser and are still there next time. The canvas you are watching is not saved permanently: reloading clears it, and if you come back within 10 minutes you are asked whether to restore your last session. To move to another device, you can sign in so your favorites, lists and tags sync to the cloud (settings and custom layouts are not synced), or export a backup file under Favorites Manager → Settings → Import and backup to carry everything over (the backup includes your custom layouts).',
    'items.login_optional.title': 'Do I have to sign in?',
    'items.login_optional.content': 'No. Every viewing feature works without signing in, and favorites and settings stay in this browser. Signing in (with Twitch, Google or Discord) only adds three things: favorites, lists and tags syncing across devices, chatting in merged chat with your Twitch account, and “My submissions”. See the guide “Account and Cloud Favorites Sync”.',
    'items.cloud_vs_backup.title': 'How is cloud sync different from a backup file?',
    'items.cloud_vs_backup.content': 'Cloud sync needs a sign-in, runs automatically and covers only favorites, lists and tags. A backup file is downloaded and imported by hand, with a wider scope (it also holds settings, custom layouts and playlists), and importing overwrites the existing data on that device (except playlists, which are only merged in). You can use both. Importing while signed in does not delete anything from the cloud: favorites that are in the cloud but not in the backup come back to this device after the next sync.',
    'items.signed_out.title': 'Why was I signed out?',
    'items.signed_out.content': 'One account can be signed in on only one device at a time. Signing in on a new device signs the others out; when you return to the tab on a signed-out device, the Account section says “Your account signed in on another device, so this one was signed out.” Your favorites stay in this browser and syncing continues once you sign in again.',
    'items.two_factor.title': 'How do I protect my account, and what if I lose my phone?',
    'items.two_factor.content': 'Turn on two-step verification under Settings → Account. Scan the QR code with an authenticator app, enter the 6-digit code, and save the 8 backup codes shown once. From then on, signing in is only complete after you enter a code; you can still watch without signing in. If you lose your phone, choose “Can’t get a code? Use a backup code” on the sign-in page: one code turns off two-step verification so you can set it up again. If you lose the backup codes too, we cannot turn it off for you automatically; contact us by email.',

    'items.empty_window.title': 'Empty Window Usage',
    'items.empty_window.content': 'Press + on the dynamic island and choose a combo (stream + chat), a stream window or a chat window to add an empty window to the canvas — handy as a placeholder while you plan the layout. An empty stream window has its own search box and a drop-down of live favorites; an empty chat window lets you pick which stream on the canvas to show the chat for.',

    'items.youtube_search.title': 'Why can\'t I find some YouTube channels?',
    'items.youtube_search.content': 'The Dynamic Island’s YouTube channel search matches names against the channels already indexed on our site — it does not search all of YouTube in real time. If a channel does not show up, it has usually not been added yet; you can suggest it on the Stream Schedule. When you pick a result, the site first checks whether the channel is live: if it is, it is added to the canvas; if not, it is added to your favorites so you can load it once it goes live.',
    'items.youtube_search.tip': 'If a channel you want never appears, let us know on Discord and we\'ll add it to the catalog.',
    'items.cookie_window.title': 'Why do I see Google’s cookie window?',
    'items.cookie_window.content': 'In the European Economic Area, the UK and Switzerland, cookie consent is asked by Google’s consent tool instead of our own banner; everywhere else you see our banner. Your region is determined by Cloudflare from your IP address and is not stored. Both windows decide the same thing — whether Google Analytics and ad cookies are turned on — and saying no does not affect any viewing feature. To change your choice later, go to Settings → Import and backup and press “Manage cookie choices” to reopen Google’s consent tool. See Section 5.5 of the Privacy Policy.',
    'items.songs.title': 'What is the VTuber song playlist?',
    'items.songs.content': 'The song playlist (/songs) splits Taiwanese VTuber song streams into individual songs. Pick songs to play back to back, build your own playlists and share one as a link. Videos play in YouTube’s official embedded player and no sign-in is needed; playlists you make are kept in this browser and are included in backup files. If you know when each song starts in a song stream, you can submit the timestamps at /songs/submit.',
    'items.reports.title': 'What are the data reports?',
    'items.reports.content': 'The data reports (/reports) are original analysis written from data our stream schedule collects, such as when Taiwanese VTubers go live, how many debut each year and how fast their channels grow. Each report states the data period, where the data comes from and its limits. The reports are currently available in English and Traditional Chinese only.',
  // —— i18n 修補：design 改版新增 key，各語言在地化 ——
  'cat_all': 'All',
  'support_eyebrow': 'Support',
  'search_placeholder': 'Search questions, e.g. "Brave", "performance", "YouTube"…',
  'search_found': 'Found {{count}} question(s) matching "{{query}}"',
  'search_none': 'No questions matching "{{query}}"',
  'empty_title': 'No matching questions',
  'empty_desc': 'Try a different keyword, or just ask us on Discord.',
  'cta_title': 'Still can\'t find an answer?',
  'cta_desc': 'Join our Discord community and ask us — we\'re happy to help.',
  'cta_discord': 'Join Discord',
  'foot_home': 'Home',
  'foot_about': 'About',
  'foot_privacy': 'Privacy Policy',
    'search_clear': 'Clear search',
};

export default faq;
