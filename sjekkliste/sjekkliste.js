// Sjekkliste for dykk. Alt lagres i nettleseren på telefonen (localStorage), ingenting sendes noe sted.
'use strict';
const KEY = 'sjekkliste_v1';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);

const START = [
  ['Bekledning', ['Tørrdrakt', 'Vams', 'Ullsokker', 'Tørrhansker', 'Innerhansker', 'Hette', 'Ullundertøy']],
  ['Utstyr', ['Flaskesett', 'Bly', 'Ventilsett', 'Finner', 'Maske', 'Kniv', 'Stageflaske', 'Klemme til cannister']],
  ['Elektronikk', ['Suunto Nautic', 'Orcatorch cannister', 'Orcatorch D710', 'Suex scooter']],
  ['Dagen før dykk', ['Flasker toppet', 'Scooter ladet', 'Lykter ladet', 'Nautic ladet', 'Alt pakket i bilen', 'Verktøykoffert']]
];
const fresh = () => ({ cats: START.map(([n, its]) => ({ id: uid(), name: n, closed: false, items: its.map(t => ({ id: uid(), t, on: false })) })) });

function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.cats)) return d; } catch {}
  return fresh();
}
let data = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} }
// Be nettleseren om å ikke rydde bort lagringen
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

let editing = false;
const findCat = id => data.cats.find(c => c.id === id);
function findItem(id) { for (const c of data.cats) { const i = c.items.findIndex(x => x.id === id); if (i >= 0) return [c, i]; } return [null, -1]; }
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

// ---------- Tegning ----------
const I = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>'
};

function render() {
  document.body.classList.toggle('editing', editing);
  $('#editBtn').textContent = editing ? 'Ferdig' : 'Rediger';
  $('#list').innerHTML = data.cats.map((c, ci) => {
    const n = c.items.filter(x => x.on).length, tot = c.items.length, done = tot > 0 && n === tot;
    return '<section class="cat' + (c.closed ? ' closed' : '') + (done ? ' done' : '') + '" data-c="' + c.id + '">' +
      '<div class="ch" data-act="fold">' +
        '<h2 data-act="renc">' + esc(c.name) + '</h2>' +
        (n > 0 ? '<button class="creset" data-act="resetc">Nullstill</button>' : '') +
        '<span class="cnt">' + (done ? I.check : '') + n + '/' + tot + '</span>' +
        '<span class="chev">' + I.chev + '</span>' +
        '<span class="ed"><button data-act="cup" aria-label="Flytt opp"' + (ci === 0 ? ' disabled' : '') + '>' + I.up + '</button>' +
        '<button data-act="cdown" aria-label="Flytt ned"' + (ci === data.cats.length - 1 ? ' disabled' : '') + '>' + I.down + '</button>' +
        '<button class="rm" data-act="delc" aria-label="Slett kategori">' + I.trash + '</button></span>' +
      '</div>' +
      '<div class="items">' + (tot ? c.items.map((it, ii) => rowHtml(it, ii, tot)).join('') : '<div class="empty">Ingen punkter ennå. Trykk + for å legge til.</div>') + '</div>' +
    '</section>';
  }).join('') || '<div class="empty" style="text-align:center;padding:40px 0">Listen er tom. Trykk + for å lage en kategori.</div>';
  updateTop();
}
function rowHtml(it, ii, tot) {
  return '<div class="row' + (it.on ? ' on' : '') + '" data-i="' + it.id + '">' +
    '<button class="trash" data-act="deli" aria-label="Slett" tabindex="-1">' + I.trash + '</button>' +
    '<div class="ri" data-act="tog" role="checkbox" aria-checked="' + it.on + '">' +
      '<span class="box">' + I.check + '</span>' +
      '<span class="t"><span data-act="reni">' + esc(it.t) + '</span></span>' +
      '<span class="ed"><button data-act="iup" aria-label="Flytt opp"' + (ii === 0 ? ' disabled' : '') + '>' + I.up + '</button>' +
      '<button data-act="idown" aria-label="Flytt ned"' + (ii === tot - 1 ? ' disabled' : '') + '>' + I.down + '</button>' +
      '<button class="rm" data-act="deli" aria-label="Slett">' + I.trash + '</button></span>' +
    '</div></div>';
}
let wasComplete = null;
function updateTop() {
  const all = data.cats.flatMap(c => c.items), n = all.filter(x => x.on).length, tot = all.length;
  const complete = tot > 0 && n === tot;
  $('#barFill').style.width = (tot ? n / tot * 100 : 0) + '%';
  $('#sum').textContent = complete ? '✓ Klar til dykk' : tot ? n + ' av ' + tot + ' sjekket' : 'Ingen punkter';
  document.body.classList.toggle('complete', complete);
  if (complete && wasComplete === false) bubbles();
  wasComplete = complete;
}
// Oppdater bare én kategori når noe hukes av, så ingenting hopper
function refreshCat(c) {
  const el = document.querySelector('.cat[data-c="' + c.id + '"]');
  const n = c.items.filter(x => x.on).length, tot = c.items.length, done = tot > 0 && n === tot;
  el.classList.toggle('done', done);
  el.querySelector('.cnt').innerHTML = (done ? I.check : '') + n + '/' + tot;
  const r = el.querySelector('.creset');
  if (n > 0 && !r) el.querySelector('.cnt').insertAdjacentHTML('beforebegin', '<button class="creset" data-act="resetc">Nullstill</button>');
  if (n === 0 && r) r.remove();
  updateTop();
}

// ---------- Trykk ----------
$('#list').addEventListener('click', e => {
  if (swipe.justSwiped) { swipe.justSwiped = false; return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  let act = a.dataset.act;
  if (!editing && (act === 'reni')) act = 'tog';
  if (!editing && (act === 'renc')) act = 'fold';
  if (editing && (act === 'tog' || act === 'fold')) return;
  const catEl = a.closest('.cat'), c = catEl && findCat(catEl.dataset.c);
  const rowEl = a.closest('.row'), [ic, ii] = rowEl ? findItem(rowEl.dataset.i) : [null, -1];
  if (openRow && act !== 'deli') { closeOpen(); return; }
  e.stopPropagation();
  switch (act) {
    case 'tog': {
      const it = ic.items[ii]; it.on = !it.on; save();
      rowEl.classList.toggle('on', it.on); rowEl.querySelector('.ri').setAttribute('aria-checked', it.on);
      rowEl.classList.remove('pop'); if (it.on) { void rowEl.offsetWidth; rowEl.classList.add('pop'); }
      buzz(it.on ? 12 : 6); refreshCat(ic); break;
    }
    case 'fold': c.closed = !c.closed; save(); catEl.classList.toggle('closed', c.closed); break;
    case 'resetc': {
      const before = c.items.map(x => x.on);
      c.items.forEach(x => x.on = false); save(); render(); buzz(10);
      toast('«' + c.name + '» er nullstilt', () => { c.items.forEach((x, k) => x.on = before[k]); save(); render(); });
      break;
    }
    case 'renc': askName('Endre navn på kategori', c.name, v => { c.name = v; save(); render(); }); break;
    case 'reni': askName('Endre navn', ic.items[ii].t, v => { ic.items[ii].t = v; save(); render(); }); break;
    case 'cup': case 'cdown': { const k = data.cats.indexOf(c), j = k + (act === 'cup' ? -1 : 1); [data.cats[k], data.cats[j]] = [data.cats[j], data.cats[k]]; save(); render(); break; }
    case 'iup': case 'idown': { const j = ii + (act === 'iup' ? -1 : 1); [ic.items[ii], ic.items[j]] = [ic.items[j], ic.items[ii]]; save(); render(); break; }
    case 'deli': {
      const it = ic.items[ii]; ic.items.splice(ii, 1); openRow = null; save(); render(); buzz(10);
      toast('Slettet «' + it.t + '»', () => { ic.items.splice(ii, 0, it); save(); render(); });
      break;
    }
    case 'delc':
      confirmBox('Slette «' + c.name + '»?', c.items.length ? 'Kategorien og de ' + c.items.length + ' punktene i den blir fjernet.' : 'Kategorien er tom.', 'Slett', () => {
        const k = data.cats.indexOf(c); data.cats.splice(k, 1); save(); render();
        toast('Slettet «' + c.name + '»', () => { data.cats.splice(k, 0, c); save(); render(); });
      });
      break;
  }
});

// ---------- Sveip til venstre for å slette ----------
const swipe = { el: null, x0: 0, y0: 0, dx: 0, on: false, justSwiped: false };
let openRow = null;
const W = 84;
function setX(row, x) { row.querySelector('.ri').style.transform = x ? 'translateX(' + x + 'px)' : ''; }
function closeOpen() { if (openRow) { setX(openRow, 0); openRow = null; } }
$('#list').addEventListener('pointerdown', e => {
  if (editing || e.pointerType === 'mouse' && e.button !== 0) return;
  const ri = e.target.closest('.ri'); if (!ri) return;
  swipe.el = ri.parentNode; swipe.x0 = e.clientX; swipe.y0 = e.clientY; swipe.dx = 0; swipe.on = false;
});
window.addEventListener('pointermove', e => {
  const s = swipe; if (!s.el) return;
  const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
  if (!s.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s.el = null; return; }
    if (Math.abs(dx) > 10) { s.on = true; s.el.classList.add('drag'); if (openRow && openRow !== s.el) closeOpen(); }
  }
  if (s.on) { const base = openRow === s.el ? -W : 0; s.dx = Math.min(0, Math.max(-W * 1.4, base + dx)); setX(s.el, s.dx); }
});
function endSwipe() {
  const s = swipe; if (!s.el) return;
  s.el.classList.remove('drag');
  if (s.on) {
    s.justSwiped = true; setTimeout(() => s.justSwiped = false, 350);
    if (s.dx < -W / 2) { setX(s.el, -W); openRow = s.el; buzz(6); } else { setX(s.el, 0); if (openRow === s.el) openRow = null; }
  }
  s.el = null;
}
window.addEventListener('pointerup', endSwipe);
window.addEventListener('pointercancel', endSwipe);
document.addEventListener('click', e => { if (openRow && !e.target.closest('.row')) closeOpen(); });

// ---------- Knapper øverst og nederst ----------
$('#editBtn').onclick = () => { closeOpen(); editing = !editing; render(); };
$('#addBtn').onclick = () => openAdd(data.cats.length ? 'item' : 'cat');
$('#resetAll').onclick = () => {
  const any = data.cats.some(c => c.items.some(x => x.on));
  if (!any) { toast('Ingen haker å nullstille'); return; }
  confirmBox('Nullstille hele listen?', 'Alle haker fjernes. Punktene og kategoriene dine blir værende.', 'Nullstill', () => {
    const before = data.cats.map(c => c.items.map(x => x.on));
    data.cats.forEach(c => c.items.forEach(x => x.on = false)); save(); render(); buzz(15);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('Listen er nullstilt', () => { data.cats.forEach((c, k) => c.items.forEach((x, j) => x.on = before[k][j])); save(); render(); });
  });
};

// ---------- Bunnark ----------
function openSheet(html) {
  $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; $('#scrim').hidden = false;
}
function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; document.activeElement && document.activeElement.blur(); }
$('#scrim').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function openAdd(mode, catId) {
  let sel = catId || (data.cats.find(c => !c.closed) || data.cats[0] || {}).id;
  const draw = () => {
    const item = mode === 'item';
    openSheet(
      '<div class="seg"><button data-m="item" class="' + (item ? 'on' : '') + '"' + (data.cats.length ? '' : ' disabled') + '>Nytt punkt</button>' +
      '<button data-m="cat" class="' + (item ? '' : 'on') + '">Ny kategori</button></div>' +
      '<input class="inp" id="nm" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="' + (item ? 'For eksempel «Reservemaske»' : 'For eksempel «Førstehjelp»') + '">' +
      (item ? '<div class="lbl">Legg i kategori</div><div class="chips">' + data.cats.map(c => '<button data-c="' + c.id + '" class="' + (c.id === sel ? 'on' : '') + '">' + esc(c.name) + '</button>').join('') + '</div>' : '') +
      '<div class="acts"><button id="cx">Avbryt</button><button class="go" id="ok" disabled>Legg til</button></div>');
    const nm = $('#nm'), ok = $('#ok');
    nm.oninput = () => ok.disabled = !nm.value.trim();
    nm.onkeydown = e => { if (e.key === 'Enter' && nm.value.trim()) ok.click(); };
    $('#sheetBody').querySelectorAll('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    $('#sheetBody').querySelectorAll('.chips button').forEach(b => b.onclick = () => { sel = b.dataset.c; $('#sheetBody').querySelectorAll('.chips button').forEach(x => x.classList.toggle('on', x === b)); nm.focus(); });
    $('#cx').onclick = closeSheet;
    ok.onclick = () => {
      const v = nm.value.trim(); if (!v) return;
      if (mode === 'item') {
        const c = findCat(sel) || data.cats[0]; const it = { id: uid(), t: v, on: false };
        c.items.push(it); c.closed = false; save(); render(); flash(it.id);
        nm.value = ''; ok.disabled = true; nm.focus(); toast('La til «' + v + '» i ' + c.name);
      } else {
        const c = { id: uid(), name: v, closed: false, items: [] };
        data.cats.push(c); save(); render(); closeSheet();
        document.querySelector('.cat[data-c="' + c.id + '"]').scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => openAdd('item', c.id), 350);
      }
    };
    setTimeout(() => nm.focus(), 60);
  };
  draw();
}
function flash(id) {
  const r = document.querySelector('.row[data-i="' + id + '"]'); if (!r) return;
  r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  r.animate([{ background: 'color-mix(in srgb, var(--acc) 25%, transparent)' }, { background: 'transparent' }], { duration: 900 });
}
function askName(title, val, cb) {
  openSheet('<h3>' + esc(title) + '</h3><input class="inp" id="nm" maxlength="80" autocomplete="off" enterkeyhint="done" value="' + esc(val) + '">' +
    '<div class="acts"><button id="cx">Avbryt</button><button class="go" id="ok">Lagre</button></div>');
  const nm = $('#nm'), ok = $('#ok');
  nm.oninput = () => ok.disabled = !nm.value.trim();
  nm.onkeydown = e => { if (e.key === 'Enter' && nm.value.trim()) ok.click(); };
  $('#cx').onclick = closeSheet;
  ok.onclick = () => { closeSheet(); cb(nm.value.trim()); };
  setTimeout(() => { nm.focus(); nm.select(); }, 60);
}
function confirmBox(title, text, btn, cb) {
  openSheet('<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p><div class="acts"><button id="cx">Avbryt</button><button class="go red" id="ok">' + esc(btn) + '</button></div>');
  $('#cx').onclick = closeSheet;
  $('#ok').onclick = () => { closeSheet(); cb(); };
}

// ---------- Melding med Angre ----------
let tt;
function toast(msg, undo) {
  $('#toastTxt').textContent = msg; $('#toastBtn').hidden = !undo; $('#toast').hidden = false;
  $('#toastBtn').onclick = () => { $('#toast').hidden = true; undo && undo(); };
  clearTimeout(tt); tt = setTimeout(() => $('#toast').hidden = true, undo ? 5000 : 2200);
}

// ---------- Bobler når alt er klart ----------
function bubbles() {
  buzz([20, 60, 20]);
  const p = document.createElement('div'); p.className = 'party';
  for (let i = 0; i < 26; i++) {
    const b = document.createElement('i'), s = 8 + Math.random() * 22;
    b.style.cssText = 'left:' + (Math.random() * 100) + '%;width:' + s + 'px;height:' + s + 'px;--dx:' + (Math.random() * 40 - 20) + 'px;--d:' + (1.8 + Math.random() * 1.6) + 's;animation-delay:' + (Math.random() * .6) + 's';
    p.appendChild(b);
  }
  document.body.appendChild(p); setTimeout(() => p.remove(), 4200);
}

// Følg tema fra Dykkekart-innstillingene, ellers telefonens lyst/mørkt
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  let t = 'auto'; try { t = JSON.parse(localStorage.getItem('dk_settings') || '{}').theme || 'auto'; } catch {}
  const dark = t === 'dark' || (t === 'auto' && mq.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0c1c2f' : '#f4f7fa';
}
mq.addEventListener && mq.addEventListener('change', applyTheme);
window.addEventListener('storage', e => { if (e.key === 'dk_settings') applyTheme(); if (e.key === KEY) { data = load(); render(); } });
applyTheme();
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
