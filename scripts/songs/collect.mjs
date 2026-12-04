// 歌回蒐集第 1 步：讀名冊 → 列頻道「影片」「直播」分頁 → 抓歌回的留言與說明欄。不下載影音、不用 YouTube API。
// 用法：node scripts/songs/collect.mjs list | comments
// 名冊 work/roster.txt 每行：vtuber_id|名字|頻道ID|畢業(0/1)|官方(0/1)|公司
// 每支各存一檔，中斷後重跑會接著做；連續失敗就停，不硬闖。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'work');
const DELAY_MS = 3000;
const MAX_CONSECUTIVE_FAILURES = 5;
export const SING_RE = /歌回|歌枠|歌雜|歌杂|唱歌|練歌|点歌|點歌|彈唱|弹唱|singing|karaoke|聽歌時間/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = (name) => {
    const d = path.join(WORK, name);
    fs.mkdirSync(d, { recursive: true });
    return d;
};

/** 私人、會員、下架：影片本身不能看，是結果不是故障 */
const UNAVAILABLE_RE = /私人影片|無法播放這部影片|影片已.{0,6}移除|private video|video (?:is )?(?:unavailable|not available)|會員|members-only|members on|has been (?:removed|terminated)|live event|premieres|年齡|confirm your age/i;
const BLOCKED_RE = /429|not a bot|不是機器人|captcha|too many requests|rate-limited|try again later/i;

/** blocked＝被限流要停；gone＝影片本身不能看；retry＝暫時錯誤 */
export const classifyError = (err) => (BLOCKED_RE.test(err) ? 'blocked' : UNAVAILABLE_RE.test(err) ? 'gone' : 'retry');

function ytdlp(args) {
    const r = spawnSync(
        'yt-dlp',
        ['--no-warnings', '--extractor-args', 'youtube:lang=zh-TW;comment_sort=top;max_comments=60,60,0,0', ...args],
        { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 180000 },
    );
    return { ok: r.status === 0, out: r.stdout ?? '', err: r.stderr ?? '' };
}

export function loadRoster() {
    return fs
        .readFileSync(path.join(WORK, 'roster.txt'), 'utf8')
        .trim()
        .split(/\r?\n/)
        .map((l) => {
            const [id, name, yt, grad, official, agency] = l.split('|');
            return { id, name, yt, graduated: grad === '1', official: official === '1', agency };
        });
}

/** 讀全部頻道清單：[{ id, title, duration, tab, vtuber }] */
export function loadListed() {
    const out = [];
    for (const v of loadRoster()) {
        for (const tab of ['videos', 'streams']) {
            const f = path.join(WORK, 'lists', `${v.yt}.${tab}.json`);
            if (!v.yt || !fs.existsSync(f)) continue;
            for (const x of JSON.parse(fs.readFileSync(f, 'utf8'))) out.push({ ...x, tab, vtuber: v });
        }
    }
    return out;
}

async function run(jobs, work) {
    let streak = 0;
    const failed = [];
    for (const job of jobs) {
        const r = work(job);
        if (classifyError(r.err ?? '') === 'blocked') throw new Error(`YouTube 限流，停止：${r.err.slice(0, 200)}`);
        if (r.ok) streak = 0;
        else {
            failed.push(`${job.key} ${r.err.trim().slice(0, 160)}`);
            if (++streak >= MAX_CONSECUTIVE_FAILURES) throw new Error(`連續失敗 ${streak} 次，停止：\n${failed.slice(-5).join('\n')}`);
        }
        await sleep(DELAY_MS);
    }
    console.log(`完成 ${jobs.length - failed.length}／${jobs.length}`, failed.join('\n'));
}

async function list() {
    const d = dir('lists');
    const jobs = loadRoster()
        .filter((v) => v.yt)
        .flatMap((v) => ['videos', 'streams'].map((tab) => ({ key: `${v.yt}.${tab}`, v, tab })))
        .filter((j) => !fs.existsSync(path.join(d, `${j.key}.json`)));
    await run(jobs, ({ key, v, tab }) => {
        const r = ytdlp(['--flat-playlist', '--print', '%(.{id,title,duration,live_status})j', `https://www.youtube.com/channel/${v.yt}/${tab}`]);
        if (!r.ok && !/does not have a/i.test(r.err)) return r;
        const rows = r.out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
        fs.writeFileSync(path.join(d, `${key}.json`), JSON.stringify(rows));
        return { ok: true };
    });
}

const KEEP = ['id', 'title', 'channel_id', 'channel', 'duration', 'availability', 'playable_in_embed', 'release_timestamp', 'timestamp', 'description', 'chapters', 'live_status', 'age_limit'];

async function comments() {
    const d = dir('comments');
    const existing = new Set(JSON.parse(fs.readFileSync(path.join(WORK, 'existing.json'), 'utf8')));
    // 每人從最新的輪流抓：中途停下時，每個人都已經有最新幾場
    const nth = new Map();
    const jobs = loadListed()
        .filter((x) => x.tab === 'streams' && SING_RE.test(x.title) && x.duration > 900 && !existing.has(x.id))
        .map((x) => {
            const n = nth.get(x.vtuber.id) ?? 0;
            nth.set(x.vtuber.id, n + 1);
            return { ...x, key: x.id, n };
        })
        .sort((a, b) => a.n - b.n)
        .filter((j) => !fs.existsSync(path.join(d, `${j.id}.json`)));
    console.log('待抓', jobs.length);
    await run(jobs, ({ id }) => {
        const r = ytdlp(['--skip-download', '--write-comments', '-J', '--', id]);
        const file = path.join(d, `${id}.json`);
        if (!r.ok) {
            if (classifyError(r.err) !== 'gone') return r;
            fs.writeFileSync(file, JSON.stringify({ id, unavailable: r.err.trim().slice(0, 200) }));
            return { ok: true };
        }
        const j = JSON.parse(r.out);
        const keep = Object.fromEntries(KEEP.map((k) => [k, j[k] ?? null]));
        keep.comments = (j.comments ?? []).map((c) => ({ id: c.id, text: c.text, author: c.author, uploader: !!c.author_is_uploader }));
        fs.writeFileSync(file, JSON.stringify(keep));
        return { ok: true };
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const cmd = { list, comments }[process.argv[2]];
    if (!cmd) throw new Error('用法：collect.mjs list|comments');
    await cmd();
}
