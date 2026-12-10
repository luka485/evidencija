// Android aplikacija "Radno vrijeme" – djelatnička strana evidencije.
// Razgovara s istim poslužiteljem (server.js) kao web verzija.
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/* global __SERVER_URL__ */
const BUILT_IN_SERVER = typeof __SERVER_URL__ === 'string' ? __SERVER_URL__ : '';
const isNative = Capacitor.isNativePlatform();

const $ = (id) => document.getElementById(id);
const views = ['vServer', 'vLogin', 'vConsent', 'vMain'];
const show = (v) => views.forEach((x) => { $(x).hidden = x !== v; });

let server = '';
let token = '';
let me = null;
let busy = false;

// ---------- pohrana ----------
const store = {
  async get(k) { return (await Preferences.get({ key: k })).value || ''; },
  async set(k, v) { await Preferences.set({ key: k, value: v }); },
  async del(k) { await Preferences.remove({ key: k }); },
};

// ---------- mreža ----------
function normalizeUrl(u) {
  let s = String(u || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}
async function api(path, body) {
  let r;
  try {
    r = await fetch(server + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Client': 'android',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    $('offline').hidden = false;
    const e = new Error('Nema veze s poslužiteljem. Provjerite internet i pokušajte ponovno.');
    e.offline = true;
    throw e;
  }
  $('offline').hidden = true;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(data.error || `Greška poslužitelja (${r.status})`);
    e.status = r.status;
    throw e;
  }
  return data;
}

// ---------- prikaz ----------
const fmtT = (iso) => new Date(iso).toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' });
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

function tick() {
  const d = new Date();
  const t = $('clk');
  t.textContent = d.toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' });
  const s = document.createElement('small');
  s.textContent = String(d.getSeconds()).padStart(2, '0');
  t.append(s);
  $('dat').textContent = d.toLocaleDateString('hr-HR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function whereText(e) {
  if (e.manual) return 'Ručni unos';
  if (e.lat == null) return 'Bez lokacije';
  if (e.location_name) return e.inside ? e.location_name : `${e.distance_m} m od: ${e.location_name}`;
  return `${e.lat.toFixed(5)}, ${e.lng.toFixed(5)}`;
}

function render() {
  if (!me) return;
  $('who').textContent = me.name;
  const inState = me.state === 'IN';
  $('status').className = 'status' + (inState ? ' in' : '');
  $('statusTxt').textContent = inState
    ? `Na poslu od ${fmtT(me.since)}`
    : (me.since ? `Odjavljeni u ${fmtT(me.since)}` : 'Niste prijavljeni na posao');
  $('lever').className = 'lever' + (inState ? ' out' : '') + (busy ? ' busy' : '');
  $('leverT').textContent = inState ? 'ODLAZAK' : 'DOLAZAK';
  $('leverS').textContent = busy ? 'Očitavam lokaciju…' : (inState ? 'Pritisnite za odjavu' : 'Pritisnite za prijavu');
  $('lever').disabled = busy;
  $('sToday').textContent = hm(me.todayMinutes);
  $('sWeek').textContent = hm(me.weekMinutes);

  const log = $('log');
  log.textContent = '';
  if (!me.today.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Još nema zapisa danas.';
    log.append(li);
  }
  for (const e of [...me.today].reverse()) {
    const li = document.createElement('li');
    const t = document.createElement('span'); t.className = 'tt num'; t.textContent = fmtT(e.ts);
    const mid = document.createElement('div');
    const k = document.createElement('div'); k.className = 'kind'; k.textContent = e.type === 'IN' ? 'Dolazak' : 'Odlazak';
    const w = document.createElement('div'); w.className = 'where'; w.textContent = whereText(e);
    mid.append(k, w);
    const tag = document.createElement('span'); tag.className = 'tag';
    if (e.inside === 0) { tag.classList.add('bad'); tag.textContent = 'Izvan lokacije'; }
    else if (e.accuracy != null) tag.textContent = `±${e.accuracy} m`;
    else tag.hidden = true;
    li.append(t, mid, tag);
    log.append(li);
  }
}

function showResult(entry, err, retry) {
  const box = $('result');
  box.hidden = false;
  box.textContent = '';
  const card = document.createElement('div');
  card.className = 'result' + (err || entry.inside === 0 ? ' warn' : '');
  const h = document.createElement('h2');
  const p = document.createElement('p');
  if (err) {
    h.textContent = 'Zapis nije spremljen';
    p.textContent = err;
  } else {
    h.textContent = `${entry.type === 'IN' ? 'Dolazak' : 'Odlazak'} zabilježen u ${fmtT(entry.ts)}`;
    p.textContent = whereText(entry) + (entry.accuracy != null ? ` · točnost ±${entry.accuracy} m` : '');
  }
  card.append(h, p);
  if (retry) {
    const b = document.createElement('button');
    b.className = 'btn ghost act';
    b.type = 'button';
    b.textContent = retry.label;
    b.addEventListener('click', retry.fn);
    card.append(b);
  }
  box.append(card);
}

// ---------- lokacija ----------
function geoError(e) {
  const code = (e && (e.code || '')) + '';
  const msg = (e && e.message) || '';
  if (code.endsWith('0003') || /denied|permission/i.test(msg) || e?.code === 1)
    return { text: 'Aplikacija nema dopuštenje za lokaciju. Uključite ga u Postavke → Aplikacije → Radno vrijeme → Dopuštenja → Lokacija.', settings: true };
  if (code.endsWith('0007') || code.endsWith('0009') || code.endsWith('0017') || /disabled|not enabled/i.test(msg))
    return { text: 'Lokacija na mobitelu je isključena. Uključite je (povucite izbornik s vrha zaslona → Lokacija) i pokušajte ponovno.' };
  if (code.endsWith('0010') || /time ?out/i.test(msg) || e?.code === 3)
    return { text: 'Očitanje lokacije je predugo trajalo. Izađite bliže prozoru ili na otvoreno i pokušajte ponovno.' };
  return { text: 'Lokaciju nije moguće očitati. Provjerite je li lokacija uključena i pokušajte ponovno.' };
}

async function ensurePermission() {
  let st;
  try { st = await Geolocation.checkPermissions(); } catch { return true; } // web bez Permissions API
  if (st.location === 'granted') return true;
  try { st = await Geolocation.requestPermissions({ permissions: ['location'] }); } catch { /* nastavi */ }
  return st.location === 'granted' || st.coarseLocation === 'granted';
}

async function getPosition() {
  const ok = await ensurePermission();
  if (!ok) throw { code: 'OS-PLUG-GLOC-0003', message: 'denied' };
  // prvo precizno očitanje, a ako ne uspije – još jedan pokušaj s duljim čekanjem
  try {
    return await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  } catch (e) {
    const c = String(e?.code || '');
    if (c.endsWith('0010') || /time ?out/i.test(e?.message || '')) {
      $('gps').textContent = 'Još tražim GPS signal…';
      return await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 30000, maximumAge: 15000 });
    }
    throw e;
  }
}

// ---------- tokovi ----------
async function refresh() {
  me = await api('/api/me');
  render();
  return me;
}

async function start() {
  server = normalizeUrl((await store.get('server')) || BUILT_IN_SERVER);
  token = await store.get('token');
  if (!server) { show('vServer'); return; }
  $('srvShow').textContent = server.replace(/^https?:\/\//, '');
  $('bChangeSrv').hidden = !!BUILT_IN_SERVER && server === normalizeUrl(BUILT_IN_SERVER);
  if (!token) { show('vLogin'); return; }
  try {
    await refresh();
    show(me.consent ? 'vMain' : 'vConsent');
  } catch (e) {
    if (e.status === 401) { token = ''; await store.del('token'); show('vLogin'); return; }
    // bez veze: pokaži glavni ekran ako smo ga već imali, inače prijavu s porukom
    show('vLogin');
    $('loginErr').textContent = e.message;
  }
}

$('fServer').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('srvErr').textContent = '';
  const url = normalizeUrl($('srvUrl').value);
  $('srvBtn').disabled = true;
  const prev = server;
  server = url;
  try {
    const r = await api('/api/ping');
    if (r.app !== 'evidencija') throw new Error('Na toj adresi nije poslužitelj za evidenciju.');
    await store.set('server', url);
    token = ''; await store.del('token');
    await start();
  } catch (e) {
    server = prev;
    $('srvErr').textContent = e.offline ? 'Ne mogu se spojiti na tu adresu. Provjerite je li točna i imate li internet.' : e.message;
  } finally { $('srvBtn').disabled = false; }
});

$('bChangeSrv').addEventListener('click', () => {
  $('srvUrl').value = server;
  show('vServer');
});

$('fLogin').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('loginErr').textContent = '';
  $('loginBtn').disabled = true;
  try {
    const r = await api('/api/login', { code: $('code').value.trim(), pin: $('pin').value });
    if (!r.token) throw new Error('Poslužitelj je zastario – obavijestite administratora (potrebna je nova verzija server.js).');
    token = r.token;
    await store.set('token', token);
    $('pin').value = '';
    await start();
  } catch (e) {
    $('loginErr').textContent = e.message;
  } finally { $('loginBtn').disabled = false; }
});

$('bConsent').addEventListener('click', async () => {
  try {
    await api('/api/consent', {});
    await ensurePermission();
    await start();
  } catch (e) { alert(e.message); }
});

$('bLogout').addEventListener('click', async () => {
  try { await api('/api/logout', {}); } catch { /* svejedno odjavi lokalno */ }
  token = ''; me = null;
  await store.del('token');
  $('who').textContent = '';
  $('result').hidden = true;
  show('vLogin');
});

$('bNote').addEventListener('click', () => {
  $('note').hidden = !$('note').hidden;
  if (!$('note').hidden) $('note').focus();
});

async function punch() {
  if (busy || !me) return;
  const type = me.state === 'IN' ? 'OUT' : 'IN';
  busy = true; render();
  $('result').hidden = true;
  $('gps').textContent = 'Očitavam GPS lokaciju…';
  let body = { type, device_ts: new Date().toISOString(), note: $('note').value };
  try {
    try {
      const pos = await getPosition();
      body = { ...body, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      $('gps').textContent = `Lokacija očitana (±${Math.round(pos.coords.accuracy)} m). Spremam…`;
    } catch (e) {
      const g = geoError(e);
      if (me.requireLocation) { const err = new Error(g.text); err.geo = true; throw err; }
      $('gps').textContent = g.text + ' Spremam bez lokacije…';
    }
    const r = await api('/api/punch', body);
    $('note').value = ''; $('note').hidden = true;
    if (isNative) Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    showResult(r.entry);
    $('gps').textContent = '';
    await refresh();
  } catch (e) {
    $('gps').textContent = '';
    if (e.status === 401) { token = ''; await store.del('token'); show('vLogin'); $('loginErr').textContent = 'Prijava je istekla. Prijavite se ponovno.'; return; }
    showResult(null, e.message, (e.geo || e.offline) ? { label: 'Pokušaj ponovno', fn: punch } : null);
  } finally {
    busy = false;
    render();
  }
}
$('lever').addEventListener('click', punch);

// osvježavanje kad se aplikacija vrati u prvi plan i svake minute
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && me && token && !busy) refresh().catch(() => {});
});
setInterval(() => { if (me && token && !busy && !document.hidden) refresh().catch(() => {}); }, 60000);
setInterval(tick, 1000);
tick();
start();
