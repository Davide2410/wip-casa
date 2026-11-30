import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, doc, onSnapshot, setDoc, runTransaction } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

/* ---------- costanti e utilità ---------- */
const COLORS = ['#ff6b6b', '#ffb020', '#2ec4b6', '#b48cff', '#ff7ab8', '#5aa0ff', '#ff9f68', '#7bd3f7'];
const DEFAULT_ROOMS = [{ name: 'Bagno', pts: 3 }, { name: 'Cucina', pts: 3 }, { name: 'Salone', pts: 2 }, { name: 'Corridoi e ingresso', pts: 2 }, { name: 'Balcone', pts: 1 }];
const ICONS = {
  tub: 'M3 12h18v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z M6 12V6a2 2 0 0 1 4 0 M7 19l-1 2 M17 19l1 2',
  pot: 'M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z M2 10h2 M20 10h2 M9 7c0-1 1-1 1-2 M14 7c0-1 1-1 1-2',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3 M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z M5 18v2 M19 18v2',
  plant: 'M12 20v-8 M12 12c0-4 3-6 7-6 0 4-3 6-7 6z M12 14c0-3-2-5-6-5 0 3 2 5 6 5z M3 20h18 M5 20v-3 M19 20v-3',
  door: 'M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17 M3 21h18 M14 12h.01',
  spark: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5L18 18 M6 18l2.5-2.5 M15.5 8.5L18 6'
};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (n = 8) => { const a = crypto.getRandomValues(new Uint8Array(n)); return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); };
const col = m => m && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#9aa3c7';
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
function iconType(n) { n = String(n).toLowerCase(); if (/bagn|doccia|wc/.test(n)) return 'tub'; if (/cucin/.test(n)) return 'pot'; if (/salon|soggiorn|sala|living/.test(n)) return 'sofa'; if (/balcon|terrazz|giardin/.test(n)) return 'plant'; if (/corrid|ingress|scal|entrat/.test(n)) return 'door'; return 'spark'; }
const ico = (n, s = 28) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="${ICONS[iconType(n)]}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const initial = s => esc(String(s || '?').charAt(0).toUpperCase());

/* ---------- date e settimane (chiave = lunedì AAAA-MM-GG) ---------- */
function monday(d) { d = new Date(d); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; }
function key(d) { const m = monday(d); return m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-' + String(m.getDate()).padStart(2, '0'); }
function fromKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); }
function addW(k, n) { const d = fromKey(k); d.setDate(d.getDate() + 7 * n); return key(d); }
const fmt = d => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
function wLabel(k) { const b = fromKey(k); b.setDate(b.getDate() + 6); return fmt(fromKey(k)) + ' – ' + fmt(b); }

/* ---------- stato ---------- */
let S = null;               // la casa, come sta su Firestore
let CASA = null;            // ID del documento della casa
let db = null, unsub = null;
let sync = 'conn';          // conn | ok | salva | err | offline
let pendingRender = false;
const V = { week: key(new Date()), pick: null, confirm: null, msg: '', flash: '', screen: 'loading', justCreated: false };
const W = { name: '', members: ['', '', '', ''], rooms: DEFAULT_ROOMS.map(r => ({ ...r })) };
const meKey = () => 'turni-casa:me:' + CASA;
const ME = () => S && S.members.find(m => m.id === ls.get(meKey())) || null;
const mem = (id, s = S) => s.members.find(m => m.id === id);
const idx = (k, s = S) => Math.round((fromKey(k) - fromKey(s.start)) / 6048e5);
const shareLink = () => location.origin + location.pathname + '?casa=' + CASA;

/* Rotazione: le stanze, dalla più pesante, vanno una a testa a rotazione;
   quelle in più vanno a chi quella settimana ha meno punti. Gli scambi sovrascrivono. */
function plan(k, raw, s = S) {
  const M = s.members, R = s.rooms, out = {};
  if (!M.length) return out;
  const n = M.length, w = ((idx(k, s) % n) + n) % n, load = M.map(() => 0);
  R.map((r, i) => ({ r, i })).sort((a, b) => b.r.pts - a.r.pts || a.i - b.i).forEach((o, j) => {
    let m;
    if (j < n) m = (j + w) % n;
    else { m = -1; for (let t = 0; t < n; t++) { const c = (t + w) % n; if (m < 0 || load[c] < load[m]) m = c; } }
    load[m] += o.r.pts; out[o.r.id] = M[m].id;
  });
  const wk = s.weeks && s.weeks[k];
  if (!raw && wk && wk.swap) for (const r in wk.swap) if (mem(wk.swap[r], s) && out[r]) out[r] = wk.swap[r];
  return out;
}
function wk(s, k) { s.weeks = s.weeks || {}; const w = s.weeks[k] || (s.weeks[k] = {}); w.done = w.done || {}; w.swap = w.swap || {}; return w; }

function stats() {
  const cur = key(new Date()), st = {}; let full = 0;
  S.members.forEach(m => st[m.id] = { m, pts: 0, done: 0, help: 0, miss: 0 });
  for (const k in S.weeks) {
    const p = plan(k), d = S.weeks[k].done || {};
    for (const rid in d) { const r = S.rooms.find(x => x.id === rid), s = st[d[rid].by]; if (!r || !s) continue; s.pts += r.pts; s.done++; if (p[rid] && p[rid] !== d[rid].by) s.help++; }
  }
  for (let k = S.start, g = 0; k <= cur && g < 520; k = addW(k, 1), g++) {
    const p = plan(k), d = (S.weeks[k] || {}).done || {}; let all = S.rooms.length > 0;
    for (const r of S.rooms) if (!d[r.id]) { all = false; if (k < cur && st[p[r.id]]) st[p[r.id]].miss++; }
    if (all) full++;
  }
  return { list: Object.values(st).sort((a, b) => b.pts - a.pts || a.miss - b.miss || b.done - a.done), full };
}

/* ---------- Firestore ---------- */
const ref = () => doc(db, 'case', CASA);
const STATUS = { conn: 'Connessione…', ok: 'Sincronizzato', salva: 'Salvataggio…', err: 'Non salvato: controlla la connessione', offline: 'Offline' };
function setStatus(t) { sync = t; const e = $('status'); if (e) { e.textContent = STATUS[t]; e.classList.toggle('off', t === 'err' || t === 'offline'); } }

/* Ogni modifica è una funzione applicata subito in locale e poi, in una transazione,
   all'ultima versione sul server: così due persone che segnano stanze insieme non si sovrascrivono. */
async function mutate(fn) {
  if (!S) return;
  const local = structuredClone(S); fn(local); S = local; render(); setStatus('salva');
  try {
    await runTransaction(db, async t => {
      const snap = await t.get(ref());
      if (!snap.exists()) throw new Error('missing');
      const s = snap.data(); fn(s); t.set(ref(), s);
    });
    setStatus(navigator.onLine === false ? 'offline' : 'ok');
  } catch (e) { console.error(e); setStatus('err'); }
}

function openCasa(id) {
  CASA = id; ls.set('turni-casa:last', id);
  const u = new URL(location.href); u.searchParams.set('casa', id); history.replaceState(null, '', u);
  if (unsub) unsub();
  V.screen = 'loading'; render();
  unsub = onSnapshot(ref(), snap => {
    if (!snap.exists()) { S = null; V.screen = 'missing'; render(); return; }
    S = snap.data(); S.weeks = S.weeks || {}; V.screen = 'casa';
    if (sync === 'conn' || sync === 'offline') sync = 'ok';
    safeRender();
  }, err => { console.error(err); V.screen = 'error'; V.msg = err.code || String(err); render(); });
}
function leaveCasa() { if (unsub) unsub(); unsub = null; ls.del('turni-casa:last'); CASA = null; S = null; const u = new URL(location.href); u.searchParams.delete('casa'); history.replaceState(null, '', u); V.screen = 'wizard'; render(); }

/* Non ridisegnare mentre qualcuno sta scrivendo in un campo: si farà quando esce dal campo. */
function safeRender() { const a = document.activeElement; if (a && a.closest && a.closest('#app') && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { pendingRender = true; return; } render(); }
document.addEventListener('focusout', () => { if (pendingRender) { pendingRender = false; setTimeout(safeRender, 0); } });

/* ---------- schermate ---------- */
function ptsSel(v, a) { return `<select ${a} aria-label="Punti">${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n == v ? ' selected' : ''}>${n} pt</option>`).join('')}</select>`; }
function houseMini() { return `<svg viewBox="0 0 220 170" width="100%" style="max-width:300px;display:block" aria-hidden="true"><polygon points="20,74 110,12 200,74" fill="#ffd84d"/><rect x="34" y="72" width="152" height="90" rx="6" fill="#fff"/><rect x="44" y="82" width="62" height="34" rx="6" fill="#ff6b6b"/><rect x="114" y="82" width="62" height="34" rx="6" fill="#2ec4b6"/><rect x="44" y="122" width="62" height="32" rx="6" fill="#b48cff"/><rect x="114" y="122" width="62" height="32" rx="6" fill="#ffb020"/><circle cx="110" cy="50" r="11" fill="#1d3fd6" stroke="#fff" stroke-width="3"/></svg>`; }
const shell = (title, body) => `<header class="top band"><div class="in wiz"><div class="wizpic">${houseMini()}</div><div><p class="kicker">Turni di casa</p><h1>${title}</h1></div></div></header><main class="band"><div class="in center">${body}</div></main>`;

function screenConfig() { return shell('Manca la configurazione', `<p>Apri <b>firebase-config.js</b> e incolla la configurazione della tua app web Firebase, poi ricarica la pagina. I passaggi sono nel file LEGGIMI.</p>`); }
function screenLoading() { return shell('Apro la casa…', `<p class="empty">Connessione al database.</p>`); }
function screenMissing() { return shell('Casa non trovata', `<p>Il link non corrisponde a nessuna casa. Controlla di averlo copiato intero.</p><p style="margin-top:16px"><button class="ghost" data-act="leave">Crea o apri un'altra casa</button></p>`); }
function screenError() { return shell('Non riesco a leggere i dati', `<p>Errore: <code>${esc(V.msg)}</code></p><p class="hint" style="margin-top:10px">Se dice <i>permission-denied</i>, controlla di aver pubblicato le regole di Firestore (file firestore.rules).</p><p style="margin-top:16px"><button class="ghost" data-act="leave">Torna all'inizio</button></p>`); }

function screenWizard() {
  return `<header class="top band"><div class="in wiz"><div class="wizpic">${houseMini()}</div><div><p class="kicker">Turni di casa</p><h1>Create la vostra casa</h1><p class="lead">Lo fa uno solo: poi mandate il link agli altri e ognuno lo apre dal suo telefono. I turni ruotano da soli ogni settimana.</p></div></div></header>
<main class="band"><form class="in wform" id="wform">
<label class="fld"><span>Nome della casa</span><input id="w-name" value="${esc(W.name)}" placeholder="Es. Casa di via Roma" maxlength="40"></label>
<fieldset><legend>Coinquilini</legend>${W.members.map((m, i) => `<div class="row"><span class="dot" style="--c:${COLORS[i % 8]}"></span><input data-w="m" data-i="${i}" value="${esc(m)}" placeholder="Nome ${i + 1}" maxlength="20" aria-label="Coinquilino ${i + 1}"><button type="button" class="x" data-act="w-rm-m" data-i="${i}" aria-label="Rimuovi">×</button></div>`).join('')}
<div><button type="button" class="ghost" data-act="w-add-m">+ Aggiungi coinquilino</button></div></fieldset>
<fieldset><legend>Stanze comuni</legend><p class="hint">Le camere le pulisce ognuno per sé. I punti pesano la fatica: chi pulisce una stanza ne guadagna i punti.</p>${W.rooms.map((r, i) => `<div class="row"><span class="ri">${ico(r.name, 22)}</span><input data-w="r" data-i="${i}" value="${esc(r.name)}" maxlength="28" aria-label="Stanza ${i + 1}">${ptsSel(r.pts, `data-w="p" data-i="${i}"`)}<button type="button" class="x" data-act="w-rm-r" data-i="${i}" aria-label="Rimuovi">×</button></div>`).join('')}
<div><button type="button" class="ghost" data-act="w-add-r">+ Aggiungi stanza</button></div></fieldset>
${V.msg ? `<p class="err">${esc(V.msg)}</p>` : ''}<div><button class="btn big" type="submit">Crea la casa</button></div>
<div class="join"><b>La casa esiste già?</b><p class="hint">Incolla il link che ti hanno mandato.</p><div class="linkbox"><input id="join-in" placeholder="https://…?casa=…" aria-label="Link della casa"><button type="button" class="ghost" data-act="join">Entra</button></div></div>
</form></main>`;
}

function inviteBox() {
  return `<div class="linkbox"><input id="link-out" readonly value="${esc(shareLink())}" aria-label="Link di invito"><button class="ghost" data-act="copy-link">Copia</button>${navigator.share ? '<button class="ghost" data-act="share">Condividi</button>' : ''}</div>`;
}

function screenCasa() {
  const k = V.week, cur = key(new Date()), p = plan(k), pr = plan(k, true), w = S.weeks[k] || {}, done = w.done || {}, R = S.rooms, future = k > cur;
  const nd = R.filter(r => done[r.id]).length, pct = R.length ? Math.round(nd / R.length * 100) : 0, i = idx(k), { list, full } = stats(), max = Math.max(1, ...list.map(s => s.pts));
  const me = ME(), pc = plan(cur), myRooms = me ? R.filter(r => pc[r.id] === me.id) : [], myLeft = myRooms.filter(r => !((S.weeks[cur] || {}).done || {})[r.id]);
  const banner = !me ? `<div class="banner"><p>Chi sei? Lo ricordo su questo telefono.</p>${S.members.map(m => `<button class="chip" style="--c:${col(m)}" data-act="me" data-m="${esc(m.id)}"><span class="av">${initial(m.name)}</span>${esc(m.name)}</button>`).join('')}</div>` : '';
  const invite = V.justCreated ? `<div class="banner"><p>Casa creata. Manda questo link ai coinquilini:</p>${inviteBox()}</div>` : '';
  const mine = me ? `<p class="mine">Ciao ${esc(me.name)}: ${myRooms.length ? (myLeft.length ? `questa settimana ti tocca <b>${esc(myLeft.map(r => r.name).join(', '))}</b>` : 'hai finito le tue stanze, grazie') : 'questa settimana sei libero'}.</p>` : '';
  const cards = R.map(r => {
    const d = done[r.id], a = mem(p[r.id]), by = d && mem(d.by), c = col(by || a);
    return `<article class="room${d ? ' is-done' : ''}" id="card-${esc(r.id)}" style="--c:${c}"><div class="ic">${ico(r.name)}</div><div><h3>${esc(r.name)}<span class="pts">${r.pts} pt</span></h3>
    <label class="who">Turno di <select data-ch="swap" data-r="${esc(r.id)}">${S.members.map(m => `<option value="${esc(m.id)}"${m.id === p[r.id] ? ' selected' : ''}>${esc(m.name)}${m.id === pr[r.id] ? '' : ' (scambio)'}</option>`).join('')}</select></label>
    ${d ? `<p class="ok">Pulito da <b>${esc(by ? by.name : 'ex coinquilino')}</b> · ${esc(new Date(d.at).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' }))}</p>` : ''}</div>
    ${d ? `<button class="chk" data-act="undo" data-r="${esc(r.id)}">Annulla</button>` : `<button class="chk" data-act="pick" data-r="${esc(r.id)}"${future ? ' disabled title="Settimana futura"' : ''}>Fatto</button>`}
    ${V.pick === r.id && !d ? `<div class="chips"><p>Chi l'ha pulito?</p>${S.members.map(m => `<button class="chip${m.id === p[r.id] ? ' me' : ''}" style="--c:${col(m)}" data-act="by" data-r="${esc(r.id)}" data-m="${esc(m.id)}"><span class="av">${initial(m.name)}</span>${esc(m.name)}</button>`).join('')}</div>` : ''}</article>`;
  }).join('');
  const board = list.map((s, n) => `<li style="--c:${col(s.m)}"><span class="pos">${n + 1}</span><span class="av">${initial(s.m.name)}</span><div><b>${esc(s.m.name)}</b><small>${s.done} ${s.done === 1 ? 'stanza' : 'stanze'} · ${s.help} ${s.help === 1 ? 'aiuto' : 'aiuti'} · ${s.miss} ${s.miss === 1 ? 'saltata' : 'saltate'}</small><div class="bar"><i style="width:${Math.round(s.pts / max * 100)}%"></i></div></div><span class="score">${s.pts}<small>pt</small></span></li>`).join('');
  const rows = [0, 1, 2, 3, 4, 5].map(n => { const kk = addW(cur, n), pp = plan(kk); return `<tr class="${n === 0 ? 'now' : ''}"><td class="wk" data-l="Settimana">${n === 0 ? 'Questa' : esc(wLabel(kk))}</td>${S.members.map(m => `<td data-l="${esc(m.name)}">${R.filter(r => pp[r.id] === m.id).map(r => `<span class="tag">${esc(r.name)}</span>`).join('') || '<span class="empty">riposo</span>'}</td>`).join('')}</tr>`; }).join('');
  const hist = []; for (const kk in S.weeks) { const d = S.weeks[kk].done || {}; for (const rid in d) hist.push({ rid, ...d[rid] }); }
  hist.sort((a, b) => b.at - a.at);
  const hl = hist.slice(0, 8).map(h => { const r = S.rooms.find(x => x.id === h.rid), m = mem(h.by); if (!r) return ''; return `<li style="--c:${col(m)}"><span class="av">${initial(m ? m.name : '?')}</span><div>${esc(r.name)} · <b>${esc(m ? m.name : 'ex coinquilino')}</b><small>${esc(new Date(h.at).toLocaleString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</small></div></li>`; }).join('');
  const cf = t => V.confirm === t;
  return `<header class="top band"><div class="in"><div class="hd"><div><p class="kicker">Turni di casa</p><h1>${esc(S.name)}</h1>${mine}</div><span class="pill" id="status">${STATUS[sync]}</span></div>
  ${invite}${banner}
  <div class="hero"><div><div class="wnav"><button class="round" data-act="prev" aria-label="Settimana precedente">‹</button><div><b>${i >= 0 ? 'Settimana ' + (i + 1) : 'Prima dell’inizio'}</b><span>${esc(wLabel(k))}</span></div><button class="round" data-act="next" aria-label="Settimana successiva">›</button></div>
  <div class="big">${pct}<small>%</small></div><p>${nd} di ${R.length} stanze pulite ${k === cur ? 'questa settimana' : k < cur ? 'in quella settimana' : '(settimana futura)'}</p><div class="meter"><i style="width:${pct}%"></i></div>
  ${k !== cur ? `<button class="ghost" data-act="today">Torna a questa settimana</button>` : `<p class="kicker">${pct === 100 ? 'Casa pulita. Bravi tutti.' : 'Toccate una stanza per segnarla come pulita.'}</p>`}</div>
  <div class="house"><svg id="house" role="img" aria-label="Pianta della casa con le stanze pulite colorate"></svg></div></div></div></header>
  <main><section class="band"><div class="in grid2"><div><h2>Stanze della settimana</h2><div class="cards">${cards || '<p class="empty">Nessuna stanza: aggiungetene una dalle impostazioni.</p>'}</div></div>
  <aside><h2>Classifica</h2><ol class="board">${board}</ol><p class="note">Settimane con la casa pulita al 100%: <b>${full}</b>. Chi pulisce una stanza non sua conta un aiuto; una stanza non pulita entro domenica conta come saltata per chi aveva il turno.</p></aside></div></section>
  <section class="band alt"><div class="in"><h2>Prossimi turni</h2><div class="scroll"><table class="stack"><thead><tr><th>Settimana</th>${S.members.map(m => `<th>${esc(m.name)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></div></section>
  <section class="band"><div class="in grid2"><div><h2>Ultime pulizie</h2>${hl ? `<ul class="hist">${hl}</ul>` : '<p class="empty">Ancora niente: la prima stanza pulita comparirà qui.</p>'}</div>
  <div><h2>Impostazioni</h2>
  <details${V.justCreated ? ' open' : ''}><summary>Invita i coinquilini</summary><div class="dbody"><p class="hint">Chi ha questo link può vedere e modificare la casa: mandatelo solo nel vostro gruppo.</p>${inviteBox()}${V.flash ? `<p class="flash">${esc(V.flash)}</p>` : ''}</div></details>
  <details><summary>Questo telefono</summary><div class="dbody"><p class="hint">Chi usa questo telefono:</p><div class="linkbox">${S.members.map(m => `<button class="ghost${me && me.id === m.id ? ' on' : ''}" data-act="me" data-m="${esc(m.id)}">${esc(m.name)}</button>`).join('')}</div><div><button class="ghost${cf('leave') ? ' warn' : ''}" data-act="leave">${cf('leave') ? 'Conferma: esci da questa casa' : 'Esci da questa casa su questo telefono'}</button></div></div></details>
  <details><summary>Coinquilini</summary><div class="dbody">${S.members.map(m => `<div class="row"><span class="dot" style="--c:${col(m)}"></span><input data-ch="m-name" data-m="${esc(m.id)}" value="${esc(m.name)}" maxlength="20" aria-label="Nome"><button class="x${cf('m' + m.id) ? ' warn' : ''}" data-act="m-rm" data-m="${esc(m.id)}" aria-label="Rimuovi ${esc(m.name)}">${cf('m' + m.id) ? 'Rimuovi' : '×'}</button></div>`).join('')}<div><button class="ghost" data-act="m-add">+ Aggiungi coinquilino</button></div>${V.msg ? `<p class="err">${esc(V.msg)}</p>` : ''}</div></details>
  <details><summary>Stanze e punti</summary><div class="dbody">${R.map(r => `<div class="row"><span class="ri">${ico(r.name, 22)}</span><input data-ch="r-name" data-r="${esc(r.id)}" value="${esc(r.name)}" maxlength="28" aria-label="Nome stanza">${ptsSel(r.pts, `data-ch="r-pts" data-r="${esc(r.id)}"`)}<button class="x${cf('r' + r.id) ? ' warn' : ''}" data-act="r-rm" data-r="${esc(r.id)}" aria-label="Rimuovi ${esc(r.name)}">${cf('r' + r.id) ? 'Rimuovi' : '×'}</button></div>`).join('')}<div><button class="ghost" data-act="r-add">+ Aggiungi stanza</button></div></div></details>
  <details><summary>Casa e dati</summary><div class="dbody"><label class="fld"><span>Nome della casa</span><input data-ch="h-name" value="${esc(S.name)}" maxlength="40"></label>
  <p class="hint">Backup in JSON di tutta la casa:</p><textarea id="json-out" readonly>${esc(JSON.stringify(S, null, 1))}</textarea><div><button class="ghost" data-act="copy-json">Copia JSON</button></div>
  <textarea id="json-in" placeholder="Incolla qui un backup per ripristinarlo"></textarea><div><button class="ghost${cf('import') ? ' warn' : ''}" data-act="import">${cf('import') ? 'Conferma: sostituisci tutti i dati' : 'Ripristina backup'}</button></div>
  <div><button class="ghost${cf('reset') ? ' warn' : ''}" data-act="reset">${cf('reset') ? 'Conferma: azzera classifica e storico' : 'Azzera classifica e storico'}</button></div></div></details>
  </div></div></section></main>`;
}

/* ---------- disegno della casa ---------- */
const houseRO = new ResizeObserver(() => drawHouse());
function drawHouse() {
  const s = $('house'); if (!s || !S) return; const W0 = s.parentNode.clientWidth; if (!W0) return;
  const k = V.week, p = plan(k), done = (S.weeks[k] || {}).done || {}, R = S.rooms, narrow = W0 < 460, cols = narrow ? 2 : (R.length <= 4 ? 2 : 3), rows = Math.max(1, Math.ceil(R.length / cols));
  const gap = 10, pad = Math.max(14, W0 * .05), bx = pad, bw = W0 - 2 * pad, roofH = Math.round(Math.min(110, Math.max(64, W0 * .18))), ch = narrow ? 100 : 116, bodyH = rows * ch + (rows + 1) * gap, H = roofH + bodyH + 16;
  let g = `<rect class="chim" x="${bx + bw * .7}" y="${roofH * .25}" width="26" height="${roofH * .6}" rx="3"/><polygon class="roof" points="${bx - 12},${roofH + 4} ${W0 / 2},8 ${bx + bw + 12},${roofH + 4}"/><circle class="win" cx="${W0 / 2}" cy="${roofH * .62}" r="${roofH * .15}"/><rect class="body" x="${bx}" y="${roofH}" width="${bw}" height="${bodyH}" rx="6"/><rect class="ground" x="0" y="${roofH + bodyH}" width="${W0}" height="10" rx="5"/>`;
  R.forEach((r, i) => {
    const row = Math.floor(i / cols), c = Math.min(cols, R.length - row * cols), cw = (bw - (c + 1) * gap) / c, x = bx + gap + (i % cols) * (cw + gap), y = roofH + gap + row * (ch + gap);
    const d = done[r.id], m = mem(d ? d.by : p[r.id]), mc = Math.max(4, Math.floor((cw - 24) / 9)), mw = Math.max(4, Math.floor((cw - 24) / 7.4));
    const nm = r.name.length > mc ? r.name.slice(0, mc - 1) + '…' : r.name;
    let who = d ? 'Pulito da ' + (m ? m.name : '?') : (m ? 'Tocca a ' + m.name : ''); who = who.length > mw ? who.slice(0, mw - 1) + '…' : who;
    g += `<g class="cell${d ? ' on' : ''}" data-act="cell" data-r="${esc(r.id)}" tabindex="0" role="button" aria-label="${esc(r.name)}: ${esc(who)}"><rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="12"${d ? ` style="fill:${col(m)}"` : ''}/><g transform="translate(${x + 12},${y + 12})"><path class="ip" d="${ICONS[iconType(r.name)]}"/></g><text class="t1" x="${x + 12}" y="${y + ch - 34}">${esc(nm)}</text><text class="t2" x="${x + 12}" y="${y + ch - 14}">${esc(who)}</text>${d ? `<g class="badge"><circle cx="${x + cw - 22}" cy="${y + 22}" r="14"/><path d="M${x + cw - 29} ${y + 22}l5 5 9-10"/></g>` : ''}</g>`;
  });
  s.setAttribute('viewBox', `0 0 ${W0} ${H}`); s.style.height = H + 'px'; s.innerHTML = g;
}

function render() {
  const app = $('app'), sc = V.screen;
  app.innerHTML = sc === 'config' ? screenConfig() : sc === 'loading' ? screenLoading() : sc === 'missing' ? screenMissing() : sc === 'error' ? screenError() : sc === 'casa' && S ? screenCasa() : screenWizard();
  houseRO.disconnect(); const h = document.querySelector('.house'); if (h) { houseRO.observe(h); drawHouse(); }
}
function confirmIt(t) { if (V.confirm !== t) { V.confirm = t; render(); return false; } V.confirm = null; return true; }
function parseCasa(v) { v = String(v || '').trim(); try { const u = new URL(v); v = u.searchParams.get('casa') || ''; } catch (e) {} return /^[a-z0-9]{16,40}$/i.test(v) ? v : null; }
async function copy(text, okMsg, inputId) {
  try { await navigator.clipboard.writeText(text); V.flash = okMsg; } catch (e) { const t = $(inputId); if (t) t.select(); V.flash = 'Selezionato: tieni premuto e copia.'; }
  render();
}

/* ---------- eventi ---------- */
document.addEventListener('input', e => { const t = e.target; if (t.id === 'w-name') W.name = t.value; else if (t.dataset.w === 'm') W.members[+t.dataset.i] = t.value; else if (t.dataset.w === 'r') W.rooms[+t.dataset.i].name = t.value; });

document.addEventListener('change', e => {
  const t = e.target, c = t.dataset.ch;
  if (t.dataset.w === 'p') { W.rooms[+t.dataset.i].pts = +t.value; return; }
  if (!c || !S) return;
  const v = t.value.trim(), r = t.dataset.r, m = t.dataset.m, k = V.week;
  V.msg = '';
  if (c === 'swap') mutate(s => { const w = wk(s, k), base = plan(k, true, s); if (base[r] === v) delete w.swap[r]; else w.swap[r] = v; });
  else if (c === 'm-name' && v) mutate(s => { const x = mem(m, s); if (x) x.name = v; });
  else if (c === 'r-name' && v) mutate(s => { const x = s.rooms.find(q => q.id === r); if (x) x.name = v; });
  else if (c === 'r-pts') mutate(s => { const x = s.rooms.find(q => q.id === r); if (x) x.pts = +v; });
  else if (c === 'h-name' && v) mutate(s => { s.name = v; });
});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'wform') return; e.preventDefault();
  const ms = W.members.map(s => s.trim()).filter(Boolean), rs = W.rooms.filter(r => r.name.trim());
  if (ms.length < 2) { V.msg = 'Servono almeno due coinquilini.'; render(); return; }
  if (!rs.length) { V.msg = 'Serve almeno una stanza.'; render(); return; }
  const id = uid(20), casa = { v: 1, name: W.name.trim() || 'Casa nostra', start: key(new Date()), created: Date.now(), members: ms.map((n, i) => ({ id: uid(), name: n, color: COLORS[i % 8] })), rooms: rs.map(r => ({ id: uid(), name: r.name.trim(), pts: r.pts })), weeks: {} };
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Creo la casa…';
  try { CASA = id; await setDoc(ref(), casa); V.msg = ''; V.justCreated = true; openCasa(id); scrollTo(0, 0); }
  catch (err) { console.error(err); CASA = null; V.msg = 'Non riesco a salvare su Firebase (' + (err.code || err.message) + '). Controlla configurazione e regole.'; render(); }
});

document.addEventListener('keydown', e => { const c = e.target.closest && e.target.closest('.cell'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); c.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, r = b.dataset.r, m = b.dataset.m, k = V.week;
  if (!a.startsWith('copy')) V.flash = '';
  if (a.startsWith('w-')) {
    if (a === 'w-add-m' && W.members.length < 8) W.members.push('');
    if (a === 'w-rm-m' && W.members.length > 2) W.members.splice(+b.dataset.i, 1);
    if (a === 'w-add-r' && W.rooms.length < 12) W.rooms.push({ name: 'Nuova stanza', pts: 2 });
    if (a === 'w-rm-r' && W.rooms.length > 1) W.rooms.splice(+b.dataset.i, 1);
    render(); return;
  }
  if (!['m-rm', 'r-rm', 'reset', 'import', 'leave'].includes(a)) V.confirm = null;
  switch (a) {
    case 'join': { const id = parseCasa($('join-in').value); if (!id) { V.msg = 'Link non valido: deve contenere ?casa=…'; render(); return; } V.msg = ''; openCasa(id); break; }
    case 'leave': if (V.screen !== 'casa' || confirmIt('leave')) leaveCasa(); break;
    case 'me': ls.set(meKey(), m); V.justCreated = false; render(); break;
    case 'prev': V.week = addW(k, -1); V.pick = null; render(); break;
    case 'next': V.week = addW(k, 1); V.pick = null; render(); break;
    case 'today': V.week = key(new Date()); V.pick = null; render(); break;
    case 'pick': V.pick = V.pick === r ? null : r; render(); break;
    case 'cell': {
      if (k > key(new Date())) return;
      const d = ((S.weeks[k] || {}).done || {})[r]; V.pick = d ? null : r; render();
      const c = $('card-' + r); if (c) c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      break;
    }
    case 'by': { const at = Date.now(); V.pick = null; mutate(s => { wk(s, k).done[r] = { by: m, at }; }); break; }
    case 'undo': mutate(s => { delete wk(s, k).done[r]; }); break;
    case 'm-add': { if (S.members.length >= 8) return; const used = S.members.map(x => x.color), nm = { id: uid(), name: 'Nuovo coinquilino', color: COLORS.find(c => !used.includes(c)) || COLORS[0] }; mutate(s => { if (!s.members.some(x => x.id === nm.id)) s.members.push(nm); }); break; }
    case 'm-rm': if (S.members.length <= 2) { V.msg = 'Servono almeno due coinquilini.'; render(); return; } if (confirmIt('m' + m)) mutate(s => { s.members = s.members.filter(x => x.id !== m); }); break;
    case 'r-add': { const nr = { id: uid(), name: 'Nuova stanza', pts: 2 }; mutate(s => { if (!s.rooms.some(x => x.id === nr.id)) s.rooms.push(nr); }); break; }
    case 'r-rm': if (confirmIt('r' + r)) mutate(s => { s.rooms = s.rooms.filter(x => x.id !== r); }); break;
    case 'reset': if (confirmIt('reset')) { const st = key(new Date()); mutate(s => { s.weeks = {}; s.start = st; }); } break;
    case 'import': {
      let o; try { o = JSON.parse($('json-in').value); if (!o || !Array.isArray(o.members) || !Array.isArray(o.rooms) || typeof o.start !== 'string') throw 0; }
      catch (err) { V.confirm = null; V.msg = 'Questo testo non sembra un backup di Turni di casa.'; render(); return; }
      if (confirmIt('import')) { o.weeks = o.weeks && typeof o.weeks === 'object' ? o.weeks : {}; o.name = String(o.name || 'Casa nostra'); mutate(s => { for (const x in s) delete s[x]; Object.assign(s, structuredClone(o)); }); }
      break;
    }
    case 'copy-link': copy(shareLink(), 'Link copiato.', 'link-out'); break;
    case 'copy-json': copy(JSON.stringify(S, null, 1), 'JSON copiato.', 'json-out'); break;
    case 'share': navigator.share({ title: 'Turni di casa', text: 'I turni di pulizia di ' + S.name, url: shareLink() }).catch(() => {}); break;
  }
});

addEventListener('online', () => { if (sync === 'offline' || sync === 'err') setStatus('ok'); });
addEventListener('offline', () => setStatus('offline'));
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) safeRender(); });

/* ---------- avvio ---------- */
if (!firebaseConfig || !firebaseConfig.projectId || /INCOLLA/.test(firebaseConfig.projectId)) { V.screen = 'config'; render(); }
else {
  db = getFirestore(initializeApp(firebaseConfig));
  const id = parseCasa(new URL(location.href).searchParams.get('casa')) || parseCasa(ls.get('turni-casa:last'));
  if (id) openCasa(id); else { V.screen = 'wizard'; render(); }
}
