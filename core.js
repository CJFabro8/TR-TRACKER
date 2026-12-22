/**
 * TR Tracker — the logic, with no SillyTavern or DOM in it (so it can be tested in node).
 *
 * The state is never stored as a running total. It is replayed from the chat every time:
 *   - the bot's panel lines in each AI reply (Date, Location, Crew, Cast, Standing, Police heat, Changes, Module),
 *   - the hidden tracker line the AI adds at the end of a reply:  <!--TRT rep=Brahman+10:why | ... -->
 *   - and the player's own edits and rescans, saved in the chat's metadata with the message index they belong to.
 * So a swipe, an edit or a deleted message changes the tracker the way it changes the story.
 */

export const VERSION = '1.1.0';

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The crews, as the Living World card has them (its CREW TABLE and faction entries).
// Dates are YYYYMMDD numbers. `from`/`to` is when the crew can appear on the board at all.
// `end` is how canon ends it. The tracker only treats that end as fact when it happened BEFORE the campaign
// started (it is history then). Inside the campaign, only the story ends a crew: canon is an offer, not a rule.
// Nothing about a crew's future is ever shown or sent to the AI.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const FACTIONS = [
    {
        id: 'black_dragon', name: 'Black Dragon', short: 'Black Dragon',
        aliases: ['black dragon', 'black dragons', 'kokuryu', 'kokuryuu', 'bd'],
        from: 19990101, to: 20051231, founded: 'the 1990s',
        end: { date: 20051226, kind: 'absorbed', into: 'toman', how: 'Taiju fell on Christmas night. The name became the 11th generation under Takemichi Hanagaki, inside Toman.' },
        leaders: [
            { from: 19990101, text: 'Shinichiro Sano (1st generation)' },
            { from: 20000101, text: 'the later generations' },
            { from: 20050101, text: 'Taiju Shiba (10th generation)' },
        ],
        roster: [
            { from: 19990101, to: 19991231, people: [['Shinichiro Sano', 'Founder, 1st generation'], ['Takeomi Akashi', '1st generation'], ['Wakasa Imaushi', '1st generation'], ['Keizo Arashi (Benkei)', '1st generation']] },
            { from: 20050101, to: 20051231, people: [['Taiju Shiba', 'Leader, 10th generation'], ['Seishu Inui', 'Special Attack Unit captain'], ['Hajime Kokonoi', 'Elite Guard captain, treasurer']] },
        ],
        ranks: ['Leader', 'Captain', 'Member'],
        turf: [{ from: 20050901, to: 20051225, ward: 'Roppongi', note: 'the church is their base' }],
    },
    {
        id: 'toman', name: 'Tokyo Manji Gang', short: 'Toman',
        aliases: ['tokyo manji gang', 'tokyo manji', 'toman', 'tōman', 'manji gang'],
        from: 20030619, to: 20061231, founded: 'June 19, 2003',
        end: { date: 20060308, kind: 'disbanded', how: 'Mikey disbanded it at the shrine.' },
        leaders: [{ from: 20030619, text: 'Manjiro Sano (Mikey), Commander' }],
        roster: [
            { from: 20030619, to: 20030812, people: [['Manjiro Sano (Mikey)', 'Commander'], ['Ken Ryuguji (Draken)', 'Vice Commander'], ['Keisuke Baji', 'Founding member'], ['Takashi Mitsuya', 'Founding member'], ['Haruki Hayashida (Pah-chin)', 'Founding member'], ['Kazutora Hanemiya', 'Founding member']] },
            { from: 20030813, to: 20041231, people: [['Manjiro Sano (Mikey)', 'Commander'], ['Ken Ryuguji (Draken)', 'Vice Commander']] },
            { from: 20050101, to: 20050802, people: [['Manjiro Sano (Mikey)', 'Commander'], ['Ken Ryuguji (Draken)', 'Vice Commander'], ['Keisuke Baji', '1st Division captain'], ['Chifuyu Matsuno', '1st Division vice-captain'], ['Takashi Mitsuya', '2nd Division captain'], ['Hakkai Shiba', '2nd Division vice-captain'], ['Haruki Hayashida (Pah-chin)', '3rd Division captain'], ['Ryohei Hayashi (Peh-yan)', '3rd Division vice-captain'], ['Nahoya Kawata (Smiley)', '4th Division captain'], ['Souya Kawata (Angry)', '4th Division vice-captain'], ['Yasuhiro Muto (Mucho)', '5th Division captain'], ['Haruchiyo Sanzu', '5th Division vice-captain']] },
            { from: 20050803, to: 20061231, people: [['Manjiro Sano (Mikey)', 'Commander'], ['Ken Ryuguji (Draken)', 'Vice Commander']] },
        ],
        ranks: ['Commander', 'Vice Commander', 'Division Captain', 'Vice Captain', 'Member'],
        turf: [{ from: 20030619, to: 20060308, ward: 'Shibuya', note: 'the Musashi Shrine meetings' }],
    },
    {
        id: 'moebius', name: 'Moebius', short: 'Moebius',
        aliases: ['moebius', 'mobius', 'möbius'],
        from: 20050101, to: 20051231, founded: 'before 2005',
        end: { date: 20050831, kind: 'finished', how: 'Finished as a power after the Musashi festival, and under Toman\'s shadow.' },
        leaders: [{ from: 20050101, text: 'Nobutaka Osanai' }],
        roster: [{ from: 20050101, to: 20051231, people: [['Nobutaka Osanai', 'Leader']] }],
        ranks: ['Leader', 'Member'],
        turf: [{ from: 20050101, to: 20050830, ward: 'Shinjuku', note: 'its back streets' }],
    },
    {
        id: 'valhalla', name: 'Valhalla', short: 'Valhalla',
        aliases: ['valhalla'],
        from: 20050901, to: 20051231, founded: 'autumn 2005',
        end: { date: 20051127, kind: 'absorbed', into: 'toman', how: 'Absorbed into Toman after Bloody Halloween.' },
        leaders: [{ from: 20050901, text: 'Shuji Hanma, acting head (the top seat is empty)' }],
        roster: [{ from: 20050901, to: 20051231, people: [['Shuji Hanma', 'Acting head, No. 2'], ['Kazutora Hanemiya', 'No. 3']] }],
        ranks: ['Member'],
        turf: [],
    },
    {
        id: 'tenjiku', name: 'Tenjiku', short: 'Tenjiku',
        aliases: ['tenjiku'],
        from: 20060101, to: 20061231, founded: 'before 2006',
        end: { date: 20060222, kind: 'broken', how: 'Broken at the Kanto Incident. Izana died; the executives were arrested.' },
        leaders: [{ from: 20060101, text: 'Izana Kurokawa, Commander' }],
        roster: [{ from: 20060101, to: 20061231, people: [['Izana Kurokawa', 'Commander'], ['Kakucho', 'Right hand'], ['Kanji Mochizuki (Mocchi)', 'Executive'], ['Shion Madarame', 'Executive'], ['Ran Haitani', 'Executive'], ['Rindo Haitani', 'Executive']] }],
        ranks: ['Commander', 'Executive', 'Member'],
        turf: [{ from: 20060101, to: 20060221, ward: 'Yokohama', note: 'an alliance of its crews' }],
    },
    {
        id: 'brahman', name: 'Brahman', short: 'Brahman',
        aliases: ['brahman'],
        from: 20060309, to: 20081231, founded: '2006',
        end: { date: 20080707, kind: 'dissolved', how: 'Senju knelt and dissolved it on Tanabata night.' },
        leaders: [{ from: 20060309, text: 'Senju Kawaragi, Boss' }],
        roster: [{ from: 20060309, to: 20081231, people: [['Senju Kawaragi', 'Boss'], ['Takeomi Akashi', 'Vice President and Adviser'], ['Wakasa Imaushi', 'Executive'], ['Keizo Arashi (Benkei)', 'Executive']] }],
        ranks: ['Boss', 'Vice President', 'Executive', 'Member'],
        turf: [{ from: 20060309, to: 20080706, ward: 'Shinjuku', note: 'the Brahman Warehouse' }],
    },
    {
        id: 'rokuhara', name: 'Rokuhara Tandai', short: 'Rokuhara',
        aliases: ['rokuhara tandai', 'rokuhara'],
        from: 20070101, to: 20081231, founded: '2007',
        end: { date: 20080707, kind: 'absorbed', into: 'kanto_manji', how: 'South died at the Three Deities; the Kanto Manji Gang absorbed what was left.' },
        leaders: [{ from: 20070101, text: 'South Terano' }],
        roster: [{ from: 20070101, to: 20081231, people: [['South Terano', 'Leader'], ['Kakucho', 'No. 1'], ['Ran Haitani', 'No. 2'], ['Rindo Haitani', 'No. 3'], ['Kanji Mochizuki (Mocchi)', 'No. 4'], ['Shion Madarame', 'No. 5']] }],
        ranks: ['Leader', 'Executive', 'Member'],
        turf: [],
    },
    {
        id: 'kanto_manji', name: 'Kanto Manji Gang', short: 'Kanto Manji',
        aliases: ['kanto manji gang', 'kanto manji', 'kanto-manji'],
        from: 20060309, to: 20081231, founded: '2006, after Toman',
        end: null,
        leaders: [{ from: 20060309, text: 'Manjiro Sano (Mikey), President' }],
        roster: [{ from: 20060309, to: 20081231, people: [['Manjiro Sano (Mikey)', 'President'], ['Haruchiyo Sanzu', 'Vice-president'], ['Hajime Kokonoi', 'The money']] }],
        ranks: ['President', 'Vice-president', 'Captain', 'Member'],
        turf: [],
    },
    {
        id: 'toman2', name: 'Tokyo Manji Gang 2nd Generation', short: '2nd Toman',
        aliases: ['tokyo manji gang 2nd generation', 'tokyo manji gang 2nd gen', 'tokyo manji gang (2nd generation)', '2nd generation toman', 'second toman', '2nd toman', 'thousand winters'],
        from: 20080815, to: 20081231, founded: 'August 2008',
        end: null,
        names: [{ from: 20080815, name: 'Thousand Winters' }, { from: 20080831, name: 'Tokyo Manji Gang 2nd Generation' }],
        leaders: [{ from: 20080815, text: 'Takemichi Hanagaki, President' }],
        roster: [
            { from: 20080815, to: 20080830, people: [['Takemichi Hanagaki', 'Leader'], ['Chifuyu Matsuno', 'Named the team']] },
            { from: 20080831, to: 20081231, people: [['Takemichi Hanagaki', 'President'], ['Chifuyu Matsuno', 'Vice-President'], ['Takashi Mitsuya', 'Adviser'], ['Seishu Inui', '1st Division captain'], ['Senju Kawaragi', '5th Division captain']] },
        ],
        ranks: ['President', 'Vice-President', 'Adviser', 'Division Captain', 'Member'],
        turf: [],
    },
    {
        id: 'bonten', name: 'Bonten', short: 'Bonten',
        aliases: ['bonten'],
        from: 20170101, to: 20191231, founded: 'by 2017',
        end: null,
        leaders: [{ from: 20170101, text: 'Manjiro Sano (Mikey), Head' }],
        roster: [{ from: 20170101, to: 20191231, people: [['Manjiro Sano (Mikey)', 'Head'], ['Haruchiyo Sanzu', 'No. 2'], ['Hajime Kokonoi', 'The money']] }],
        ranks: ['Head', 'Executive', 'Member'],
        turf: [{ from: 20170101, to: 20191231, ward: 'Shinjuku', note: 'the office on the fourteenth floor' }],
    },
];

export const byId = Object.fromEntries(FACTIONS.map(f => [f.id, f]));

export const END_WORDS = { disbanded: 'Disbanded', dissolved: 'Dissolved', absorbed: 'Absorbed', finished: 'Finished', broken: 'Broken', gone: 'Gone' };

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Small helpers
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const norm = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Names of people, so "rep=Senju Kawaragi+5" never invents a crew called Senju. */
const PEOPLE = new Set(FACTIONS.flatMap(f => f.roster.flatMap(r => r.people.map(([n]) => norm(n)))).concat(['takemichi hanagaki', 'tetta kisaki', 'hinata tachibana', 'emma sano']));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function ymd(y, m, d) { return y * 10000 + m * 100 + d; }
export function fmtDate(n, short = false) {
    if (!n) return '';
    const y = Math.floor(n / 10000), m = Math.floor(n / 100) % 100, d = n % 100;
    const mn = MONTH_NAMES[m - 1] || '';
    return short ? `${mn.slice(0, 3)} ${d}, ${y}` : `${mn} ${d}, ${y}`;
}

/** Finds the faction a name means: the longest alias that matches wins, so "Tokyo Manji Gang 2nd Generation" is not Toman. */
export function findFaction(name) {
    const n = ' ' + norm(name) + ' ';
    if (!n.trim()) return null;
    let best = null, bestLen = 0;
    for (const f of FACTIONS) {
        for (const a of [f.name, f.short, ...f.aliases, ...(f.names || []).map(x => x.name)]) {
            const k = norm(a);
            if (k && n.includes(' ' + k + ' ') && k.length > bestLen) { best = f; bestLen = k.length; }
        }
    }
    // "Tokyo Manji Gang 2nd Division" is Toman; only "2nd Generation" (or the other 2nd-gen names) is the second Toman.
    if (best?.id === 'toman2' && /2nd|second/.test(n) && !/generation|gen\b|second toman|2nd toman|thousand winters/.test(n)) best = byId.toman;
    return best;
}

export function repWord(v) {
    if (v <= -70) return 'Hunted';
    if (v <= -40) return 'Enemy';
    if (v <= -15) return 'Bad blood';
    if (v < 15) return 'Nobody';
    if (v < 40) return 'Known';
    if (v < 65) return 'Respected';
    if (v < 85) return 'Trusted';
    return 'Family';
}

export const HEAT_STAGES = ['quiet', 'noticed', 'swept', 'pinned', 'recorded'];
export const HEAT_WORDS = { quiet: 'Quiet', noticed: 'Noticed', swept: 'Swept', pinned: 'Pinned', recorded: 'Recorded' };

// Modelled on how the card writes Mikey's dark side: it shows in the body first, in this order — stillness, the
// expression gone, eyes flat and far away, short sentences or none, a cold that the people near him feel.
// It is still the person, aware and choosing. Afterwards: blank, too normal, or asleep; no apology, no explanation.
export const IMPULSE_STAGE = {
    'Dormant': 'Asleep. No sign of it in an ordinary day: the player is just themselves.',
    'Stirring': 'Under the surface. At most one small tell, and only in a charged moment: a stillness, a pause mid-motion, a face that stops moving. Only someone who knows the player well might notice.',
    'Surfacing': 'Close. In a real confrontation the body goes first: the expression drains away, the eyes go flat and far away, words get short or stop. The air near the player feels cold; people who have seen it before step back without knowing why.',
    'Taking over': 'At the edge. If the moment comes it is a total urge to destroy that does not care who is in front of it and does not stop when the other person is down. It is still the player, aware and choosing; the player decides what they do. The voice of someone who settles it can still reach them, barely.',
    'Aftermath': 'It has just broken out and is spent. The player is blank, too normal, or sleeps it off. No speech about it. People who saw it look at them differently, and the player can notice the fear.',
};

export function stageOf(st) {
    if (st.aftermathUntil && st.date && st.date <= st.aftermathUntil) return 'Aftermath';
    return pressureWord(st.pressure);
}

/** The day after a YYYYMMDD number, across month ends. */
export function nextDay(n) {
    const d = new Date(Date.UTC(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100 + 1));
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
export function daysBetween(a, b) {
    if (!a || !b) return 0;
    const t = n => Date.UTC(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100);
    return Math.round((t(b) - t(a)) / 86400000);
}


export function pressureWord(p) {
    if (p >= 75) return 'Taking over';
    if (p >= 50) return 'Surfacing';
    if (p >= 25) return 'Stirring';
    return 'Dormant';
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Reading the bot's panel (read only)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const line = (text, label) => {
    const re = new RegExp('^[ \\t>*_-]*' + label + '\\s*:\\s*(.+?)\\s*$', 'gim');
    let m, last = null;
    while ((m = re.exec(text))) last = m[1].replace(/[*_`]+$/g, '').trim();
    return last;
};
const lines = (text, label) => {
    const re = new RegExp('^[ \\t>*_-]*' + label + '\\s*:\\s*(.+?)\\s*$', 'gim');
    const out = []; let m;
    while ((m = re.exec(text))) out.push(m[1].replace(/[*_`]+$/g, '').trim());
    return out;
};

export function parseDate(s) {
    const m = /(\d{4})\s*\|\s*([A-Za-z]{3})[a-z]*\.?\s*(\d{1,2})/.exec(String(s ?? ''));
    if (!m) return 0;
    const mo = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    return mo ? ymd(Number(m[1]), mo, Number(m[3])) : 0;
}

/** Everything the tracker reads from one reply's panel. Returns null if the reply has no panel. */
export function readPanel(text) {
    const s = stripMarkers(String(text ?? ''));
    const dateRaw = line(s, 'Date');
    const date = parseDate(dateRaw);
    const location = line(s, 'Location');
    if (!date && !location) return null;
    const crewRaw = line(s, 'Crew');
    const castRaw = line(s, 'Cast');
    const heat = [];
    for (const h of lines(s, 'Police heat')) {
        const m = new RegExp('^(.+?)\\s+(' + HEAT_STAGES.join('|') + ')\\b\\s*(?:[-–—:]\\s*(.*))?$', 'i').exec(h);
        if (m) heat.push({ ward: m[1].trim(), stage: m[2].toLowerCase(), what: (m[3] || '').trim() });
        else heat.push({ ward: h, stage: 'noticed', what: '' });
    }
    const changesRaw = line(s, 'Changes');
    const changes = [];
    if (changesRaw) {
        for (const part of changesRaw.split(';')) {
            const m = /^\s*(.+?)\s*\(([^)]+)\)\s*(?:[-–—]\s*(.*))?$/.exec(part);
            if (m) changes.push({ goal: m[1].trim(), status: m[2].trim().toLowerCase(), checkpoint: (m[3] || '').replace(/^checkpoint\s*/i, '').trim() });
            else if (part.trim()) changes.push({ goal: part.trim(), status: '', checkpoint: '' });
        }
    }
    const modules = lines(s, 'Module').map(x => { const m = /^(.+?)\s*[-–—]\s*(.+)$/.exec(x); return m ? { name: m[1].trim(), status: m[2].trim() } : { name: x, status: '' }; });
    return {
        date, dateRaw: dateRaw || '', location: location || '',
        ward: (location || '').split('->').map(x => x.trim()).filter(Boolean)[2] || '',
        arc: line(s, 'Arc') || '',
        crewRaw: crewRaw || '', crew: crewRaw ? findFaction(crewRaw) : null,
        cast: castRaw ? castRaw.split(',').map(x => x.trim()).filter(Boolean) : [],
        standing: line(s, 'Standing') || '',
        heat, hasHeat: heat.length > 0, changes, hasChanges: !!changesRaw, modules,
    };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The hidden tracker line
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const MARKER_RE = /<!--\s*TRT\b([\s\S]*?)-->/gi;

export function stripMarkers(text) {
    return String(text ?? '').replace(MARKER_RE, '').replace(/\n{3,}$/, '\n\n').trimEnd();
}

/** "Brahman+10:why", "Brahman -5", "Brahman=35:why" → { name, delta|set, why } */
function parseAmount(v) {
    const m = /^(.+?)\s*(?:([+-]\s*\d+)|=\s*(-?\d+))\s*(?::\s*([\s\S]*))?$/.exec(v);
    if (!m) return null;
    const out = { name: m[1].trim(), why: (m[4] || '').trim() };
    if (m[2] !== undefined) out.delta = Number(m[2].replace(/\s+/g, '')); else out.set = Number(m[3]);
    return out;
}

/** Splits "a:b:c" into at most n parts (the last part keeps its colons). */
function parts(v, n) {
    const out = [];
    let rest = v;
    for (let i = 0; i < n - 1; i++) { const k = rest.indexOf(':'); if (k < 0) break; out.push(rest.slice(0, k).trim()); rest = rest.slice(k + 1); }
    out.push(rest.trim());
    return out;
}

export function emptyMarker() {
    return { rep: [], status: [], rank: [], turf: [], rumour: [], roster: [], heat: [], impulse: [], episode: [], loss: [], calm: [], feed: [], trait: null, crew: null };
}

export function parseMarkerBody(body) {
    const out = emptyMarker();
    let any = false;
    for (const raw of String(body ?? '').split(/\||\n/)) {
        const kv = /^\s*([a-z_]+)\s*=\s*([\s\S]*?)\s*$/i.exec(raw);
        if (!kv) continue;
        const key = kv[1].toLowerCase(), value = kv[2].trim();
        if (!value) continue;
        any = true;
        if (key === 'rep') { const a = parseAmount(value); if (a) out.rep.push(a); }
        else if (key === 'status') { const [name, st, how] = parts(value, 3); out.status.push({ name, status: (st || '').toLowerCase(), how: how || '' }); }
        else if (key === 'rank') { const [name, rank] = parts(value, 2); out.rank.push({ name, rank }); }
        else if (key === 'turf') { const [ward, who, note] = parts(value, 3); out.turf.push({ ward, who, note: note || '' }); }
        else if (key === 'rumour' || key === 'rumor') out.rumour.push(value);
        else if (key === 'roster' || key === 'member') { const [name, status, note] = parts(value, 3); out.roster.push({ name, status: status || '', note: note || '' }); }
        else if (key === 'heat') { const [ward, stage, what] = parts(value, 3); out.heat.push({ ward, stage: (stage || '').toLowerCase(), what: what || '' }); }
        else if (key === 'impulse' || key === 'pressure') {
            const m = /^\s*(?:([+-]\s*\d+)|=?\s*(\d+))\s*(?::\s*([\s\S]*))?$/.exec(value);
            if (m) out.impulse.push(m[1] !== undefined ? { delta: Number(m[1].replace(/\s+/g, '')), why: (m[3] || '').trim() } : { set: Number(m[2]), why: (m[3] || '').trim() });
        }
        else if (key === 'episode') out.episode.push(value);
        else if (key === 'loss') out.loss.push(value);
        else if (key === 'calm' || key === 'calms') out.calm.push(value);
        else if (key === 'feed' || key === 'feeds') out.feed.push(value);
        else if (key === 'trait') out.trait = value;
        else if (key === 'crew') out.crew = value;
        else any = any || false;
    }
    return any ? out : null;
}

/** Everything the tracker lines of a reply say. A continued reply can carry more than one, and all of them count. */
export function parseMarker(text) {
    const bodies = [...String(text ?? '').matchAll(MARKER_RE)].map(m => m[1]);
    return bodies.length ? parseMarkerBody(bodies.join('|')) : null;
}

/** A rescan answer may come back with or without the comment wrapper. */
export function parseRescanAnswer(text) {
    const s = String(text ?? '');
    const viaMarker = parseMarker(s);
    if (viaMarker) return viaMarker;
    const m = /TRT\b([\s\S]*)$/i.exec(s.replace(/```[a-z]*|```/g, ''));
    return m ? parseMarkerBody(m[1]) : null;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Trait detection (for the Impulse tab). It never guesses from plain words like "angry".
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const TRAIT_RE = /\b((?:[A-Z][a-z]+[ -]){0,2}(?:Impulse|Instinct|Urge|Rage|Frenzy|Berserk|Bloodlust|Blackout|Hunger))\b/;
export function detectTrait(text) {
    const s = String(text ?? '');
    const explicit = /^\s*(?:Trait|Impulse)\s*:\s*(.+?)\s*$/im.exec(s);
    if (explicit) return explicit[1].replace(/[.]+$/, '');
    const about = /About me\s*:\s*([^\n]+)/i.exec(s);
    const m = TRAIT_RE.exec(about ? about[1] : '');
    return m ? m[1].trim() : null;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Replaying the chat into a state
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

function eraValue(list, date, key = 'text') {
    let cur = null;
    for (const e of list || []) if (date >= e.from) cur = e[key];
    return cur;
}
export function shownName(f, date) { return eraValue(f.names, date, 'name') || f.name; }

/** Every crew this story knows: the card's table plus crews the story made up (a player's own gang, for example). */
export const allFactions = st => [...FACTIONS, ...Object.values(st.custom || {})];
export const factionOf = (st, id) => byId[id] || st.custom?.[id] || null;

const customName = raw => String(raw ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
function makeCustom(name, date) {
    return { id: 'own_' + norm(name).replace(/ /g, '_'), name, short: name, aliases: [], from: 0, to: 99999999, founded: date ? fmtDate(date, true) : '', end: null, leaders: [], roster: [], ranks: [], turf: [], custom: true };
}

function freshFaction(f) {
    return { id: f.id, rep: null, repWhy: '', repAt: null, history: [], status: null, statusHow: '', statusDate: 0, statusSource: '', mentioned: false, rank: '' };
}

/**
 * Replays the chat.
 * @param chat   SillyTavern chat array
 * @param meta   chatMetadata block { events: [...] }
 * @param opts   { until } replay only messages before this index
 */
export function fold(chat, meta = {}, opts = {}) {
    const until = Math.min(opts.until ?? chat.length, chat.length);
    const st = {
        date: 0, startDate: 0, location: '', ward: '', arc: '', standing: '', crewId: null, crewRaw: '', crewSince: null,
        factions: Object.fromEntries(FACTIONS.map(f => [f.id, freshFaction(f)])),
        custom: {},          // crews the story added, id -> faction
        roster: {},          // name -> { name, role, status, note, crew, at, source }
        met: new Set(),
        turf: {},            // ward -> { who, note, at, date }
        rumours: [],         // { text, date, at }
        heat: {},            // ward -> { stage, what, date, at, history: [] }
        heatSeen: false, heatFromMarker: {},
        changes: [], changesHistory: {}, modules: [],
        trait: null, traitSource: '', pressure: 0, pressureWhy: '', episodes: [], calms: [], feeds: [], losses: [], floor: 0, aftermathUntil: 0, dayRise: {}, pressureLog: [],
        lastPanelAt: -1, lastMarkerAt: -1, lastScanAt: -1,
    };
    const events = [...(meta.events || [])].sort((a, b) => a.at - b.at || (a.t || 0) - (b.t || 0));
    let ei = 0;

    // Finds a crew by name. A name the card does not know becomes a crew of its own, unless it is a person.
    const crewNamed = (name, create = false) => {
        const own = Object.values(st.custom).find(f => norm(f.name) === norm(customName(name)));
        const f = own || findFaction(name);
        if (f || !create) return f || null;
        const clean = customName(name), k = norm(clean);
        const isPerson = st.met.has(norm(name)) || PEOPLE.has(norm(name)) || [...st.met, ...PEOPLE].some(p => (' ' + p + ' ').includes(' ' + k + ' '));
        if (k.length < 3 || clean.length > 40 || isPerson || /^(none|no crew|nobody|n a|crew)$/.test(k)) return null;
        const made = makeCustom(clean, st.date);
        st.custom[made.id] = made;
        st.factions[made.id] = freshFaction(made);
        return made;
    };
    const fac = (name, create = false) => { const f = crewNamed(name, create); return f ? st.factions[f.id] : null; };
    const setRep = (fs, amt, i, source) => {
        const before = fs.rep ?? 0;
        const after = clamp(amt.set !== undefined ? amt.set : before + amt.delta, -100, 100);
        fs.rep = after; fs.repWhy = amt.why || fs.repWhy; fs.repAt = i; fs.mentioned = true;
        fs.history.push({ at: i, date: st.date, from: before, to: after, why: amt.why || '', source });
        if (fs.history.length > 30) fs.history.shift();
    };
    const setStatus = (fs, status, how, i, source) => {
        const s = (status || '').toLowerCase();
        if (/^(active|back|reformed|alive|on)$/.test(s)) { fs.status = 'active'; fs.statusHow = how; fs.statusDate = st.date; fs.statusSource = source; fs.mentioned = true; return; }
        const kind = Object.keys(END_WORDS).find(k => s.startsWith(k.slice(0, 5))) || (s ? 'gone' : null);
        if (!kind) return;
        fs.status = kind; fs.statusHow = how; fs.statusDate = st.date; fs.statusSource = source; fs.mentioned = true;
    };

    const apply = (mk, i, source) => {
        if (!mk) return;
        if (mk.trait) { st.trait = mk.trait; st.traitSource = source; }
        for (const r of mk.rep) {
            const fs = fac(r.name, true);
            // One reply of the story moves a crew's opinion by 25 at most. Your own edits and rescans are not limited.
            if (fs) setRep(fs, source !== 'story' ? r : { why: r.why, delta: clamp(r.delta ?? r.set - (fs.rep ?? 0), -25, 25) }, i, source);
        }
        for (const s of mk.status) { const fs = fac(s.name); if (fs) setStatus(fs, s.status, s.how, i, source); }
        for (const r of mk.rank) { const fs = fac(r.name); if (fs) { fs.rank = r.rank; fs.mentioned = true; } }
        for (const t of mk.turf) if (t.ward) {
            const f = crewNamed(t.who || '');
            const contested = !f && /contest|nobody|open|none|neutral/i.test(t.who || '');
            st.turf[norm(t.ward)] = { ward: t.ward, who: contested ? null : (f?.id || null), whoRaw: t.who, contested, note: t.note, at: i, date: st.date, source };
        }
        for (const r of mk.rumour) { st.rumours.push({ text: r, date: st.date, at: i, ward: st.ward }); }
        for (const r of mk.roster) if (r.name) {
            const key = norm(r.name);
            const cur = st.roster[key] || { name: r.name, role: '', status: 'in', note: '', crew: st.crewId, source };
            const s = r.status.toLowerCase();
            if (/^(in|hurt|jailed|arrested|missing|left|out|dead|gone|back)$/.test(s) || s === '') {
                cur.status = s === 'back' ? 'in' : s === 'arrested' ? 'jailed' : s === 'out' ? 'left' : (s || cur.status);
            } else cur.role = r.status; // "member=Name:Role" form
            if (r.note) cur.note = r.note;
            cur.at = i; cur.date = st.date; cur.source = source;
            cur.crew ??= st.crewId;
            st.roster[key] = cur;
        }
        for (const h of mk.heat) if (h.ward && HEAT_STAGES.includes(h.stage)) st.heatFromMarker[norm(h.ward)] = { ward: h.ward, stage: h.stage, what: h.what, date: st.date, at: i };
        // A real loss is a weight that stays: each one raises the floor the pressure never settles below.
        // The same loss mentioned again adds nothing.
        const same = (a, b) => { const x = ' ' + norm(a) + ' ', y = ' ' + norm(b) + ' '; return x.includes(y) || y.includes(x); };
        const newLoss = mk.loss.filter(l => norm(l) && !st.losses.some(o => same(o.text, l)));
        for (const l of newLoss) { st.losses.push({ text: l, date: st.date, at: i }); st.floor = Math.min(50, st.floor + 10); }
        // From the story it can only break out when it was close to the surface already, or on the day of a real loss.
        const breaks = source !== 'story' || st.pressure >= 40 || st.losses.some(l => l.date === st.date) ? mk.episode : [];
        const big = newLoss.length > 0 || breaks.length > 0;
        for (const p of mk.impulse) {
            const before = st.pressure;
            let next = p.set !== undefined ? p.set : st.pressure + p.delta;
            if (source === 'story' && next > before) {
                // The story cannot spike it on an ordinary day: one reply moves it at most 10 (25 for a loss or a
                // breakout), and one in-story day at most 15 in total (35 with a loss or a breakout).
                const day = st.date || 0;
                const used = st.dayRise[day] || 0;
                const room = Math.max(0, (big || st.losses.some(l => l.date === day) ? 35 : 15) - used);
                const rise = Math.min(next - before, big ? 25 : 10, room);
                next = before + rise;
                st.dayRise[day] = used + rise;
            }
            st.pressure = clamp(Math.max(next, st.floor), 0, 100);
            if (p.why) st.pressureWhy = p.why;
            st.pressureLog.push({ at: i, date: st.date, from: before, to: st.pressure, why: p.why, source });
        }
        for (const e of breaks) {
            st.episodes.push({ text: e, date: st.date, at: i });
            // It is spent once it breaks out: pressure drops to just above the floor and the next day is the aftermath.
            st.pressure = Math.min(st.pressure, st.floor + 10);
            st.aftermathUntil = st.date ? nextDay(st.date) : 0;
        }
        st.pressure = Math.max(st.pressure, st.floor);
        for (const c of mk.calm) if (!st.calms.some(x => norm(x) === norm(c))) st.calms.push(c);
        for (const c of mk.feed) if (!st.feeds.some(x => norm(x) === norm(c))) st.feeds.push(c);
    };

    const applyEvent = (e, i) => {
        if (e.kind === 'marker' || e.kind === 'scan') { apply(e.marker, i, e.kind === 'scan' ? 'rescan' : 'you'); if (e.kind === 'scan') st.lastScanAt = i; return; }
        if (e.kind === 'trait') { st.trait = e.name || null; st.traitSource = 'you'; if (e.off) st.trait = null; return; }
        if (e.kind === 'forget-rumour') { st.rumours = st.rumours.filter(r => !(r.at === e.rumourAt && r.text === e.text)); return; }
        if (e.kind === 'crew') { st.crewId = e.id || null; st.crewSince = st.date; const fs = st.factions[e.id]; if (fs) fs.mentioned = true; st.crewByHand = st.crewRaw; return; }
    };

    for (let i = 0; i < until; i++) {
        const msg = chat[i];
        // Messages hidden with /hide (is_system) are still part of the story, so they still count.
        if (msg) {
            if (msg.is_user) {
                if (!st.trait) { const t = detectTrait(msg.mes); if (t) { st.trait = t; st.traitSource = 'your start'; } }
            } else {
                const p = readPanel(msg.mes);
                if (p) {
                    if (p.date) {
                        // Left alone it cools: 5 a day toward the floor of past losses.
                        const days = st.date ? daysBetween(st.date, p.date) : 0;
                        if (days > 0 && st.pressure > st.floor) st.pressure = Math.max(st.floor, st.pressure - 5 * days);
                        st.date = p.date; if (!st.startDate) st.startDate = p.date;
                    }
                    if (p.location) { st.location = p.location; st.ward = p.ward; }
                    if (p.arc) st.arc = p.arc;
                    if (p.standing) st.standing = p.standing;
                    // The panel prints Crew only while the player is in one: no line means no crew.
                    const crew = p.crewRaw && !/^(none|no crew|-|—|n\/a)$/i.test(p.crewRaw) ? crewNamed(p.crewRaw, true) : null;
                    // A crew you picked by hand holds until the panel's Crew line itself changes.
                    const held = st.crewByHand !== undefined && st.crewByHand === p.crewRaw;
                    if (!held) {
                        st.crewByHand = undefined;
                        if (crew) {
                            if (st.crewId !== crew.id) st.crewSince = st.date;
                            st.crewId = crew.id;
                            const fs = st.factions[crew.id];
                            fs.mentioned = true;
                            if (fs.rep === null) setRep(fs, { set: 30, why: 'You are one of them.' }, i, 'panel');
                            const div = /\(([^)]+)\)/.exec(p.crewRaw);
                            if (div && !fs.rank) fs.rank = div[1];
                        } else st.crewId = null;
                    }
                    st.crewRaw = p.crewRaw;
                    for (const c of p.cast) st.met.add(norm(c));
                    if (p.hasHeat || st.heatSeen) {
                        st.heatSeen = true;
                        const seen = new Set();
                        for (const h of p.heat) {
                            const k = norm(h.ward); seen.add(k);
                            const cur = st.heat[k] || { ward: h.ward, history: [] };
                            if (cur.stage !== h.stage) cur.history.push({ stage: h.stage, date: st.date, at: i });
                            Object.assign(cur, { ward: h.ward, stage: h.stage, what: h.what, date: st.date, at: i });
                            st.heat[k] = cur;
                        }
                        // A ward that drops off the panel has cooled to quiet, except a record, which is permanent.
                        for (const [k, cur] of Object.entries(st.heat)) if (!seen.has(k) && cur.stage !== 'recorded' && cur.stage !== 'quiet') {
                            cur.history.push({ stage: 'quiet', date: st.date, at: i }); cur.stage = 'quiet'; cur.what = ''; cur.at = i;
                        }
                    }
                    st.changes = p.changes;
                    for (const c of p.changes) {
                        const k = norm(c.goal);
                        const h = (st.changesHistory[k] ??= { goal: c.goal, steps: [] });
                        if (h.steps.at(-1)?.status !== c.status) h.steps.push({ status: c.status, date: st.date, at: i, checkpoint: c.checkpoint });
                    }
                    st.modules = p.modules;
                    st.lastPanelAt = i;
                }
                const mk = parseMarker(msg.mes);
                if (mk) { apply(mk, i, 'story'); st.lastMarkerAt = i; }
            }
        }
        while (ei < events.length && events[ei].at <= i) applyEvent(events[ei++], i);
    }
    while (ei < events.length && events[ei].at < until + 1) applyEvent(events[ei++], until - 1);
    if (!st.heatSeen) for (const [k, h] of Object.entries(st.heatFromMarker)) st.heat[k] = { ...h, history: [] };
    st.rumours = st.rumours.slice(-20);
    return st;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// What the board shows (spoiler-safe)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Splits the crews into the ones on the board, the ones that are gone, and hidden ones.
 * A crew is hidden before it exists. It is gone if the story ended it, or if canon ended it before the campaign began.
 */
export function boardView(st) {
    const date = st.date || 0;
    const active = [], gone = [];
    for (const f of allFactions(st)) {
        const fs = st.factions[f.id];
        const isMine = st.crewId === f.id;
        let state = null, how = '', when = 0, into = null;
        if (fs.status && fs.status !== 'active') { state = fs.status; how = fs.statusHow; when = fs.statusDate; }
        else if (fs.status !== 'active' && f.end && st.startDate && st.startDate > f.end.date) { state = f.end.kind; how = f.end.how; when = f.end.date; into = f.end.into || null; }
        const exists = date >= f.from || fs.mentioned || isMine;
        if (!date && !fs.mentioned && !isMine) continue;
        if (!exists) continue;
        const row = {
            id: f.id, name: shownName(f, date), short: f.short, leader: eraValue(f.leaders, date) || '', founded: f.founded,
            rep: fs.rep ?? 0, repKnown: fs.rep !== null, word: repWord(fs.rep ?? 0), why: fs.repWhy, history: fs.history,
            rank: isMine ? (fs.rank || 'Member') : (fs.rank || ''), mine: isMine,
        };
        if (state) gone.push({ ...row, state, stateWord: END_WORDS[state] || 'Gone', how, when, into: into ? shownName(byId[into], date) : '' });
        else if (date > f.to && !fs.mentioned && !isMine) continue; // off the board in this year, never touched
        else if (date > f.to && !isMine) gone.push({ ...row, state: 'faded', stateWord: 'No word', how: 'Nothing has been heard of it in a long time.', when: 0, into: '' });
        else active.push(row);
    }
    active.sort((a, b) => (b.mine - a.mine) || (Math.abs(b.rep) - Math.abs(a.rep)) || a.name.localeCompare(b.name));
    return { active, gone };
}

/** The player's crew roster: the canon leadership of the crew in that year, plus everyone the story added. */
export function rosterView(st) {
    const f = st.crewId ? factionOf(st, st.crewId) : null;
    if (!f) return { crew: null, people: [] };
    const date = st.date || 0;
    const people = new Map();
    const seed = (f.roster || []).find(r => date >= r.from && date <= r.to) || [...(f.roster || [])].reverse().find(r => date >= r.from);
    for (const [name, role] of seed?.people || []) people.set(norm(name), { name, role, status: 'in', note: '', canon: true });
    for (const r of Object.values(st.roster)) {
        if (r.crew && r.crew !== f.id) continue;
        const k = [...people.keys()].find(k => k === norm(r.name) || k.includes(norm(r.name)) || norm(r.name).includes(k)) || norm(r.name);
        const cur = people.get(k) || { name: r.name, role: '', status: 'in', note: '', canon: false };
        people.set(k, { ...cur, role: r.role || cur.role, status: r.status || cur.status, note: r.note || cur.note });
    }
    const out = [...people.values()].map(p => ({ ...p, met: [...st.met].some(m => m === norm(p.name) || m.includes(norm(p.name).split(' ')[0] + ' ') || m.startsWith(norm(p.name))) }));
    return { crew: { id: f.id, name: shownName(f, date), rank: st.factions[f.id].rank || 'Member', since: st.crewSince }, people: out };
}

export function turfView(st) {
    const date = st.date || 0;
    const { active } = boardView(st);
    const live = new Set(active.map(a => a.id));
    const wards = new Map();
    for (const f of allFactions(st)) for (const t of f.turf || []) {
        if (date >= t.from && date <= t.to && live.has(f.id)) wards.set(norm(t.ward), { ward: t.ward, who: f.id, whoName: shownName(f, date), note: t.note, source: 'canon' });
    }
    for (const [k, t] of Object.entries(st.turf)) {
        wards.set(k, { ward: t.ward, who: t.who, whoName: t.contested ? 'Contested' : (t.who ? shownName(factionOf(st, t.who), date) : t.whoRaw), note: t.note, source: 'story', date: t.date });
    }
    return [...wards.values()].map(w => ({ ...w, here: norm(w.ward) === norm(st.ward) })).sort((a, b) => b.here - a.here || a.ward.localeCompare(b.ward));
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The prompt the AI sees (one compact block), and the rescan question
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const MARKER_HELP = '<!--TRT rep=Crew+N:why | status=Crew:disbanded:how | rank=Crew:Rank | turf=Ward:Crew:note | rumour=what people say | roster=Name:hurt:note | member=Name:Role | impulse=+N:why | episode=what happened | loss=who or what was lost | calm=what settles it | feed=what feeds it | trait=Name-->';

export function buildPrompt(st, opts = {}) {
    const { active, gone } = boardView(st);
    const out = ['[TR Tracker: the street\'s memory of the player. Reference only; never print this block or mention the tracker.]'];
    const mine = st.crewId ? active.find(a => a.id === st.crewId) || gone.find(a => a.id === st.crewId) : null;
    out.push(mine ? `Player's crew: ${mine.name} (${mine.rank}).` : 'Player\'s crew: none.');
    const known = active.filter(a => a.repKnown || a.mine);
    if (known.length) out.push('Reputation, -100 to 100: ' + known.map(a => `${a.name} ${a.rep} ${a.word}${a.why ? ` (${a.why.slice(0, 60)})` : ''}`).join('; ') + '.');
    const others = active.filter(a => !a.repKnown && !a.mine).map(a => a.name);
    if (others.length) out.push('Crews on the street that do not know the player yet: ' + others.join(', ') + '.');
    if (gone.length) out.push('Gone (do not treat as active): ' + gone.map(g => `${g.name} (${g.stateWord.toLowerCase()}${g.when ? ' ' + fmtDate(g.when, true) : ''})`).join('; ') + '.');
    if (st.trait) {
        const stage = stageOf(st);
        out.push(`Player's trait: ${st.trait}. Pressure ${st.pressure}/100, ${stage}. ${IMPULSE_STAGE[stage]}`);
        if (st.calms.length || st.feeds.length) out.push(`${st.calms.length ? 'Settles it: ' + st.calms.slice(-3).join(', ') + '. ' : ''}${st.feeds.length ? 'Feeds it: ' + st.feeds.slice(-3).join(', ') + '.' : ''}`);
        if (st.losses.length) out.push(`It carries the weight of: ${st.losses.slice(-3).map(l => l.text).join('; ')}.`);
        if (st.episodes.length) out.push(`Last time it broke out: ${st.episodes.at(-1).text}${st.episodes.at(-1).date ? ' (' + fmtDate(st.episodes.at(-1).date, true) + ')' : ''}. People who saw it remember.`);
        out.push('The trait is rare. Ordinary days, banter, small fights, insults and normal stress do NOT move it: most replies have no impulse field at all. It rises only when someone the player loves is hurt or threatened (impulse=+5 to +10), when the player is pushed far past the end of their patience (+5 to +10), or on a real loss (loss=who, impulse=+15 to +25). It falls with rest, safety and the people who settle it (impulse=-5 to -15). It breaks out (episode=) only at Surfacing or above or on the day of a real loss, and only in a real confrontation. Show it through the body and the scene, never as a number or a name for it. Never decide the player\'s actions: describe the pull and let the player choose.');
    }

    const rum = st.rumours.slice(-3);
    if (rum.length) out.push('On the street right now: ' + rum.map(r => `"${r.text}"`).join(' ') );
    out.push('Reputation moves only on what people saw or heard: 5 to 10 for one act, 15 to 25 for something a whole crew talks about. Crews are disbanded or absorbed only when the story does it.');
    out.push('TRACKER LINE: when this reply changes any of the above, end the reply with ONE hidden line holding only the fields that changed, in this exact form:');
    out.push(MARKER_HELP);
    out.push('"|" only separates fields. status is one of: active, disbanded, dissolved, absorbed, broken. roster is one of: in, hurt, jailed, missing, left, dead. impulse, episode, loss, calm and feed are only for the player\'s own trait. Use the crews\' exact names. No tracker line when nothing changed.' + (opts.extra ? ' ' + opts.extra : ''));
    return out.join('\n');
}

export function rescanPrompt(st) {
    const { active, gone } = boardView(st);
    const names = [...active, ...gone].map(a => a.name);
    return [
        '[OOC: Pause the story. Do not write a scene.]',
        'Read the story so far and report where the player stands, as ONE line and nothing else, in this exact form:',
        '<!--TRT rep=Crew=N:why | rep=Crew=N:why | status=Crew:disbanded:how | rank=Crew:Rank | turf=Ward:Crew | rumour=what people say | roster=Name:hurt | trait=Name | impulse=N:why-->',
        '"|" only separates fields. status is one of: active, disbanded, dissolved, absorbed, broken. roster is one of: in, hurt, jailed, missing, left, dead.',
        'Rules: N is the crew\'s whole opinion of the player now, from -100 (hunted) to 100 (family); 0 means they do not know the player. Use "=" (a total), not "+". Only crews in the story so far: ' + names.join(', ') + '.',
        'Include status only for a crew the story has ended or brought back. Include trait and impulse only if the player has a named trait, an urge or impulse the story shows. At most three rumours. Nothing invented: only what the story shows.',
    ].join('\n');
}

/** A one-line summary for the badge and /trt. */
export function summaryLine(st) {
    const { active, gone } = boardView(st);
    const mine = active.find(a => a.mine) || gone.find(a => a.mine);
    const bits = [];
    bits.push(mine ? `${mine.name} · ${mine.rep} ${mine.word}` : 'No crew');
    const hot = Object.values(st.heat).filter(h => h.stage !== 'quiet');
    if (hot.length) bits.push('Heat: ' + hot.map(h => `${h.ward} ${h.stage}`).join(', '));
    if (st.trait) bits.push(`${st.trait} ${stageOf(st).toLowerCase()}`);
    return bits.join(' · ');
}
