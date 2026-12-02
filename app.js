{
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('dk_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dk_' + k, JSON.stringify(v)); } catch {} }
};

const TYPES = { skip: 'Skip', ubat: 'Ubåt', fly: 'Fly', museum: 'Museumsskip', annet: 'Annet vrak', natur: 'Naturdykk' };
const REGIONS = ['Østlandet', 'Sørlandet', 'Vestlandet', 'Midt-Norge', 'Nord-Norge', 'Utlandet'];
const ICON = {
  skip: '<svg viewBox="0 0 24 24"><path d="M3 14h18l-2.5 5h-13z"/><path d="M7 14V9h8l2 5M10 9V5h3v4"/></svg>',
  ubat: '<svg viewBox="0 0 24 24"><path d="M2.5 14c0-2 3-3.5 9.5-3.5s9.5 1.5 9.5 3.5-3 3.5-9.5 3.5S2.5 16 2.5 14z"/><path d="M10 10.5V7h3.5v3.5"/></svg>',
  fly: '<svg viewBox="0 0 24 24"><path d="M12 3c1 0 1.5 1 1.5 2.5V10l7 4v2l-7-2v4l2 1.5V21l-3.5-1L8.5 21v-1.5l2-1.5v-4l-7 2v-2l7-4V5.5C10.5 4 11 3 12 3z"/></svg>',
  museum: '<svg viewBox="0 0 24 24"><path d="M3 15h18l-2.5 4.5h-13z"/><path d="M12 15V3M12 4l6 7h-6M12 6l-5 6h5"/></svg>',
  annet: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  natur: '<svg viewBox="0 0 24 24"><path d="M3 12c3-4 7-5 11-3l4-3v12l-4-3c-4 2-8 1-11-3z"/><circle cx="8" cy="11.5" r=".6" fill="currentColor"/></svg>'
};
const isNat = t => t === 'natur';

// ---------- Innstillinger ----------
const settings = Object.assign({ theme: 'auto', base: 'topo', dTall: false, dKoter: false }, store.get('settings', {}));
let filters = Object.assign({ vrak: true, natur: true, types: Object.keys(TYPES).filter(t => t !== 'natur'), regions: REGIONS.slice(), maxDepth: 0, onlyDepth: false, levels: [1, 2, 3] }, store.get('filters', {}));
if (!Array.isArray(filters.levels)) filters.levels = [1, 2, 3];
let saved = new Set(store.get('saved', []));
let own = store.get('own', []);
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && mq.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]').content = dark ? '#10233a' : '#0f2a44';
}
mq.addEventListener?.('change', applyTheme);
applyTheme();

// ---------- Kart ----------
const map = L.map('map', { zoomControl: false, attributionControl: true, minZoom: 4, maxZoom: 18, worldCopyJump: true });
map.attributionControl.setPrefix(false);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
const KV = 'https://cache.kartverket.no/v1/wmts/1.0.0/';
const ATTR = '© <a href="https://www.kartverket.no/">Kartverket</a>';
const bases = {
  topo: L.tileLayer(KV + 'topo/default/webmercator/{z}/{y}/{x}.png', { attribution: ATTR, maxZoom: 18 }),
  sjo: L.tileLayer(KV + 'sjokartraster/default/webmercator/{z}/{y}/{x}.png', { attribution: ATTR, maxZoom: 18 })
};
const wms = layers => L.tileLayer.wms('https://wms.geonorge.no/skwms1/wms.dybdedata2', { layers, format: 'image/png', transparent: true, version: '1.3.0', attribution: ATTR, maxZoom: 18, minZoom: 13, detectRetina: true });
const depthLayers = { koter: wms('Dybdekontur'), tall: wms('Dybdepunkt') };
function applyMap() {
  for (const k in bases) { if (k === settings.base) bases[k].addTo(map); else map.removeLayer(bases[k]); }
  settings.dKoter ? depthLayers.koter.addTo(map) : map.removeLayer(depthLayers.koter);
  settings.dTall ? depthLayers.tall.addTo(map) : map.removeLayer(depthLayers.tall);
}
const start = store.get('view', null);
if (start) map.setView(start.c, start.z); else map.setView([64.5, 12], 5);
applyMap();
map.on('moveend', () => store.set('view', { c: map.getCenter(), z: map.getZoom() }));

const cluster = L.markerClusterGroup({
  showCoverageOnHover: false, maxClusterRadius: 48, spiderfyOnMaxZoom: true, disableClusteringAtZoom: 15,
  iconCreateFunction: c => L.divIcon({ html: '<div class="cl">' + c.getChildCount() + '</div>', className: '', iconSize: [40, 40] })
});
map.addLayer(cluster);
const ownLayer = L.layerGroup().addTo(map);

let places = [];       // alle plasser: {id,name,type,lat,lon,region,years,depth,desc,img,own}
const markers = new Map();
let selId = null;

function mkIcon(p, sel) {
  if (p.own) {
    const d = depthNum(p.depth);
    return L.divIcon({ html: '<div class="ow' + (sel ? ' sel' : '') + '"><span>' + (d != null && !isNaN(d) ? d + '<small>m</small>' : '<i></i>') + '</span></div>', className: '', iconSize: [34, 34], iconAnchor: [17, 41] });
  }
  const cls = 'mk ' + (isNat(p.type) ? 'n' : 'w') + (p.own ? ' u' : '') + (sel ? ' sel' : '');
  return L.divIcon({ html: '<div class="' + cls + '">' + ICON[p.type] + '</div>', className: '', iconSize: [30, 30], iconAnchor: [15, 15] });
}
const depthNum = d => d ? parseInt(String(d).split('–').pop(), 10) : null;
function visible(p) {
  if (p.own) return true;
  if (isNat(p.type) ? !filters.natur : !filters.vrak) return false;
  if (!isNat(p.type) && !filters.types.includes(p.type)) return false;
  if (!p.own && p.region && !filters.regions.includes(p.region)) return false;
  if (p.lvl && !filters.levels.includes(p.lvl)) return false;
  const dn = depthNum(p.depth);
  if (filters.onlyDepth && dn == null) return false;
  if (filters.maxDepth && dn != null && parseInt(String(p.depth), 10) > filters.maxDepth) return false;
  return true;
}
function render() {
  cluster.clearLayers(); ownLayer.clearLayers(); markers.clear();
  const list = [];
  for (const p of places) {
    if (!visible(p) && p.id !== selId) continue;
    const m = L.marker([p.lat, p.lon], { icon: mkIcon(p, p.id === selId), title: p.name, zIndexOffset: p.own ? 1000 : 0 });
    m.on('click', () => openPlace(p.id));
    markers.set(p.id, m);
    if (p.own) ownLayer.addLayer(m); else list.push(m);
  }
  cluster.addLayers(list);
  const n = Object.keys(TYPES).length - 1;
  const parts = [];
  if (filters.types.length < n) parts.push(filters.types.length + ' av ' + n + ' typer');
  if (filters.maxDepth) parts.push('maks ' + filters.maxDepth + ' m');
  if (filters.regions.length < REGIONS.length) parts.push(filters.regions.length + ' landsdeler');
  $('#filterSum').textContent = parts.length ? 'Aktive: ' + parts.join(', ') : 'Type, dybde, landsdel';
  $('#savedCount').textContent = (saved.size + own.length) === 1 ? '1 plass' : (saved.size + own.length) + ' plasser';
}

const REGFIX = { 'Trøndelag': 'Midt-Norge' };
function parseLvl(v) {
  v = String(v || '').toLowerCase();
  if (/alle/.test(v)) return 1;
  if (/trimix|cave|grotte|tek/.test(v)) return 3;
  const m = v.match(/[123]/); return m ? +m[0] : null;
}
const dpDepth = f => { const v = (f.dykkedybde || f.dybde || '').replace(/\s*(meter|msv|m)\b\.?/gi, '').replace(/\s*-\s*/g, '–').trim(); return /^\d/.test(v) && v.length < 14 ? v : null; };
const dpImg = f => f.bilde && /\.(jpe?g|png|gif)$/i.test(f.bilde) ? 'https://dykkepedia.com/wiki/Spesial:Filsti/' + encodeURIComponent(f.bilde.replace(/ /g, '_')) + '?width=480' : null;
Promise.all([fetch('vrak.json').then(r => r.json()), fetch('dp.json').then(r => r.json()).catch(() => [])]).then(([rows, dps]) => {
  places = rows.map(r => ({ id: 'v' + r[0], name: r[1] || 'Uten navn', type: r[2], lat: r[3], lon: r[4], region: r[5], years: r[6], depth: r[7], desc: r[8], img: r[9], dp: [] }));
  const byId = new Map(places.map(p => [p.id, p]));
  dps.forEach(([t, lat, lon, kind, reg, f, match], i) => {
    const e = { title: t, f, lvl: parseLvl(f['nivå']) };
    const tgt = match != null && byId.get('v' + match);
    if (tgt) { tgt.dp.push(e); if (tgt.lvl == null) tgt.lvl = e.lvl; if (!tgt.img) tgt.img = dpImg(f); return; }
    places.push({ id: 'd' + i, name: t, type: kind === 'natur' ? 'natur' : kind === 'fly' ? 'fly' : 'skip', lat, lon, region: REGFIX[reg] || reg || null,
      years: null, depth: dpDepth(f), desc: null, img: dpImg(f), dp: [e], lvl: e.lvl, dpOnly: true });
  });
  places = places.concat(own.map(o => Object.assign({ own: true, dp: [] }, o)));
  render();
  const h = location.hash.slice(1);
  if (h && places.some(p => p.id === h)) openPlace(h);
}).catch(() => toast('Klarte ikke å laste vrakdataene. Sjekk nettet og last inn på nytt.'));

// ---------- Infopanel ----------
const sheet = $('#sheet');
function centerOn(p, zoom) {
  const z = Math.max(map.getZoom(), zoom || 13);
  const h = sheet.hidden || innerWidth >= 760 ? 0 : sheet.offsetHeight;
  const pt = map.project([p.lat, p.lon], z).add([innerWidth >= 760 ? -210 : 0, h / 2]);
  map.setView(map.unproject(pt, z), z, { animate: true });
}
function fmtDist(p) {
  if (!myPos) return '';
  const km = map.distance(myPos, [p.lat, p.lon]) / 1000;
  return ' · ' + (km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)) + ' km unna';
}
function linkify(t) {
  return esc(t).replace(/https?:\/\/[^\s<]+[^\s<.,)]/g, u => '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>');
}
const DPF = [['nivå', 'Nivå'], ['tilgjengelighet', 'Tilgang'], ['dykkedybde', 'Dykkedybde'], ['dybde', 'Dybde'], ['bunn', 'Bunn'], ['strøm', 'Strøm'], ['liv', 'Liv'],
  ['parkering', 'Parkering'], ['båtrampe', 'Båtrampe'], ['type', 'Skipstype'], ['lengde', 'Lengde'], ['bredde', 'Bredde'], ['tonnasje', 'Tonnasje'], ['bygget', 'Bygget'], ['forlis', 'Forlis']];
const dpUrl = t => 'https://dykkepedia.com/wiki/' + encodeURIComponent(t.replace(/ /g, '_'));
function dpSection(e, k) {
  const f = Object.assign({}, e.f);
  if (f.dykkedybde) delete f.dybde;   // for vrak er «dybde» skipets dypgang
  const rows = DPF.filter(([key]) => f[key]).map(([key, l]) => '<div><dt>' + l + '</dt><dd>' + esc(f[key].replace(/^(\d+(?:[,.]\d+)?)\s*f$/, '$1 fot')) + '</dd></div>').join('');
  return '<section class="dps"><div class="dph"><span class="dpb">Dykkepedia</span><b>' + esc(e.title) + '</b></div>' +
    (rows ? '<dl class="dpf">' + rows + '</dl>' : '') +
    '<div class="desc dpt" id="dpText' + k + '"><span class="mut">Henter artikkelen …</span></div>' +
    '<a class="dpl" href="' + esc(dpUrl(e.title)) + '" target="_blank" rel="noopener">Les hele artikkelen på Dykkepedia ›</a></section>';
}
const SKIP = /^(kart|været|været.*|referanser|kilder|film|video|bilder|galleri|se også|eksterne lenker)$/i;
async function loadArticle(title, el) {
  if (!el) return;
  const cache = store.get('dpcache', {});
  const show = html => { if (el.isConnected) el.innerHTML = html || '<span class="mut">Artikkelen har ingen tekst ennå.</span>'; };
  if (cache[title]) show(cache[title].h);
  try {
    const r = await fetch('https://dykkepedia.com/mediawiki/api.php?action=parse&format=json&formatversion=2&origin=*&redirects=1&disableeditsection=1&prop=text&page=' + encodeURIComponent(title));
    const j = await r.json(); if (!j.parse) throw 0;
    const doc = new DOMParser().parseFromString(j.parse.text, 'text/html');
    const root = doc.querySelector('.mw-parser-output') || doc.body;
    root.querySelectorAll('table,script,style,sup,.reference,.references,.mw-references-wrap,.toc,figure,.thumb,.gallery,iframe,img,.mw-editsection,.maps-map,noscript').forEach(n => n.remove());
    let out = '', skip = false;
    for (const n of root.children) {
      const tag = n.tagName;
      if (/^H[2-4]$/.test(tag)) { const h = n.textContent.trim(); skip = SKIP.test(h); if (!skip && h) out += '<h4>' + esc(h) + '</h4>'; continue; }
      if (skip) continue;
      if (tag === 'UL' || tag === 'OL') { const li = [...n.querySelectorAll('li')].map(x => x.textContent.trim()).filter(Boolean); if (li.length) out += '<ul>' + li.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; continue; }
      if (tag === 'P' || tag === 'DL' || tag === 'DIV' || tag === 'BLOCKQUOTE') { const t = n.textContent.replace(/\s+\n/g, '\n').trim(); if (t) out += '<p>' + esc(t) + '</p>'; }
    }
    out = out.replace(/(<h4>[^<]*<\/h4>)+(?=<h4>|$)/g, '');
    cache[title] = { h: out, t: Date.now() };
    const keys = Object.keys(cache); if (keys.length > 80) keys.sort((a, b) => cache[a].t - cache[b].t).slice(0, keys.length - 80).forEach(k => delete cache[k]);
    store.set('dpcache', cache); show(out);
  } catch { if (!cache[title]) show('<span class="mut">Fikk ikke hentet teksten fra Dykkepedia nå. Trenger nett første gang.</span>'); }
}
function openPlace(id) {
  const p = places.find(x => x.id === id); if (!p) return;
  const prev = selId; selId = id;
  if (prev && markers.get(prev)) { const q = places.find(x => x.id === prev); markers.get(prev).setIcon(mkIcon(q, false)); }
  if (!markers.has(id)) render(); else markers.get(id).setIcon(mkIcon(p, true));
  closeOverlays();
  const nat = isNat(p.type);
  const coord = p.lat.toFixed(5) + ', ' + p.lon.toFixed(5);
  $('#sheetBody').innerHTML =
    '<div class="hd"><div class="t"><div class="chips"><span class="chip ' + (nat ? 'n' : 'w') + '">' + (nat ? 'NATUR' : 'VRAK · ' + esc(TYPES[p.type]).toUpperCase()) + '</span>' +
    (p.own ? '<span class="chip u">Min plass</span>' : '') + (p.dpOnly ? '<span class="chip dpc">Dykkepedia</span>' : '') + '</div>' +
    '<h2><span>' + esc(p.name) + '</span><button class="star' + (saved.has(id) ? ' on' : '') + '" id="starBtn" aria-label="Lagre"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg></button></h2>' +
    '<div class="sub">' + esc(p.region || (p.own ? 'Egen plass' : 'Dykkepedia')) + esc(fmtDist(p)) + '</div></div>' +
    (p.img ? '<img class="pic" alt="" referrerpolicy="no-referrer" loading="lazy" src="' + esc(p.img) + '" onerror="this.remove()">' : '') + '</div>' +
    '<div class="stats"><div class="stat"><small>Dybde</small><b>' + (p.depth ? esc(p.depth) + ' m' : '–') + '</b></div>' +
    (p.dpOnly ? '<div class="stat"><small>Nivå</small><b>' + (p.lvl || '–') + '</b></div>'
      : '<div class="stat"><small>Årstall</small><b>' + (p.years ? esc(p.years) : '–') + '</b></div>') +
    '<div class="stat"><small>Type</small><b>' + esc(TYPES[p.type]) + '</b></div></div>' +
    (p.dpOnly ? '' : '<div class="desc">' + (p.desc ? linkify(p.desc) : '<span style="color:var(--mut)">Ingen beskrivelse.</span>') + '</div>' +
      (p.own ? '' : '<div class="note">Kilde: kartet «Vrakdykking i Norge». Dybden er hentet fra teksten og kan være unøyaktig.</div>')) +
    p.dp.map((e, k) => dpSection(e, k)).join('') +
    '<div class="row"><button class="btn ghost" id="copyBtn">Kopier posisjon</button>' + (p.own ? '<button class="btn ghost" id="editBtn">Rediger</button>' : '') + '</div>' +
    '<div class="note">Posisjon ' + coord + '.' + (p.own ? ' Lagret bare på denne telefonen.' : '') + '</div>';
  p.dp.forEach((e, k) => loadArticle(e.title, $('#dpText' + k)));
  $('#starBtn').onclick = e => {
    saved.has(id) ? saved.delete(id) : saved.add(id);
    store.set('saved', [...saved]); e.currentTarget.classList.toggle('on', saved.has(id)); render();
  };
  $('#copyBtn').onclick = () => navigator.clipboard?.writeText(coord).then(() => toast('Posisjon kopiert'), () => toast(coord));
  if (p.own) $('#editBtn').onclick = () => openForm(p, false);
  sheet.hidden = false; sheet.style.height = ''; $('#sheetBody').scrollTop = 0;
  document.body.classList.add('split'); $('#backBtn').hidden = false;
  try { history.replaceState(null, '', '#' + id); } catch {}
  requestAnimationFrame(() => centerOn(p));
}
function closeSheet() {
  sheet.hidden = true; document.body.classList.remove('split'); $('#backBtn').hidden = true;
  const prev = selId; selId = null;
  if (prev) { const q = places.find(x => x.id === prev); if (q && !visible(q)) render(); else markers.get(prev)?.setIcon(mkIcon(q, false)); }
  try { history.replaceState(null, '', location.pathname); } catch {}
}
$('#backBtn').onclick = closeSheet;

// Dra i panelet
{
  const g = $('#grip'); let y0 = 0, h0 = 0, on = false;
  g.addEventListener('pointerdown', e => { on = true; y0 = e.clientY; h0 = sheet.offsetHeight; sheet.classList.add('drag'); g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (on) sheet.style.height = Math.min(innerHeight * .94, Math.max(80, h0 + y0 - e.clientY)) + 'px'; });
  const end = e => {
    if (!on) return; on = false; sheet.classList.remove('drag');
    const h = sheet.offsetHeight, H = innerHeight;
    if (Math.abs(e.clientY - y0) < 6) { sheet.style.height = h0 > H * .6 ? '52vh' : '92vh'; return; }
    if (h < H * .25) return closeSheet();
    sheet.style.height = h > H * .72 ? '92vh' : h < H * .4 ? '32vh' : '52vh';
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
}

// ---------- Søk ----------
const q = $('#q'), res = $('#results');
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae');
q.addEventListener('input', () => {
  const v = norm(q.value.trim());
  $('#qClear').hidden = !v; $('#qIcon').hidden = !!v; $('#menu').hidden = true;
  if (!v) { res.hidden = true; return; }
  const hits = [];
  for (const p of places) { const n = norm(p.name); const i = n.indexOf(v); if (i >= 0) hits.push([i === 0 ? 0 : 1, p]); }
  hits.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, 'nb'));
  res.innerHTML = hits.length ? hits.slice(0, 40).map(([, p]) =>
    '<button data-id="' + esc(p.id) + '"><span class="dot ' + (p.own ? 'u' : isNat(p.type) ? 'n' : 'w') + '" style="color:#fff">' + ICON[p.type] + '</span><span>' + esc(p.name) + '<small>' + esc(TYPES[p.type]) + ' · ' + esc(p.region || (p.own ? 'Egen plass' : 'Dykkepedia')) + (p.depth ? ' · ' + esc(p.depth) + ' m' : '') + '</small></span></button>').join('')
    : '<div class="none">Ingen treff på «' + esc(q.value.trim()) + '»</div>';
  res.hidden = false;
});
res.addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (!b) return; q.blur(); res.hidden = true; openPlace(b.dataset.id); centerOn(places.find(p => p.id === b.dataset.id), 14); });
$('#qClear').onclick = () => { q.value = ''; q.dispatchEvent(new Event('input')); q.focus(); };

// ---------- Meny ----------
$('#menuBtn').onclick = () => { const m = $('#menu'); m.hidden = !m.hidden; res.hidden = true; };
map.on('click', () => { $('#menu').hidden = true; res.hidden = true; });
$('#fVrak').checked = filters.vrak; $('#fNatur').checked = filters.natur;
$('#fVrak').onchange = e => { filters.vrak = e.target.checked; saveFilters(); };
$('#fNatur').onchange = e => { filters.natur = e.target.checked; saveFilters(); };
function saveFilters() { store.set('filters', filters); render(); }
function syncLevels() { document.querySelectorAll('#lvls button').forEach(b => b.classList.toggle('on', filters.levels.includes(+b.dataset.l))); }
document.querySelectorAll('#lvls button').forEach(b => b.onclick = () => {
  const l = +b.dataset.l; filters.levels = filters.levels.includes(l) ? filters.levels.filter(x => x !== l) : filters.levels.concat(l);
  syncLevels(); saveFilters();
});
syncLevels();
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
  $('#menu').hidden = true;
  ({ add: startPlacing, saved: openSaved, filters: openFilters, settings: openSettings })[b.dataset.open]();
});
function closeOverlays() { $('#menu').hidden = true; res.hidden = true; $('#page').hidden = true; }

// ---------- Fullskjerm-sider ----------
let pageBack = null;
function openPage(title, html, back) {
  $('#pageTitle').textContent = title; $('#pageBody').innerHTML = html; $('#page').hidden = false; $('#pageBody').scrollTop = 0; pageBack = back || null;
}
$('#pageBack').onclick = () => { $('#page').hidden = true; if (pageBack) pageBack(); };

function openSettings() {
  const seg = (k, opts) => '<div class="seg" data-k="' + k + '">' + opts.map(([v, l]) => '<button data-v="' + v + '" class="' + (settings[k] === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  const sw = (k, t, s) => '<label class="it sw"><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span><input type="checkbox" data-k="' + k + '"' + (settings[k] ? ' checked' : '') + '><i></i></label>';
  openPage('Innstillinger',
    '<div class="sec">Utseende</div><div class="grp"><div class="themes">' +
    '<button class="th' + (settings.theme === 'light' ? ' on' : '') + '" data-t="light"><div class="pv"><i></i></div>Lys</button>' +
    '<button class="th d' + (settings.theme === 'dark' ? ' on' : '') + '" data-t="dark"><div class="pv"><i></i></div>Mørk</button></div>' +
    sw('auto', 'Følg telefonens innstilling', 'Bytter automatisk mellom lys og mørk') + '</div>' +
    '<div class="sec">Kart</div><div class="grp"><div class="it"><span>Kartgrunnlag</span>' + seg('base', [['topo', 'Topo'], ['sjo', 'Sjøkart']]) + '</div>' +
    sw('dTall', 'Vis dybdetall', 'Dybdepunkter fra Kartverket, vises når du zoomer godt inn') +
    sw('dKoter', 'Vis dybdekoter', 'Dybdekurver fra Kartverket, vises når du zoomer godt inn') + '</div>' +
    '<div class="sec">Om appen og kilder</div><div class="grp"><div class="it"><span>Kart og dybdedata © Kartverket. Vrakdata fra kartet «Vrakdykking i Norge» (' + places.filter(p => p.id[0] === 'v').length + ' plasser). Dykkesteder og artikler fra Dykkepedia (' + places.filter(p => p.dp.length).length + ' plasser, tekst hentes fra dykkepedia.com). Dine egne plasser og stjerner lagres bare på denne telefonen.<small>Ikke til navigasjon.</small></span></div></div>');
  const body = $('#pageBody');
  const autoBox = body.querySelector('input[data-k=auto]'); autoBox.checked = settings.theme === 'auto';
  body.querySelectorAll('.th').forEach(b => b.onclick = () => { settings.theme = b.dataset.t; done(); });
  autoBox.onchange = () => { settings.theme = autoBox.checked ? 'auto' : (mq.matches ? 'dark' : 'light'); done(); };
  body.querySelectorAll('.seg button').forEach(b => b.onclick = () => { settings[b.parentNode.dataset.k] = b.dataset.v; done(); });
  body.querySelectorAll('input[data-k]:not([data-k=auto])').forEach(i => i.onchange = () => { settings[i.dataset.k] = i.checked; done(); });
  function done() { store.set('settings', settings); applyTheme(); applyMap(); const y = body.scrollTop; openSettings(); $('#pageBody').scrollTop = y; }
}
$('#layerBtn').onclick = () => { settings.base = settings.base === 'topo' ? 'sjo' : 'topo'; store.set('settings', settings); applyMap(); toast(settings.base === 'topo' ? 'Topografisk kart' : 'Sjøkart'); };

function openFilters() {
  const types = Object.keys(TYPES).filter(t => t !== 'natur');
  openPage('Flere filtre',
    '<div class="sec">Type vrak</div><div class="chk">' + types.map(t => '<label><input type="checkbox" name="ty" value="' + t + '"' + (filters.types.includes(t) ? ' checked' : '') + '>' + TYPES[t] + '</label>').join('') + '</div>' +
    '<div class="sec">Dybde</div><label class="field"><small>Største dybde</small><select id="fDepth">' + [[0, 'Alle dybder'], [18, 'Til 18 m'], [30, 'Til 30 m'], [40, 'Til 40 m'], [60, 'Til 60 m']].map(([v, l]) => '<option value="' + v + '"' + (filters.maxDepth === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
    '<div class="chk"><label><input type="checkbox" id="fOnly"' + (filters.onlyDepth ? ' checked' : '') + '>Bare plasser med kjent dybde</label></div>' +
    '<div class="sec">Landsdel</div><div class="chk">' + REGIONS.map(r => '<label><input type="checkbox" name="re" value="' + r + '"' + (filters.regions.includes(r) ? ' checked' : '') + '>' + r + '</label>').join('') + '</div>' +
    '<div class="row" style="margin-top:20px"><button class="btn ghost" id="fReset">Nullstill filtre</button></div>' +
    '<div class="note">Dybde finnes for omtrent en tredel av vrakene. De uten kjent dybde vises med mindre du krysser av over.</div>');
  const b = $('#pageBody');
  b.onchange = () => {
    filters.types = [...b.querySelectorAll('input[name=ty]:checked')].map(i => i.value);
    filters.regions = [...b.querySelectorAll('input[name=re]:checked')].map(i => i.value);
    filters.maxDepth = +$('#fDepth').value; filters.onlyDepth = $('#fOnly').checked; saveFilters();
  };
  $('#fReset').onclick = () => { filters = { vrak: true, natur: true, types, regions: REGIONS.slice(), maxDepth: 0, onlyDepth: false, levels: [1, 2, 3] }; syncLevels(); $('#fVrak').checked = $('#fNatur').checked = true; saveFilters(); openFilters(); };
}

function openSaved() {
  const row = p => '<button class="li" data-id="' + esc(p.id) + '"><span class="dot ' + (p.own ? 'u' : isNat(p.type) ? 'n' : 'w') + '" style="color:#fff">' + ICON[p.type] + '</span><span>' + esc(p.name) + '<small>' + esc(TYPES[p.type]) + (p.depth ? ' · ' + esc(p.depth) + ' m' : '') + '</small></span></button>';
  const st = places.filter(p => saved.has(p.id)), mine = places.filter(p => p.own);
  openPage('Lagrede plasser',
    '<div class="sec">Med stjerne</div><div class="grp">' + (st.length ? st.map(row).join('') : '<div class="empty">Trykk på stjernen på et vrak for å lagre det her.</div>') + '</div>' +
    '<div class="sec">Mine dykkeplasser</div><div class="grp">' + (mine.length ? mine.map(row).join('') : '<div class="empty">Ingen ennå. Trykk på + nede til høyre på kartet.</div>') + '</div>');
  $('#pageBody').onclick = e => { const b = e.target.closest('[data-id]'); if (b) { openPlace(b.dataset.id); centerOn(places.find(p => p.id === b.dataset.id), 14); } };
}

// ---------- Legg til dykkeplass ----------
// 1) + viser en nål midt på skjermen, 2) kartet flyttes under nålen, 3) haken velger plassen, 4) kort skjema for dybde og beskrivelse.
const addSheet = $('#addSheet');
let placing = null, tmpMarker = null;
function placeInfo() {
  if (!placing) return;
  const c = map.getCenter(), z = map.getZoom();
  $('#placeInfo').textContent = z < 13 ? 'Zoom inn for å treffe nøyaktig' : c.lat.toFixed(5) + ', ' + c.lng.toFixed(5);
}
map.on('move zoom', placeInfo);
function startPlacing(p) {
  closeOverlays(); if (!sheet.hidden) closeSheet(); closeForm();
  placing = p || {};
  if (p && p.lat != null) map.setView([p.lat, p.lon], Math.max(map.getZoom(), 15), { animate: false });
  $('#placeTitle').textContent = p && p.id ? 'Flytt kartet til ny posisjon' : 'Flytt kartet til plassen';
  document.body.classList.add('place'); $('#placebar').hidden = false; placeInfo();
}
function stopPlacing() { placing = null; document.body.classList.remove('place'); $('#placebar').hidden = true; }
$('#addBtn').onclick = () => startPlacing();
$('#placeCancel').onclick = () => { const p = placing; stopPlacing(); if (p && p.id) openForm(p, false); };
$('#placeOk').onclick = () => {
  const c = map.getCenter(), p = placing || {};
  stopPlacing();
  openForm(Object.assign({ type: 'natur', name: '', depth: '', desc: '' }, p, { lat: c.lat, lon: c.lng }), !p.id);
};
function closeForm() {
  addSheet.hidden = true; document.body.classList.remove('adding');
  if (tmpMarker) { map.removeLayer(tmpMarker); tmpMarker = null; }
}
function openForm(p, isNew) {
  closeOverlays(); if (!sheet.hidden) closeSheet();
  if (tmpMarker) map.removeLayer(tmpMarker);
  tmpMarker = L.marker([p.lat, p.lon], { icon: mkIcon({ own: true, depth: p.depth }, true), interactive: false, zIndexOffset: 2000 }).addTo(map);
  const nat = isNat(p.type);
  $('#addBody').innerHTML =
    '<div class="fh"><h2>' + (isNew ? 'Ny dykkeplass' : 'Rediger plass') + '</h2><button class="ib" id="nClose" aria-label="Lukk"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="frow"><label class="field dep"><small>Dybde</small><span class="unit"><input id="nDepth" inputmode="decimal" autocomplete="off" placeholder="0" value="' + esc(p.depth || '') + '"><b>m</b></span></label>' +
    '<div class="field"><small>Type</small><div class="seg big" id="nType"><button type="button" data-v="natur" class="' + (nat ? 'on' : '') + '">Natur</button><button type="button" data-v="vrak" class="' + (nat ? '' : 'on') + '">Vrak</button></div></div></div>' +
    '<label class="field"><small>Kort beskrivelse</small><textarea id="nDesc" rows="3" maxlength="280" placeholder="Innstikk, strøm, hva du så …">' + esc(p.desc || '') + '</textarea></label>' +
    '<label class="field"><small>Navn (valgfritt)</small><input id="nName" maxlength="60" autocomplete="off" value="' + esc(p.name || '') + '" placeholder="' + esc(defaultName()) + '"></label>' +
    '<div class="row"><button class="btn ok" id="nSave"><svg viewBox="0 0 24 24"><path d="M4.5 12.5l5 5L19.5 7"/></svg>Lagre</button>' +
    (isNew ? '' : '<button class="btn ghost" id="nMove">Flytt</button><button class="btn red" id="nDel">Slett</button>') + '</div><div id="nAsk"></div>' +
    '<div class="note">Posisjon ' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + '. Lagres bare på denne telefonen.</div>';
  addSheet.hidden = false; document.body.classList.add('adding');
  // vis plassen over skjemaet
  requestAnimationFrame(() => {
    const z = map.getZoom(), h = innerWidth >= 760 ? 0 : addSheet.offsetHeight;
    const pt = map.project([p.lat, p.lon], z).add([innerWidth >= 760 ? -210 : 0, h / 2]);
    map.panTo(map.unproject(pt, z), { animate: true });
  });
  if (isNew) setTimeout(() => $('#nDepth')?.focus(), 250);
  let type = p.type;
  $('#nType').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    type = b.dataset.v === 'natur' ? 'natur' : (isNat(p.type) ? 'annet' : p.type);
    $('#nType').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('#nDepth').oninput = e => tmpMarker && tmpMarker.setIcon(mkIcon({ own: true, depth: e.target.value.trim() }, true));
  $('#nClose').onclick = () => { closeForm(); if (!isNew) openPlace(p.id); };
  $('#nSave').onclick = () => {
    const depth = $('#nDepth').value.trim().replace(/\s*m$/i, '').replace(/\s*-\s*/, '–').replace('.', ',');
    if (depth && !/^\d{1,3}(,\d)?(–\d{1,3}(,\d)?)?$/.test(depth)) { $('#nDepth').focus(); return toast('Skriv dybden som et tall, f.eks. 18'); }
    const o = { id: p.id || 'u' + Date.now(), name: $('#nName').value.trim() || p.name || defaultName(), type, lat: p.lat, lon: p.lon, depth, desc: $('#nDesc').value.trim() };
    own = own.filter(x => x.id !== o.id).concat(o); store.set('own', own);
    places = places.filter(x => x.id !== o.id).concat(Object.assign({ own: true, dp: [] }, o));
    closeForm(); render(); openPlace(o.id); toast('Dykkeplassen er lagret');
  };
  if (!isNew) {
    $('#nMove').onclick = () => startPlacing(p);
    $('#nDel').onclick = () => {
      $('#nAsk').innerHTML = '<div class="row"><span style="flex:1 1 100%">Slette «' + esc(p.name) + '» for godt?</span><button class="btn red" id="nYes">Ja, slett</button><button class="btn ghost" id="nNo">Avbryt</button></div>';
      $('#nNo').onclick = () => { $('#nAsk').innerHTML = ''; };
      $('#nYes').onclick = () => {
        own = own.filter(x => x.id !== p.id); store.set('own', own); places = places.filter(x => x.id !== p.id);
        saved.delete(p.id); store.set('saved', [...saved]); closeForm(); render(); toast('Slettet');
      };
    };
  }
}
function defaultName() { return 'Min dykkeplass ' + (own.length + 1); }

// ---------- Posisjon ----------
let myPos = null, posMarker = null;
$('#locBtn').onclick = () => {
  if (!navigator.geolocation) return toast('Telefonen gir ikke posisjon her');
  toast('Finner posisjonen din …');
  navigator.geolocation.getCurrentPosition(pos => {
    myPos = [pos.coords.latitude, pos.coords.longitude];
    if (!posMarker) posMarker = L.circleMarker(myPos, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map);
    else posMarker.setLatLng(myPos);
    map.setView(myPos, Math.max(map.getZoom(), 12)); hideToast();
  }, () => toast('Fikk ikke posisjon. Sjekk at nettleseren har lov.'), { enableHighAccuracy: true, timeout: 15000 });
};

let tt;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(tt); tt = setTimeout(hideToast, 2600); }
function hideToast() { $('#toast').hidden = true; }

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
