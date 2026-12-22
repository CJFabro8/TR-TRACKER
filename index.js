/**
 * TR Tracker — SillyTavern glue and interface, made for the Tokyo Revengers Living World card.
 *
 * Each reply:
 *   1. The generate interceptor replays the chat (core.fold) and injects one compact block (core.buildPrompt):
 *      the player's crew, reputation with each crew on the street, crews that are gone, the trait, rumours,
 *      and how to write the hidden tracker line. It strips old tracker lines from the copy that is sent.
 *   2. The AI ends a reply that changed something with <!--TRT ...-->. It is invisible in the chat.
 *   3. The tracker redraws. A Rescan button asks the AI to re-read the story and correct the whole board.
 *
 * It never writes into the bot's panel, another extension's block, or the character card. It only READS the
 * panel lines Date, Location, Arc, Crew, Cast, Standing, Police heat, Changes and Module.
 */
import {
    VERSION, allFactions, factionOf, fold, boardView, rosterView, turfView, buildPrompt, rescanPrompt, parseMarker, parseRescanAnswer,
    stripMarkers, summaryLine, findFaction, stageOf, repWord, pressureWord, fmtDate, HEAT_STAGES, HEAT_WORDS, clamp, norm, emptyMarker,
} from './core.js';

const MODULE = 'tr_tracker';
const META = 'tr_tracker';
const PROMPT_KEY = 'TR_TRACKER';
const LOG = '[TR Tracker]';

const DEFAULTS = { enabled: true, badge: true, badgePos: null, toasts: true, depth: 1, rescanDepth: 0 };

const ctx = () => globalThis.SillyTavern.getContext();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, kind = 'info') => { try { globalThis.toastr?.[kind]?.(m, 'TR Tracker'); } catch { /* no toastr */ } };

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Settings and per-chat data
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

function settings() {
    const store = ctx().extensionSettings;
    store[MODULE] ??= structuredClone(DEFAULTS);
    for (const [k, v] of Object.entries(DEFAULTS)) if (store[MODULE][k] === undefined) store[MODULE][k] = structuredClone(v);
    return store[MODULE];
}
const saveSettings = () => ctx().saveSettingsDebounced();

function chatMeta() {
    const c = ctx();
    if (!c.chatMetadata) return null;
    const m = (c.chatMetadata[META] ??= {});
    m.events ??= [];
    return m;
}
function saveMeta() {
    const c = ctx();
    if (typeof c.saveMetadataDebounced === 'function') c.saveMetadataDebounced();
    else if (typeof c.saveMetadata === 'function') c.saveMetadata();
}
const hasChat = () => { const c = ctx(); return !!(c.chatId || (typeof c.getCurrentChatId === 'function' && c.getCurrentChatId())); };

function state(until) { return fold(ctx().chat || [], chatMeta() || {}, until === undefined ? {} : { until }); }

/** Saves a player edit at the latest message, so it replays in order and goes away if that message is deleted. */
function addEdit(marker, kind = 'marker') {
    const meta = chatMeta();
    if (!meta) return 'Open a chat first.';
    const at = Math.max(0, (ctx().chat || []).length - 1);
    meta.events.push({ at, kind, marker, t: Date.now() });
    saveMeta();
    refreshAll();
    return '';
}
function addRaw(ev) {
    const meta = chatMeta();
    if (!meta) return;
    meta.events.push({ at: Math.max(0, (ctx().chat || []).length - 1), t: Date.now(), ...ev });
    saveMeta();
    refreshAll();
}
const mk = fill => Object.assign(emptyMarker(), fill);

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The reply cycle
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

function targetIndex(type) {
    const chat = ctx().chat || [];
    const last = chat.at(-1);
    if (last && !last.is_user && ['swipe', 'regenerate', 'continue'].includes(type)) return chat.length - 1;
    return chat.length;
}

function clearPrompt() { try { ctx().setExtensionPrompt(PROMPT_KEY, '', 1, 0, false, 0); } catch { /* older builds */ } }

function looksLikeOurCard() {
    // The tracker is built for the Living World card. It stays quiet in chats without its panel, so it costs
    // nothing in other chats. A chat counts once any reply has a "Date: YYYY | Mon D" panel line.
    const chat = ctx().chat || [];
    return chat.some(m => !m.is_user && /^\s*Date:\s*\d{4}\s*\|/m.test(m.mes || ''));
}

globalThis.trTrackerInterceptor = async function (chat, _contextSize, _abort, type) {
    try {
        const s = settings();
        if (!s.enabled || !hasChat()) { clearPrompt(); return; }
        if (looksLikeOurCard() || (chatMeta()?.events || []).length) {
            const st = state(targetIndex(type));
            // Quiet jobs (summaries, other extensions, our rescan) and impersonation must not be told to add a tracker line.
            const text = type === 'quiet' || type === 'impersonate' ? '' : buildPrompt(st);
            ctx().setExtensionPrompt(PROMPT_KEY, text, 1, clamp(Number(s.depth) || 1, 0, 20), false, 0);
        } else clearPrompt();
        for (let i = 0; i < chat.length; i++) {
            const m = chat[i];
            if (m && typeof m.mes === 'string' && m.mes.includes('TRT')) {
                const clean = stripMarkers(m.mes);
                if (clean !== m.mes) chat[i] = { ...m, mes: clean };
            }
        }
    } catch (e) {
        console.error(LOG, 'interceptor failed; the reply goes on without tracker context', e);
    }
};

const crewIn = (st, name) => allFactions(st).find(f => f.custom && norm(f.name) === norm(name)) || findFaction(name);

function announce(mesId) {
    if (!settings().toasts) return;
    const msg = (ctx().chat || [])[Number(mesId)];
    if (!msg || msg.is_user) return;
    const m = parseMarker(msg.mes);
    if (!m) return;
    const st = state();
    const bits = [];
    for (const r of m.rep) {
        const f = crewIn(st, r.name);
        if (!f) continue;
        const v = st.factions[f.id].rep ?? 0;
        bits.push(`${f.short} → ${v} ${repWord(v)}`);
    }
    for (const s of m.status) bits.push(`${s.name}: ${s.status}`);
    if (m.rumour.length) bits.push('New rumour');
    if (st.episodes.some(e => e.at === Number(mesId))) bits.push(`${st.trait || 'The trait'} broke out`);
    if (bits.length) toast(bits.join(' · '));
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Rescan
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

let rescanning = false;
async function rescan() {
    if (rescanning) return 'A rescan is already running.';
    const c = ctx();
    const gq = c.generateQuietPrompt;
    if (typeof gq !== 'function') return 'This SillyTavern build has no quiet generation, so rescan cannot run.';
    if (!hasChat() || !(c.chat || []).length) return 'Open a chat with some story first.';
    rescanning = true;
    renderDrawer();
    try {
        const q = rescanPrompt(state());
        // Older builds take (prompt, quietToLoud, skipWIAN); newer ones take one options object.
        const answer = gq.length >= 2 ? await gq(q, false, false) : await gq({ quietPrompt: q, quietToLoud: false, skipWIAN: false });
        const marker = parseRescanAnswer(answer);
        if (!marker) { toast('The AI did not answer with a tracker line. Nothing changed.', 'error'); return 'No tracker line in the answer.'; }
        addEdit(marker, 'scan');
        const n = marker.rep.length + marker.status.length + marker.roster.length + marker.turf.length + marker.rumour.length;
        toast(`Rescan done: ${n} thing${n === 1 ? '' : 's'} updated.`);
        return `Rescan done (${n} updates).`;
    } catch (e) {
        console.error(LOG, 'rescan failed', e);
        toast('Rescan failed: ' + (e?.message || e), 'error');
        return 'Rescan failed.';
    } finally {
        rescanning = false;
        refreshAll();
    }
}

function undoRescan() {
    const meta = chatMeta();
    if (!meta) return 'No chat.';
    const i = meta.events.map(e => e.kind).lastIndexOf('scan');
    if (i < 0) return 'No rescan to undo.';
    meta.events.splice(i, 1);
    saveMeta(); refreshAll();
    return 'The last rescan was undone.';
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The badge and the drawer
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

let tab = 'factions';
const TABS = [['factions', 'Factions'], ['crew', 'Crew'], ['heat', 'Police'], ['turf', 'Territory'], ['rumours', 'Rumours'], ['changes', 'Changes'], ['impulse', 'Impulse']];

function renderBadge() {
    let b = document.getElementById('trt-badge');
    const s = settings();
    if (!s.enabled || !s.badge || !hasChat() || !looksLikeOurCard()) { b?.remove(); return; }
    if (!b) {
        b = document.createElement('div');
        b.id = 'trt-badge';
        document.body.append(b);
        makeDraggable(b);
    }
    if (s.badgePos) { b.style.left = s.badgePos.x + 'px'; b.style.top = s.badgePos.y + 'px'; b.style.right = 'auto'; }
    const st = state();
    const { active, gone } = boardView(st);
    const mine = active.find(a => a.mine) || gone.find(a => a.mine);
    const hot = Object.values(st.heat).some(h => ['swept', 'pinned', 'recorded'].includes(h.stage));
    b.classList.toggle('trt-hot', hot);
    b.classList.toggle('trt-surge', !!st.trait && st.pressure >= 75);
    b.innerHTML = `<span class="trt-mark">卍</span><span class="trt-badge-text"><b>${esc(mine ? mine.short : 'No crew')}</b><small>${mine ? `${mine.rep} · ${esc(mine.word)}` : esc(st.date ? fmtDate(st.date, true) : 'TR Tracker')}</small></span>`;
    b.title = summaryLine(st) + ' — click to open';
}

function makeDraggable(el) {
    let start = null, moved = false;
    el.addEventListener('pointerdown', e => { start = { x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop }; moved = false; el.setPointerCapture?.(e.pointerId); });
    el.addEventListener('pointermove', e => {
        if (!start) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        el.style.left = clamp(start.l + dx, 0, innerWidth - el.offsetWidth) + 'px';
        el.style.top = clamp(start.t + dy, 0, innerHeight - el.offsetHeight) + 'px';
        el.style.right = 'auto';
    });
    el.addEventListener('pointerup', () => {
        if (moved) { settings().badgePos = { x: el.offsetLeft, y: el.offsetTop }; saveSettings(); } else toggleDrawer(true);
        start = null;
    });
}

function toggleDrawer(open) {
    let d = document.getElementById('trt-drawer');
    if (open === false || (d && open === undefined)) { d?.remove(); return; }
    if (!d) { d = document.createElement('aside'); d.id = 'trt-drawer'; document.body.append(d); }
    renderDrawer();
}

function renderDrawer() {
    const d = document.getElementById('trt-drawer');
    if (!d) return;
    // A redraw while you are typing in the tracker would eat the text: wait for the next one.
    if (d.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const old = d.querySelector('.trt-body');
    const keep = old && d.dataset.tab === tab ? { top: old.scrollTop, open: [...old.querySelectorAll('.trt-faction')].filter(x => x.querySelector('details')?.open).map(x => x.dataset.id) } : null;
    const st = hasChat() ? state() : null;
    const tabs = TABS.filter(([id]) => id !== 'impulse' || st?.trait);
    if (!tabs.some(([id]) => id === tab)) tab = 'factions';
    const head = st?.date ? `${fmtDate(st.date)}${st.ward ? ' · ' + esc(st.ward) : ''}` : '';
    d.innerHTML = `<header><div class="trt-title"><span class="trt-mark">卍</span> TR Tracker <small>${VERSION}</small><div class="trt-sub">${head}${st?.standing ? ` · <i>${esc(st.standing)}</i>` : ''}</div></div>
        <div class="trt-head-btns"><button class="menu_button trt-rescan" title="Ask the AI to re-read the story it can still see and correct the board">${rescanning ? 'Reading…' : '↻ Rescan'}</button><button class="menu_button trt-x" title="Close">✕</button></div></header>
      <nav>${tabs.map(([id, t]) => `<button class="trt-tab ${tab === id ? 'on' : ''}" data-tab="${id}">${t}</button>`).join('')}</nav><section class="trt-body"></section>`;
    d.querySelector('.trt-x').onclick = () => toggleDrawer(false);
    d.querySelector('.trt-rescan').onclick = () => rescan();
    d.querySelectorAll('.trt-tab').forEach(b => b.onclick = () => { tab = b.dataset.tab; renderDrawer(); });
    const body = d.querySelector('.trt-body');
    if (!st) { body.innerHTML = '<p class="trt-muted">Open a chat with the Living World card.</p>'; return; }
    if (!st.date && !(chatMeta()?.events || []).length) { body.innerHTML = '<p class="trt-muted">No panel yet. The board fills in once the story starts (the first reply with a Date line).</p>'; return; }
    ({ factions: renderFactions, crew: renderCrew, heat: renderHeat, turf: renderTurf, rumours: renderRumours, changes: renderChanges, impulse: renderImpulse })[tab](body, st);
    d.dataset.tab = tab;
    if (keep) {
        body.querySelectorAll('.trt-faction').forEach(x => { if (keep.open.includes(x.dataset.id)) x.querySelector('details').open = true; });
        body.scrollTop = keep.top;
    }
}

const repBar = v => `<div class="trt-rep"><div class="trt-rep-mid"></div><div class="trt-rep-fill ${v < 0 ? 'neg' : 'pos'}" style="${v < 0 ? `right:50%;width:${-v / 2}%` : `left:50%;width:${v / 2}%`}"></div></div>`;

function renderFactions(body, st) {
    const { active, gone } = boardView(st);
    const card = (r, isGone) => `<div class="trt-card trt-faction ${r.mine ? 'mine' : ''} ${isGone ? 'gone' : ''}" data-id="${r.id}">
        <div class="trt-row trt-between"><h4>${esc(r.name)}${r.mine ? ' <span class="trt-pill">your crew</span>' : ''}</h4><span class="trt-status ${isGone ? 'off' : 'on'}">${isGone ? esc(r.stateWord) : 'Active'}</span></div>
        ${isGone ? `<p class="trt-muted">${r.when ? esc(fmtDate(r.when)) + ' · ' : ''}${esc(r.how)}${r.into ? ` Now part of ${esc(r.into)}.` : ''}</p>` : `<p class="trt-muted">${r.leader ? 'Led by ' + esc(r.leader) : ''}${r.mine ? ` · you: <b>${esc(r.rank)}</b>` : ''}</p>`}
        <div class="trt-row trt-between"><span class="trt-repnum"><b>${r.rep > 0 ? '+' : ''}${r.rep}</b> ${esc(r.word)}</span>${isGone ? '' : `<span class="trt-row"><button class="menu_button trt-sm" data-d="-5">−5</button><button class="menu_button trt-sm" data-d="5">+5</button></span>`}</div>
        ${repBar(r.rep)}
        ${r.why ? `<p class="trt-why">${esc(r.why)}</p>` : ''}
        <details class="trt-more"><summary>more</summary>
          ${r.history.length ? `<ul class="trt-hist">${r.history.slice(-6).reverse().map(h => `<li>${h.date ? esc(fmtDate(h.date, true)) + ' · ' : ''}${h.from} → <b>${h.to}</b>${h.why ? ' · ' + esc(h.why) : ''}${h.source !== 'story' ? ` <small>(${esc(h.source)})</small>` : ''}</li>`).join('')}</ul>` : '<p class="trt-muted">No changes yet.</p>'}
          <div class="trt-row">${isGone ? `<button class="menu_button trt-sm" data-act="back">It's back</button>` : `<button class="menu_button trt-sm" data-act="gone">Mark disbanded</button><button class="menu_button trt-sm" data-act="absorbed">Mark absorbed</button>`}${!r.mine ? `<button class="menu_button trt-sm" data-act="join">This is my crew</button>` : ''}</div>
        </details></div>`;
    body.innerHTML = (active.length ? active.map(r => card(r, false)).join('') : '<p class="trt-muted">No crew is on the street in this year.</p>')
        + (gone.length ? `<h5 class="trt-section">Gone</h5>${gone.map(r => card(r, true)).join('')}` : '')
        + `<p class="trt-muted trt-small">Crews appear when they exist in your year. Reputation runs from −100 (hunted) to +100 (family); 0 means they don't know you.</p>`;
    body.querySelectorAll('.trt-faction').forEach(el => {
        const f = factionOf(st, el.dataset.id);
        el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => addEdit(mk({ rep: [{ name: f.name, delta: Number(b.dataset.d), why: 'Changed by hand' }] })));
        el.querySelector('[data-act=gone]')?.addEventListener('click', () => addEdit(mk({ status: [{ name: f.name, status: 'disbanded', how: 'Marked by hand.' }] })));
        el.querySelector('[data-act=absorbed]')?.addEventListener('click', () => addEdit(mk({ status: [{ name: f.name, status: 'absorbed', how: 'Marked by hand.' }] })));
        el.querySelector('[data-act=back]')?.addEventListener('click', () => addEdit(mk({ status: [{ name: f.name, status: 'active', how: '' }] })));
        el.querySelector('[data-act=join]')?.addEventListener('click', () => addRaw({ kind: 'crew', id: f.id }));
    });
}

const STATUS_WORDS = { in: 'In', hurt: 'Hurt', jailed: 'Jailed', missing: 'Missing', left: 'Left', dead: 'Dead', gone: 'Gone' };
function renderCrew(body, st) {
    const r = rosterView(st);
    if (!r.crew) {
        body.innerHTML = `<p class="trt-muted">You're not in a crew. The roster fills in when the panel prints a Crew line, or when you mark a crew as yours on the Factions tab.</p>`;
        return;
    }
    body.innerHTML = `<div class="trt-card mine"><h4>${esc(r.crew.name)}</h4><p class="trt-muted">You: <b>${esc(r.crew.rank)}</b>${r.crew.since ? ' · since ' + esc(fmtDate(r.crew.since, true)) : ''}</p></div>
      <div class="trt-roster">${r.people.map(p => `<div class="trt-person s-${esc(p.status)}"><div><b>${esc(p.name)}</b><small>${esc(p.role || 'Member')}${p.note ? ' · ' + esc(p.note) : ''}</small></div><div class="trt-row"><span class="trt-pill s-${esc(p.status)}">${esc(STATUS_WORDS[p.status] || p.status)}</span>${p.met ? '<span class="trt-pill met" title="You have been in a scene with them">met</span>' : ''}</div></div>`).join('')}</div>
      <p class="trt-muted trt-small">The top of the roster is the crew's leadership in your year. Anyone the story brings in, hurts, locks up or loses is updated from the story.</p>`;
}

function renderHeat(body, st) {
    const wards = Object.values(st.heat);
    if (!st.heatSeen && !wards.length) {
        body.innerHTML = '<p class="trt-muted">No police heat yet. The card prints a <b>Police heat:</b> line once the police take notice of a ward; it shows up here when it does.</p>';
        return;
    }
    const meter = stage => `<div class="trt-heat">${HEAT_STAGES.map((s, i) => `<span class="${i <= HEAT_STAGES.indexOf(stage) ? 'lit' : ''} h${i}" title="${HEAT_WORDS[s]}"></span>`).join('')}</div>`;
    body.innerHTML = (wards.length ? wards.sort((a, b) => HEAT_STAGES.indexOf(b.stage) - HEAT_STAGES.indexOf(a.stage)).map(h => `<div class="trt-card"><div class="trt-row trt-between"><h4>${esc(h.ward)}</h4><b class="trt-heatword h${HEAT_STAGES.indexOf(h.stage)}">${esc(HEAT_WORDS[h.stage] || h.stage)}</b></div>${meter(h.stage)}${h.what ? `<p>${esc(h.what)}</p>` : ''}${h.history?.length > 1 ? `<p class="trt-muted trt-small">${h.history.slice(-5).map(x => `${esc(fmtDate(x.date, true))}: ${esc(x.stage)}`).join(' → ')}</p>` : ''}</div>`).join('') : '<p class="trt-muted">Every ward is quiet.</p>')
        + '<p class="trt-muted trt-small">Quiet → Noticed → Swept → Pinned → Recorded. A record is permanent.</p>';
}

function renderTurf(body, st) {
    const t = turfView(st);
    body.innerHTML = (st.ward ? `<p>You are in <b>${esc(st.ward)}</b>.</p>` : '')
        + (t.length ? t.map(w => `<div class="trt-card ${w.here ? 'mine' : ''}"><div class="trt-row trt-between"><h4>${esc(w.ward)}${w.here ? ' <span class="trt-pill">you are here</span>' : ''}</h4><b>${esc(w.whoName || '—')}</b></div>${w.note ? `<p class="trt-muted">${esc(w.note)}</p>` : ''}${w.source === 'story' ? `<p class="trt-muted trt-small">From the story${w.date ? ', ' + esc(fmtDate(w.date, true)) : ''}</p>` : ''}</div>`).join('') : '<p class="trt-muted">No ward is claimed yet in this year.</p>');
}

function renderRumours(body, st) {
    const list = [...st.rumours].reverse();
    body.innerHTML = list.length ? list.map(r => `<div class="trt-card trt-rumour"><p>“${esc(r.text)}”</p><div class="trt-row trt-between"><small class="trt-muted">${r.date ? esc(fmtDate(r.date, true)) : ''}${r.ward ? ' · ' + esc(r.ward) : ''}</small><button class="menu_button trt-sm" data-at="${r.at}" data-text="${esc(r.text)}">forget</button></div></div>`).join('')
        : '<p class="trt-muted">Nothing on the street about you yet. Rumours are what people say, true or not.</p>';
    body.querySelectorAll('[data-at]').forEach(b => b.onclick = () => addRaw({ kind: 'forget-rumour', rumourAt: Number(b.dataset.at), text: b.dataset.text }));
}

function renderChanges(body, st) {
    const hist = Object.values(st.changesHistory);
    const now = new Set(st.changes.map(c => norm(c.goal)));
    body.innerHTML = (hist.length ? hist.map(h => {
        const last = h.steps.at(-1);
        return `<div class="trt-card ${now.has(norm(h.goal)) ? 'mine' : 'gone'}"><div class="trt-row trt-between"><h4>${esc(h.goal)}</h4><b>${esc(last?.status || '')}</b></div>${last?.checkpoint ? `<p class="trt-muted">Checkpoint: ${esc(last.checkpoint)}</p>` : ''}<p class="trt-muted trt-small">${h.steps.map(s => `${s.date ? esc(fmtDate(s.date, true)) + ': ' : ''}${esc(s.status)}`).join(' → ')}</p></div>`;
    }).join('') : '<p class="trt-muted">No changes to canon yet. When you set out to stop a canon event, the panel prints a Changes line and it is tracked here.</p>')
        + (st.modules.length ? `<h5 class="trt-section">Modules</h5>${st.modules.map(m => `<div class="trt-card"><div class="trt-row trt-between"><h4>${esc(m.name)}</h4><b>${esc(m.status)}</b></div></div>`).join('')}` : '');
}

function renderImpulse(body, st) {
    const p = st.pressure;
    const stage = stageOf(st);
    body.innerHTML = `<div class="trt-card"><div class="trt-row trt-between"><h4>${esc(st.trait)}</h4><b class="trt-press p${stage === 'Aftermath' ? 0 : Math.min(3, Math.floor(p / 25))}">${esc(stage)}</b></div>
        <div class="trt-pressure"><div class="trt-floor" style="width:${st.floor}%"></div><div style="width:${p}%"></div></div><p class="trt-muted">Pressure <b>${p}</b>/100${st.pressureWhy ? ' · ' + esc(st.pressureWhy) : ''}</p>
        ${st.floor ? `<p class="trt-muted trt-small">Weight of what was lost: <b>${st.floor}</b>. It never settles below this.</p>` : ''}
        <div class="trt-row"><button class="menu_button trt-sm" data-p="-10">Settle (−10)</button><button class="menu_button trt-sm" data-p="10">Push (+10)</button></div></div>
      ${st.calms.length || st.feeds.length ? `<div class="trt-card"><p><b>Settles it:</b> ${esc(st.calms.join(', ') || '—')}</p><p><b>Feeds it:</b> ${esc(st.feeds.join(', ') || '—')}</p></div>` : ''}
      ${st.losses.length ? `<h5 class="trt-section">What it carries</h5>${st.losses.map(l => `<div class="trt-card"><p>${esc(l.text)}</p><small class="trt-muted">${l.date ? esc(fmtDate(l.date, true)) : ''}</small></div>`).join('')}` : ''}
      <h5 class="trt-section">Episodes</h5>${st.episodes.length ? [...st.episodes].reverse().slice(0, 10).map(e => `<div class="trt-card"><p>${esc(e.text)}</p><small class="trt-muted">${e.date ? esc(fmtDate(e.date, true)) : ''}</small></div>`).join('') : '<p class="trt-muted">It has not broken out yet.</p>'}
      <div class="trt-card"><label class="trt-field"><span>Trait name</span><input class="text_pole" id="trt-trait" value="${esc(st.trait)}"></label><div class="trt-row"><button class="menu_button trt-sm" id="trt-trait-save">Rename</button><button class="menu_button trt-sm" id="trt-trait-off">Stop tracking</button></div><p class="trt-muted trt-small">Found ${st.traitSource === 'your start' ? 'in your start message' : st.traitSource === 'you' ? 'because you set it' : 'in the story'}. It only moves for real things: someone you love hurt, a real loss, being pushed past your limit. Ordinary days let it cool.</p></div>`;
    body.querySelectorAll('[data-p]').forEach(b => b.onclick = () => addEdit(mk({ impulse: [{ delta: Number(b.dataset.p), why: 'Changed by hand' }] })));
    body.querySelector('#trt-trait-save').onclick = () => { const v = body.querySelector('#trt-trait').value.trim(); document.activeElement?.blur?.(); if (v) addRaw({ kind: 'trait', name: v }); };
    body.querySelector('#trt-trait-off').onclick = () => { addRaw({ kind: 'trait', off: true }); tab = 'factions'; };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Extensions panel
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const PANEL = `
<div id="trt-settings" class="trt-settings">
 <div class="inline-drawer">
  <div class="inline-drawer-toggle inline-drawer-header"><b>卍 TR Tracker</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
  <div class="inline-drawer-content">
   <label class="checkbox_label"><input type="checkbox" data-g="enabled"> Enabled</label>
   <label class="checkbox_label"><input type="checkbox" data-g="badge"> Show the floating badge</label>
   <label class="checkbox_label"><input type="checkbox" data-g="toasts"> Pop-ups when reputation changes</label>
   <label>Prompt depth <input class="text_pole" type="number" min="0" max="20" data-g="depth" style="width:5em"></label>
   <div class="trt-row"><button class="menu_button" id="trt-open">Open the tracker</button><button class="menu_button" id="trt-rescan-btn">↻ Rescan story</button><button class="menu_button" id="trt-undo">Undo last rescan</button></div>
   <p class="trt-muted" id="trt-status"></p>
  </div>
 </div>
</div>`;

function bindPanel() {
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host || document.getElementById('trt-settings')) return;
    host.insertAdjacentHTML('beforeend', PANEL);
    const s = settings();
    document.querySelectorAll('#trt-settings [data-g]').forEach(inp => {
        const k = inp.dataset.g;
        if (inp.type === 'checkbox') inp.checked = !!s[k]; else inp.value = s[k];
        inp.onchange = () => { s[k] = inp.type === 'checkbox' ? inp.checked : Number(inp.value); saveSettings(); if (!s.enabled) clearPrompt(); refreshAll(); };
    });
    document.getElementById('trt-open').onclick = () => toggleDrawer(true);
    document.getElementById('trt-rescan-btn').onclick = () => rescan();
    document.getElementById('trt-undo').onclick = () => toast(undoRescan());
}

function renderStatus() {
    const el = document.getElementById('trt-status');
    if (!el) return;
    if (!settings().enabled) { el.textContent = 'Switched off.'; return; }
    if (!hasChat()) { el.textContent = 'Open a chat.'; return; }
    if (!looksLikeOurCard()) { el.textContent = 'Waiting for a Living World panel in this chat.'; return; }
    el.textContent = summaryLine(state());
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Slash commands
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

function registerCommands() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = ctx();
    if (!SlashCommandParser || !SlashCommand) return;
    const arg = d => [SlashCommandArgument.fromProps({ description: d, typeList: [ARGUMENT_TYPE.STRING], isRequired: false })];
    const cmd = (name, help, fn, a) => SlashCommandParser.addCommandObject(SlashCommand.fromProps({ name, helpString: help, returns: 'a short status', callback: async (_x, v) => fn(String(v ?? '').trim()), unnamedArgumentList: a ? arg(a) : [] }));
    cmd('trt', 'Opens the TR Tracker.', () => { toggleDrawer(true); return summaryLine(state()); });
    cmd('trt-status', 'One line: your crew, its opinion of you, police heat, trait.', () => summaryLine(state()));
    cmd('trt-rep', 'Changes a crew\'s opinion of you: /trt-rep Brahman +10 won in B1  (or =35 to set it)', v => {
        const m = /^(.+?)\s+([+-]\d+|=\s*-?\d+)\s*(.*)$/.exec(v);
        if (!m) return 'Use: /trt-rep Brahman +10 why';
        const amt = m[2].startsWith('=') ? { set: Number(m[2].slice(1)) } : { delta: Number(m[2]) };
        return addEdit(mk({ rep: [{ name: m[1], ...amt, why: m[3] || 'Changed by hand' }] })) || 'Done.';
    }, 'crew +N why');
    cmd('trt-gone', 'Marks a crew as gone: /trt-gone Brahman dissolved Senju knelt', v => {
        const m = /^(.+?)\s+(disbanded|dissolved|absorbed|finished|broken|gone)\b\s*(.*)$/i.exec(v);
        return m ? (addEdit(mk({ status: [{ name: m[1], status: m[2], how: m[3] }] })) || 'Done.') : 'Use: /trt-gone Crew disbanded how';
    }, 'crew disbanded|absorbed how');
    cmd('trt-back', 'Brings a crew back onto the board: /trt-back Toman', v => v ? (addEdit(mk({ status: [{ name: v, status: 'active', how: '' }] })) || 'Done.') : 'Name the crew.', 'crew');
    cmd('trt-trait', 'Tracks a named trait on the Impulse tab: /trt-trait Dark Impulse  (or "off")', v => { if (!v) return 'Name the trait.'; addRaw(/^off$/i.test(v) ? { kind: 'trait', off: true } : { kind: 'trait', name: v }); return 'Done.'; }, 'trait name');
    cmd('trt-rumour', 'Adds a street rumour: /trt-rumour they say you beat ten men', v => v ? (addEdit(mk({ rumour: [v] })) || 'Done.') : 'Write the rumour.', 'text');
    cmd('trt-rescan', 'Asks the AI to re-read the story and correct the board.', () => rescan());
    cmd('trt-undo-rescan', 'Undoes the last rescan.', () => undoRescan());
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Start-up
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

let refreshTimer = null;
function refreshAll() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
        try { renderBadge(); renderStatus(); if (document.getElementById('trt-drawer')) renderDrawer(); } catch (e) { console.error(LOG, 'refresh failed', e); }
    }, 60);
}

jQuery(() => {
    try {
        const { eventSource, eventTypes } = ctx();
        const T = eventTypes || ctx().event_types || {};
        settings();
        bindPanel();
        registerCommands();
        const on = (name, fn) => { if (T[name]) eventSource.on(T[name], fn); };
        on('MESSAGE_RECEIVED', id => { announce(id); refreshAll(); });
        on('CHAT_CHANGED', () => { clearPrompt(); toggleDrawer(false); refreshAll(); });
        for (const name of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MORE_MESSAGES_LOADED', 'GENERATION_ENDED']) on(name, refreshAll);
        on('MESSAGE_DELETED', () => {
            const meta = chatMeta();
            const len = (ctx().chat || []).length;
            // Your edits and rescans are kept; they move to the new last message.
            if (meta) { for (const e of meta.events) if (e.at >= len) e.at = Math.max(0, len - 1); saveMeta(); }
            refreshAll();
        });
        refreshAll();
        console.log(LOG, `ready, version ${VERSION}`);
    } catch (e) {
        console.error(LOG, 'failed to start', e);
    }
});
