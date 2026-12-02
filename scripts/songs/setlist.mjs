// 從留言／說明欄挑出歌單、決定每首的結束時間。純函式、不碰網路。
// 不用站上的 timelineParser：它把「下一首開始」直接填成結束，分不出留言有沒有真的寫結束；時間換算共用 timecode。
import { parseTimecode } from '../../src/features/songs/lib/timecode.ts';

export const END_ESTIMATE_MAX = 270;
/** 兩個來源查到的歌長差在這個秒數內才算可信 */
export const LENGTH_TOLERANCE = 15;
/** iTunes 曲名對不上（可能是別首歌）時要更接近 */
const UNCONFIRMED_TOLERANCE = 5;
/** 比完整歌曲短超過這個秒數，多半是只唱一段或重唱 */
const CUT_TOLERANCE = 20;

const TIME = String.raw`\d{1,3}(?::\d{2}){1,2}(?!\d)`;
const TIME_RE = new RegExp(String.raw`[\[(【「]?\s*(?<![\d:])(${TIME})(?:\s*(?:[-~–—〜～]|->|→)\s*(${TIME}))?\s*[\])】」]?`);
const NUMBERING_RE = /^\s*(?:[#＃]\s*\d{1,3}[.)、]?|\d{1,3}\s*[.)、．](?!\d)|[①-⑳])\s*/u;
/** 沒有標點的編號，只在後面緊接時間時才算（01 08:31 歌名） */
const BARE_NUMBERING_RE = new RegExp(String.raw`^\s*\d{1,3}\s+(?=[\[(【]?${TIME})`);
const SUBLINE_RE = /^\s*[└├│┗┣╰╚]/u;
/** ＝LOVE、≠ME、≒JOY 的符號是團名，不是裝飾 */
const EDGE = String.raw`(?:[\s\p{So}\p{Sk}\p{Cf}\p{Mn} -⁯•·・*|｜:：,，、~～〜♪-]|(?![=＝≠≒])\p{Sm})+`;
const LEADING_EDGE_RE = new RegExp(`^${EDGE}`, 'u');
const TRAILING_EDGE_RE = new RegExp(`${EDGE}$`, 'u');
/** 依序嘗試：斜線最明確，歌名自己可能含連字號 */
const SEPARATORS = [
    /\s*[/／]\s*/u,
    /\s*[｜|]\s*/u,
    /\s+[-－–—]\s*|\s*[-－–—]\s+|\s+by\s+|(?<=[\u3040-\u30ff\u3400-\u9fff])[-－–—](?=[\p{L}])|(?<=[\p{L}])[-－–—](?=[\u3040-\u30ff\u3400-\u9fff])/iu,
];
const HEADING_RE = /歌單|歌单|曲目|set\s*-?\s*list|song\s*-?\s*list|セトリ/i;
const MARKER_RE =
    /^(?:(?:正式|直播)?開始|開[場台播門]+|聲入|入場|start(?:ing)?|end(?:ing)?|op|ed|opening|prologue|intro|outro|talk|mc|結束|收尾|結尾|下播|關台|待機.*|廣告.*|休息.*|中場.*|雜談.*|閒聊.*|聊天.*|聊歌詞.*|感謝.*|念?sc.*|讀sc.*|公告.*|工商.*|喝水.*|raid.*|降落.*|調音.*)[!！~～.。]*$/i;
const PARTIAL_WORD = String.raw`(?:只?唱?(?:一|1|兩)?小?段|片段|半首?|副歌|(?:tv|short)\s*(?:size|ver\.?)|未唱完|沒唱完|唱一半|唱到一半|部分)`;
const PARTIAL_PAREN_RE = new RegExp(String.raw`\s*[（(［\[【][^）)\]］】]*${PARTIAL_WORD}[^）)\]］】]*(?:[）)\]］】]|$)`, 'iu');
const PARTIAL_TAIL_RE = new RegExp(String.raw`\s*[｜|/／,，\s-]\s*${PARTIAL_WORD}\s*$`, 'iu');

/** 數字與冒號轉半形、數學粗體數字轉一般數字，拿掉自訂表情（:_xxx:）；歌名其他字原樣保留 */
function cleanLine(raw) {
    let out = '';
    for (const ch of raw) {
        const c = ch.codePointAt(0);
        if (c >= 0x1d7ce && c <= 0x1d7ff) out += String((c - 0x1d7ce) % 10);
        else if (c >= 0xff10 && c <= 0xff19) out += String(c - 0xff10);
        else if (c === 0xff1a) out += ':';
        else if (c === 0x200b || c === 0x200d || c === 0xfeff || c === 0xfe0f) continue;
        else out += ch;
    }
    return out.replace(/:_[^:\s]+:/g, ' ');
}

const trimEdges = (s) => s.replace(LEADING_EDGE_RE, '').replace(TRAILING_EDGE_RE, '').trim();

function stripNumbering(s) {
    const m = NUMBERING_RE.exec(s);
    return m ? { text: s.slice(m[0].length), numbered: true } : { text: s, numbered: false };
}

/** 整段被一對括號包住時拿掉括號（［稻香］） */
function unwrap(s) {
    const m = /^[［\[【《「『](.+)[］\]】》」』]$/u.exec(s);
    return m && !/[［\[【《「『］\]】》」』]/u.test(m[1]) ? m[1].trim() : s;
}

function splitLabel(label) {
    let text = trimEdges(label);
    let partial = false;
    for (const re of [PARTIAL_PAREN_RE, PARTIAL_TAIL_RE]) {
        if (re.test(text)) {
            partial = true;
            text = trimEdges(text.replace(re, ''));
        }
    }
    const sep = SEPARATORS.map((re) => re.exec(text)).find((m) => m && m.index > 0);
    let title = text;
    let artist = null;
    if (sep) {
        title = trimEdges(text.slice(0, sep.index));
        artist = trimEdges(text.slice(sep.index + sep[0].length)) || null;
        if (!title) {
            title = text;
            artist = null;
        }
    }
    return { title: unwrap(title), artist, partial };
}

export function parseSetlist(text) {
    const rows = [];
    /** 上一行的歌名（還沒等到時間） */
    let pending = null;
    for (const raw of text.split(/\r\n|\r|\n/)) {
        const line = cleanLine(raw);
        if (!line.trim()) continue;
        const subline = SUBLINE_RE.test(line);
        let body = line.replace(LEADING_EDGE_RE, '');
        let numbered = false;
        if (BARE_NUMBERING_RE.test(body)) {
            body = body.replace(BARE_NUMBERING_RE, '');
            numbered = true;
        } else {
            const s = stripNumbering(body);
            body = s.text;
            numbered = s.numbered;
        }
        const m = TIME_RE.exec(body);
        if (!m) {
            const label = splitLabel(body);
            pending = numbered || label.artist ? { ...label, numbered } : null;
            continue;
        }
        const start = parseTimecode(m[1]);
        const end = m[2] ? parseTimecode(m[2]) : null;
        if (start === null || (m[2] && (end === null || end <= start))) {
            pending = null;
            continue;
        }
        const before = trimEdges(body.slice(0, m.index));
        const afterPart = stripNumbering(trimEdges(body.slice(m.index + m[0].length)));
        const after = trimEdges(afterPart.text);
        numbered ||= afterPart.numbered;

        if (!before && !after) {
            if (pending) rows.push({ start, end, ...pending });
            pending = null;
            continue;
        }
        pending = null;
        // └ 開頭又有文字：同一首的重唱或聊天補充，不是另一首
        if (subline) continue;
        rows.push({ start, end, ...splitLabel(after || before), numbered });
    }

    const songs = rows.filter((r) => r.title && (r.artist || !MARKER_RE.test(r.title)));
    // 有編號的歌單：沒編號的時間是聊天補充
    const numberedRows = songs.filter((r) => r.numbered);
    const kept = numberedRows.length >= 3 && numberedRows.length >= songs.length * 0.3 ? numberedRows : songs;
    return { rows: kept.map(({ start, end, title, artist, partial }) => ({ start, end, title, artist, partial })) };
}

/** 看起來像一首歌：有歌手或寫了起訖 */
const songLike = (r) => r.artist !== null || r.end !== null;

export function pickSetlist(comments, duration) {
    let best = null;
    for (const c of comments) {
        const rows = parseSetlist(c.text).rows.filter((r) => r.start < duration);
        if (rows.length < 2) continue;
        const good = rows.filter(songLike).length;
        const heading = HEADING_RE.test(c.text);
        const confident = good >= 2 && good >= rows.length * 0.6;
        // 只有歌名、沒有歌手的歌單要有「歌單」字樣才算像；其他混雜清單只排在後面供人工看
        const score = (confident ? 1000 : heading ? 300 : 0) + good * 2 + (heading ? 20 : 0);
        if (!best || score > best.score) best = { score, rows, confident, heading, author: c.author };
    }
    if (!best) return { rows: [], confident: false, author: null };
    return { rows: best.rows, confident: best.confident, author: best.author, heading: best.heading };
}

export function resolveEnd(row, { next, duration, catalog, yt, itunes, titleConfirmed = true }) {
    const cap = Math.min(next ?? Infinity, duration);
    const at = (end, basis, confident) => ({ end: Math.min(Math.round(end), cap), basis, confident: confident && end - cap <= CUT_TOLERANCE });
    if (row.end !== null) return at(row.end, 'comment', true);
    const tolerance = titleConfirmed ? LENGTH_TOLERANCE : UNCONFIRMED_TOLERANCE;
    if (!row.partial) {
        if (catalog) return at(row.start + catalog, 'catalog', true);
        if (yt && itunes && Math.abs(yt - itunes) <= tolerance) return at(row.start + (yt + itunes) / 2, 'lookup', true);
    }
    return at(row.start + END_ESTIMATE_MAX, 'estimate', false);
}

const ACAPPELLA_RE = /清唱/;
const PAREN_TAIL_RE = /\s*[（(［\[][^（(）)\]］]*[）)\]］]?\s*$/u;

/** 去掉括號備註；整段都是括號就不動 */
function dropTailParens(s) {
    let out = s;
    while (PAREN_TAIL_RE.test(out)) {
        const next = out.replace(PAREN_TAIL_RE, '').trim();
        if (!next) break;
        out = next;
    }
    return out;
}

/** 歌名、原唱去雜訊；清唱記成版本備註 */
export function cleanRow(row) {
    let { title, artist } = row;
    const versionNote = ACAPPELLA_RE.test(`${title}${artist ?? ''}`) ? '清唱' : null;
    title = title.replace(/^[（(]\s*\d{1,2}(?::\d{2}){1,2}\s*[）)]\s*/, '').replace(/^[（(［\[]\s*清唱\s*[）)\]］]\s*/, '');
    if (artist !== null) {
        // 【歌名 / 原唱】備註
        if (/^[【「『《]/u.test(title) && !/[】」』》]/u.test(title)) {
            title = title.slice(1);
            artist = artist.replace(/[】」』》].*$/u, '');
        }
        // 歌名 (歌手 / 作品)
        const open = /^(.+?)\s*[（(]([^（()）]+)$/u.exec(title);
        if (open && /[）)]\s*$/u.test(artist)) [, title, artist] = open;
        artist = artist.replace(/^[（(]\s*安可[^）)]*[）)]\s*/u, '');
        artist = /[（(]\s*原唱?\s*[:：]\s*([^（()）]+)/u.exec(artist)?.[1] ?? artist;
        artist = trimEdges(artist.split(/\s*[/／｜|]\s*/u).filter(Boolean)[0] ?? '');
        artist = trimEdges(dropTailParens(artist).replace(/^[（(]([^（()）]+)[）)]\s*(?=feat)/iu, '$1 ')) || null;
    }
    if (ACAPPELLA_RE.test(title)) title = title.replace(/\s*[（(［\[]?\s*清唱[^）)\]］]*[）)\]］]?\s*/u, '') || title;
    return { ...row, title: trimEdges(title) || title, artist, versionNote };
}

export const artistKey = (s) => (s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** 整份歌單寫成「歌手 / 歌名」時對調：左欄已知歌手明顯較多，或左欄一直重複同樣幾個名字 */
export function fixOrder(rows, artists) {
    const pairs = rows.filter((r) => r.artist !== null);
    const left = pairs.filter((r) => artists.has(artistKey(r.title))).length;
    const right = pairs.filter((r) => artists.has(artistKey(r.artist))).length;
    const distinct = (f) => new Set(pairs.map(f)).size;
    const repeated = pairs.length >= 3 && left >= right && distinct((r) => r.title) <= pairs.length / 2 && distinct((r) => r.artist) === pairs.length;
    const swapped = (left >= 2 && left > right * 2) || repeated;
    return swapped ? rows.map((r) => (r.artist === null ? r : { ...r, title: r.artist, artist: r.title })) : rows;
}

/** iTunes 候選同時對上歌名與歌手：1＝順序正確、-1＝寫反、0＝看不出來 */
export function orderVerdict(row, candidates) {
    const title = artistKey(row.title);
    const artist = artistKey(row.artist);
    if (!title || !artist || !candidates) return 0;
    const near = (a, b) => a !== '' && (a.includes(b) || b.includes(a));
    const match = (t, a) => candidates.some((x) => near(artistKey(x.t), t) && near(artistKey(x.a), a));
    return match(title, artist) ? 1 : match(artist, title) ? -1 : 0;
}

/** 反的比正的多就整份對調，否則只對調有反向證據的列 */
export function fixOrderByEvidence(rows, verdict) {
    const votes = rows.map(verdict);
    const all = votes.filter((v) => v < 0).length > votes.filter((v) => v > 0).length;
    return rows.map((r, i) => (r.artist !== null && (all ? votes[i] <= 0 : votes[i] < 0) ? { ...r, title: r.artist, artist: r.title } : r));
}
