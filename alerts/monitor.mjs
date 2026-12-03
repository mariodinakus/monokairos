#!/usr/bin/env node
/* MONO Weather → Telegram alerts.
 * Runs in GitHub Actions every 15 minutes (see .github/workflows/telegram-alerts.yml). No dependencies (Node ≥ 20).
 *   • rain starting soon / rain that started unannounced
 *   • significant rain, temperature, wind, snow and storm forecast changes through the day after tomorrow
 *   • model changes (a model's new run moves its rain or temperature a lot)
 *   • heavy rain, gales, thunderstorms; official Meteoalarm warnings
 *   • morning summary, evening outlook for tomorrow
 *   • commands: /now /rain /tomorrow /models /help /start /stop
 * Secrets: TELEGRAM_BOT_TOKEN (required to send), TELEGRAM_CHAT_ID (optional; otherwise the first chat that sends /start).
 * Without a token it runs as a dry run and prints the messages it would send.
 */
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CFG = JSON.parse(await readFile(path.join(DIR, 'config.json'), 'utf8'));
const STATE_DIR = path.join(DIR, '.state'), STATE_FILE = path.join(STATE_DIR, 'state.json');
const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const FIXED = (process.env.TELEGRAM_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
const DRY = !TOKEN, TEST = process.env.FORCE_TEST === 'true';
const NOW = Number(process.env.MONO_NOW) || Date.now();
const TZ = CFG.timezone || 'Europe/Athens';
const H = 3600e3;
const fin = Number.isFinite;
const log = (...a) => console.log(...a);

/* ------------------------------------------------------------------ state */
let S = { v: 2, offset: 0, chats: [], sent: {}, base: {}, mbase: {}, day: {}, stopped: {} };
try { S = { ...S, ...JSON.parse(await readFile(STATE_FILE, 'utf8')) }; } catch { log('ℹ no previous state (first run)'); }
// v1 cached dry-run messages as delivered. Reset stale alert baselines when upgrading.
if (S.v !== 2) { S.v = 2; S.sent = {}; S.base = {}; S.mbase = {}; S.day = {}; }
S.stopped ||= {};
for (const [k, t] of Object.entries(S.sent)) if (NOW - t > 4 * 86400e3) delete S.sent[k];
const wasSent = (k, within = 1e15) => fin(S.sent[k]) && NOW - S.sent[k] < within;
const mark = k => (S.sent[k] = NOW);

/* ------------------------------------------------------------------ time & words */
const fmt = (t, o) => new Intl.DateTimeFormat('el-GR', { timeZone: TZ, ...o }).format(new Date(t));
const hm = t => fmt(t, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dkey = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const lhour = t => +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(t));
const TODAY = dkey(NOW), dayIdx = t => Math.round((Date.parse(dkey(t)) - Date.parse(TODAY)) / 86400e3);
const dayName = t => { const i = dayIdx(t); return i === 0 ? 'σήμερα' : i === 1 ? 'αύριο' : fmt(t, { weekday: 'long' }); };
const at = t => { const i = dayIdx(t); return i === 0 ? `σήμερα στις ${hm(t)}` : i === 1 ? `αύριο στις ${hm(t)}` : `την ${fmt(t, { weekday: 'long' })} στις ${hm(t)}`; };
const dayLabelKey = k => { const i = Math.round((Date.parse(k) - Date.parse(TODAY)) / 86400e3); return i === 0 ? 'Σήμερα' : i === 1 ? 'Αύριο' : cap(new Date(k + 'T12:00:00Z').toLocaleDateString('el-GR', { weekday: 'long', timeZone: 'UTC' })); };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const nf = d => new Intl.NumberFormat('el-GR', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false });
const num = (v, d = 0) => (fin(v) ? nf(d).format(v).replace(/^-0([,.]0+)?$/, '0') : '—');
const mm = v => (fin(v) ? (v < 0.05 ? '0' : num(v, v < 10 ? 1 : 0)) : '—');
const pct = p => (fin(p) ? `${Math.round(p * 100)}%` : '—');
const deg = t => (fin(t) ? `${num(Math.round(t))}°` : '—');
const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const mean = a => { const v = a.filter(fin); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
const BINS = [0.1, 0.5, 2, 5, 10, 30];
const level = v => { if (!fin(v) || v < 0.1) return 0; let k = 0; BINS.forEach((b, j) => { if (v >= b) k = j + 1; }); return Math.min(6, k); };
const WORD = ['ξηρά', 'ψιχάλα', 'ασθενής βροχή', 'μέτρια βροχή', 'ισχυρή βροχή', 'νεροποντή', 'καταρρακτώδης βροχή'];
const PLAIN = ['', 'λίγες σταγόνες, μόλις βρέχει το έδαφος', 'ελαφριά βροχή — μια ομπρέλα αρκεί', 'κανονική βροχή — χωρίς ομπρέλα βρέχεσαι γρήγορα', 'δυνατή βροχή — λιμνούλες και νερά στους δρόμους', 'πολύ δυνατή βροχή — νερά στους δρόμους, οδήγησε αργά', 'εξαιρετικά έντονη — μακριά από ρέματα και υπόγεια'];
const probWord = p => (p < 0.1 ? 'απίθανη' : p < 0.3 ? 'λίγο πιθανή' : p < 0.6 ? 'πιθανή' : 'σχεδόν σίγουρη');
const totalWord = v => (v < 1 ? 'ελάχιστη' : v < 5 ? 'λίγη βροχή' : v < 15 ? 'αξιόλογη βροχή' : v < 40 ? 'πολλή βροχή' : 'πάρα πολλή βροχή');
const dur = ms => { const h = Math.round(ms / H * 2) / 2; return h < 1 ? `${Math.round(ms / 60e3)}′` : `${num(h, h % 1 ? 1 : 0)} ${h === 1 ? 'ώρα' : 'ώρες'}`; };
const inTxt = ms => { const m = Math.max(0, Math.round(ms / 60e3 / 15) * 15), h = Math.floor(m / 60), r = m % 60; return h ? `${h} ${h === 1 ? 'ώρα' : 'ώρες'}${r ? ` και ${r}′` : ''}` : `${r}′`; };
const WMO = { 0: 'αίθριος', 1: 'κυρίως αίθριος', 2: 'λίγα σύννεφα', 3: 'συννεφιά', 45: 'ομίχλη', 48: 'παγωμένη ομίχλη', 51: 'ψιχάλα', 53: 'ψιχάλα', 55: 'πυκνή ψιχάλα', 61: 'ασθενής βροχή', 63: 'βροχή', 65: 'ισχυρή βροχή', 66: 'παγωμένη βροχή', 67: 'παγωμένη βροχή', 71: 'λίγο χιόνι', 73: 'χιόνι', 75: 'πυκνό χιόνι', 77: 'χιονόκοκκοι', 80: 'μπόρες', 81: 'μπόρες', 82: 'ισχυρές μπόρες', 85: 'χιονοπτώσεις', 86: 'ισχυρές χιονοπτώσεις', 95: 'καταιγίδα', 96: 'καταιγίδα με χαλάζι', 99: 'καταιγίδα με χαλάζι' };
const SEP = '┄┄┄┄┄┄┄┄┄┄┄┄';
const isSnow = code => (code >= 71 && code <= 77) || code === 85 || code === 86;
const icon = c => (c === 0 ? '☀️' : c <= 2 ? '🌤' : c === 3 ? '☁️' : c === 45 || c === 48 ? '🌫' : c <= 57 ? '🌦' : c <= 67 ? '🌧' : c <= 77 ? '❄️' : c <= 82 ? '🌦' : c <= 86 ? '🌨' : c >= 95 ? '⛈' : '🌡');

/* ------------------------------------------------------------------ network */
async function getJSON(url, tries = 3) {
  let last;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'MONO-Weather-alerts (github.com/mariodinakus/monokairos)' } });
      const body = await r.json().catch(() => null);
      if (r.ok && body && !body.error) return body;
      last = new Error(body?.reason || `HTTP ${r.status}`);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { last = e; }
    if (k + 1 < tries) await new Promise(res => setTimeout(res, 2000 * 3 ** k));
  }
  throw last;
}
const qs = o => new URLSearchParams(o).toString();
const OM = 'https://api.open-meteo.com/v1/forecast';
async function getForecast(params, valid) {
  const query = qs(params);
  const sources = [
    ['Open-Meteo', OM],
    ['MONO proxy', new URL('/proxy/mono-forecast', CFG.site).href]
  ];
  const failures = [];
  for (const [source, url] of sources) {
    try {
      const forecast = await getJSON(`${url}?${query}`, 1);
      if (!valid(forecast)) throw new Error('incomplete forecast data');
      if (failures.length) log(`ℹ using ${source} after ${failures.join('; ')}`);
      return forecast;
    } catch (e) {
      const reason = e.cause?.code || e.message;
      failures.push(`${source}: ${reason}`);
    }
  }
  throw new Error(failures.join('; '));
}

async function loadLocation(L) {
  const base = { latitude: L.lat, longitude: L.lon, timezone: TZ, timeformat: 'unixtime', forecast_days: 4 };
  const main = await getForecast({
    ...base,
    current: 'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m',
    hourly: 'precipitation,precipitation_probability,temperature_2m,weather_code,wind_gusts_10m',
    minutely_15: 'precipitation',
    forecast_minutely_15: 96,
    past_minutely_15: 4
  }, d => d.hourly?.time?.length >= 24 && d.hourly.precipitation?.length === d.hourly.time.length);
  const far = loadFar(L).catch(e => { log('⚠ outlook:', e.message); return null; });
  const ids = CFG.models.map(m => m[0]);
  const models = {};
  const take = (d, id, suffix) => { const h = d.hourly; const P = h[`precipitation${suffix}`], T = h[`temperature_2m${suffix}`], G = h[`wind_gusts_10m${suffix}`]; if (!P || P.filter(fin).length < 24) return; models[id] = { t: h.time.map(x => x * 1000), P, T, G }; };
  const warningFeed = L.meteoalarm
    ? getJSON(`https://feeds.meteoalarm.org/api/v1/warnings/feeds-${L.meteoalarm}`, 1)
      .then(d => parseWarnings(d, L))
      .catch(e => { log('⚠ meteoalarm:', e.message); return []; })
    : [];
  const hourly = 'precipitation,temperature_2m,wind_gusts_10m';
  try {
    const d = await getForecast({ ...base, models: ids.join(','), hourly }, d => d.hourly?.time?.length >= 24);
    for (const id of ids) take(d, id, `_${id}`);
  } catch (e) {
    log('⚠ multi-model request failed, falling back per model:', e.message);
    await Promise.all(ids.map(async id => { try { take(await getJSON(`${OM}?${qs({ ...base, models: id, hourly })}`, 1), id, ''); } catch {} }));
  }
  const A = analyse(L, main, models, await warningFeed);
  A.far = await far;
  return A;
}
function parseWarnings(d, L) {
  const out = [], areas = (L.warnAreas || []).map(a => a.toLowerCase());
  for (const w of d.warnings || []) {
    const infos = w.alert?.info || []; if (!infos.length) continue;
    const info = infos.find(i => (i.language || '').toLowerCase().startsWith('el')) || infos.find(i => (i.language || '').startsWith('en')) || infos[0];
    const exp = Date.parse(info.expires), on = Date.parse(info.onset || info.effective);
    if (fin(exp) && exp < NOW) continue;
    const lv = (info.parameter || []).find(p => p.valueName === 'awareness_level')?.value || '';
    const color = /red/i.test(lv) ? 'red' : /orange/i.test(lv) ? 'orange' : /yellow/i.test(lv) ? 'yellow' : null;
    if (!color) continue;
    const allAreas = infos.flatMap(i => (i.area || []).map(a => a.areaDesc)).filter(Boolean);
    const local = !areas.length || allAreas.some(a => areas.some(x => a.toLowerCase().includes(x) || x.includes(a.toLowerCase())));
    if (!local) continue;
    out.push({ id: w.alert?.identifier || `${info.event}|${on}`, event: info.event || info.headline, desc: info.description, on, exp, color, areas: [...new Set((info.area || []).map(a => a.areaDesc))] });
  }
  return out;
}

/* ------------------------------------------------------------------ analysis (same rules as the site's rain page) */
function analyse(L, W, models, warnings) {
  const times = W.hourly.time.map(x => x * 1000), N = times.length, ids = Object.keys(models);
  const idxOf = new Map(times.map((t, i) => [t, i]));
  const mv = {}; for (const id of ids) { const m = models[id], a = { P: Array(N).fill(null), T: Array(N).fill(null), G: Array(N).fill(null) }; m.t.forEach((t, j) => { const i = idxOf.get(t); if (i !== undefined) { a.P[i] = m.P[j]; a.T[i] = m.T?.[j]; a.G[i] = m.G?.[j]; } }); mv[id] = a; }
  const rows = times.map((t, i) => {
    const ps = ids.map(id => mv[id].P[i]).filter(fin);
    const frac = ps.length ? ps.filter(x => x >= 0.2).length / ps.length : null;
    const bm = fin(W.hourly.precipitation_probability?.[i]) ? W.hourly.precipitation_probability[i] / 100 : null;
    const pop = fin(frac) && fin(bm) ? 0.5 * frac + 0.5 * bm : fin(frac) ? frac : bm ?? 0;
    const amount = ps.length ? mean(ps) : W.hourly.precipitation?.[i] ?? 0;
    const sorted = [...ps].sort((a, b) => a - b), hi = sorted.length ? sorted[Math.floor(0.9 * (sorted.length - 1))] : null;
    const rate = amount > 0 ? Math.min(amount / Math.max(pop, 0.2), fin(hi) && hi > amount ? hi : Infinity) : 0;
    return { t, i, pop, amount, rate, temp: mean(ids.map(id => mv[id].T[i])) ?? W.hourly.temperature_2m?.[i], gust: W.hourly.wind_gusts_10m?.[i], code: W.hourly.weather_code?.[i] };
  });
  // hourly values at t cover [t − 1 h, t]
  const wet = r => r.pop >= 0.4 || (r.pop >= 0.25 && r.amount >= 0.3);
  const fut = rows.filter(r => r.t > NOW);
  const eps = []; let cur = null;
  for (const r of fut.slice(0, 72)) { if (!wet(r)) continue; if (cur && r.i - cur.i1 <= 3) cur.i1 = r.i; else { cur = { i0: r.i, i1: r.i }; eps.push(cur); } }
  const M15 = W.minutely_15 ? { t: W.minutely_15.time.map(x => x * 1000), p: W.minutely_15.precipitation } : null;
  const episodes = eps.map(({ i0, i1 }) => {
    const span = rows.slice(i0, i1 + 1);
    let start = rows[i0].t - H, end = rows[i1].t, refined = false;
    if (M15 && start < M15.t.at(-1)) {
      const sl = M15.t.map((t, j) => ({ t, p: M15.p[j] })).filter(o => o.t > start - H && o.t <= end + H && (o.p ?? 0) >= 0.05);
      if (sl.length) { const s = sl[0].t - 15 * 60e3, e = sl.at(-1).t; if (Math.abs(s - start) <= 90 * 60e3) { start = s; refined = true; } if (end <= M15.t.at(-1) && Math.abs(e - end) <= 90 * 60e3) end = e; }
    }
    const peak = span.reduce((a, r) => (r.rate > a.rate ? r : a), span[0]);
    const per = ids.map(id => span.reduce((a, r) => a + (mv[id].P[r.i] ?? 0), 0)).sort((a, b) => a - b);
    return { start, end, refined, pmax: Math.max(...span.map(r => r.pop)), mm: span.reduce((a, r) => a + r.amount, 0), peak, lo: per[Math.floor(0.1 * (per.length - 1))], hi: per[Math.ceil(0.9 * (per.length - 1))],
      storm: span.some(r => r.code >= 95), nModels: ids.length, agree: ids.filter(id => span.reduce((a, r) => a + (mv[id].P[r.i] ?? 0), 0) >= 0.5).length };
  }).filter(e => e.end > NOW);
  // days
  const days = {};
  for (const r of rows) { const k = dkey(r.t - H); (days[k] ||= []).push(r); }
  const dayStats = {}, modelDays = {};
  for (const [k, rs] of Object.entries(days)) {
    if (k < TODAY || rs.length < 20) continue;
    const perModel = {};
    for (const id of ids) { const P = rs.map(r => mv[id].P[r.i]), T = rs.map(r => mv[id].T[r.i]); if (P.filter(fin).length >= 20) perModel[id] = { mm: P.filter(fin).reduce((a, b) => a + b, 0), tmax: Math.max(...T.filter(fin)) }; }
    const pm = Object.values(perModel);
    const wetFrac = pm.length ? pm.filter(m => m.mm >= 1).length / pm.length : null;
    dayStats[k] = { mm: rs.reduce((a, r) => a + r.amount, 0), prob: mean([Math.max(...rs.map(r => r.pop)), wetFrac]), tmax: Math.max(...rs.map(r => r.temp).filter(fin)), tmin: Math.min(...rs.map(r => r.temp).filter(fin)),
      gust: Math.max(0, ...rs.map(r => r.gust).filter(fin)), storm: rs.some(r => r.code >= 95), snow: rs.some(r => isSnow(r.code)), wetModels: pm.filter(m => m.mm >= 1).length, nModels: pm.length };
    if (k === TODAY) { const fr = rs.filter(r => r.t > NOW); dayStats[k].rest = fr.length ? { mm: fr.reduce((a, r) => a + r.amount, 0), prob: Math.max(0, ...fr.map(r => r.pop)), gust: Math.max(0, ...fr.map(r => r.gust).filter(fin)), storm: fr.some(r => r.code >= 95) } : { mm: 0, prob: 0, gust: 0, storm: false }; }
    modelDays[k] = perModel;
  }
  let nowRate = null;
  if (M15) { const j = M15.t.findIndex(t => t > NOW); const v = [M15.p[j - 1], M15.p[j]].filter(fin); if (v.length) nowRate = Math.max(...v) * 4; }
  return { L, key: L.name, rows, fut, episodes, dayStats, modelDays, ids, current: W.current, nowRate, warnings };
}

/* ------------------------------------------------------------------ message builders */
const link = (A, page = 'rain') => `<a href="${CFG.site}/#${page}">Άνοιγμα στο MONO</a>`;
function episodeLines(e) {
  const lv = level(e.peak.rate);
  return [
    `🕐 <b>${at(e.start)} → ${at(e.end)}</b> · ${dur(e.end - e.start)}`,
    `💧 <b>~${mm(e.mm)} mm</b>${e.hi - e.lo >= 0.5 ? ` (${mm(e.lo)}–${mm(e.hi)})` : ''} · ${totalWord(e.mm)}`,
    `🎯 Πιθανότητα <b>${pct(e.pmax)}</b> · ${probWord(e.pmax)}`,
    `📈 Αιχμή ~${hm(e.peak.t - 1800e3)}: <b>${WORD[lv]}</b>, ~${mm(e.peak.rate)} mm/ώρα${PLAIN[lv] ? `\n      <i>${PLAIN[lv]}</i>` : ''}`,
    `${e.storm ? '⚡ <b>Πιθανές καταιγίδες</b>\n' : ''}🤝 Συμφωνούν ${e.agree}/${e.nModels} μοντέλα`
  ];
}
function statusText(A) {
  const c = A.current || {}, e0 = A.episodes[0], lines = [`📍 <b>${esc(A.L.name)}</b> · ${hm(NOW)}`, SEP];
  lines.push(`${icon(c.weather_code)} <b>${deg(c.temperature_2m)}</b> · ${WMO[c.weather_code] || '—'}`);
  lines.push(`💨 ${num(c.wind_speed_10m)} km/h · ριπές ${num(c.wind_gusts_10m)}`, '');
  if (fin(A.nowRate) && A.nowRate >= 0.2) lines.push(`🌧 <b>Βρέχει τώρα</b> · ${WORD[level(A.nowRate)]} (~${mm(A.nowRate)} mm/ώρα)${e0 && e0.start <= NOW ? `\n⏱ Σταματά περίπου ${at(e0.end)}` : ''}`);
  else if (e0 && e0.start - NOW <= 24 * H) lines.push(`☂ <b>Βροχή σε ${inTxt(e0.start - NOW)}</b> (${at(e0.start)} → ${at(e0.end)})\n💧 ~${mm(e0.mm)} mm · 🎯 ${pct(e0.pmax)}`);
  else if (e0) lines.push(`☀️ Χωρίς βροχή τις επόμενες 24 ώρες\n🔜 Η επόμενη φαίνεται ${at(e0.start)}`);
  else lines.push('☀️ Χωρίς βροχή τις επόμενες 3 ημέρες');
  return lines.join('\n');
}
function dayText(A, k) {
  const D = A.dayStats[k]; if (!D) return `<b>${dayLabelKey(k)}</b>: —`;
  const d = D.rest ? { ...D, ...D.rest } : D, label = D.rest ? `${dayLabelKey(k)} (από τώρα)` : dayLabelKey(k);
  const rain = d.mm >= 0.5 || d.prob >= 0.4 ? `🌧 ${pct(d.prob)} · ~${mm(d.mm)} mm${D.rest ? '' : ` · ${d.wetModels}/${d.nModels} μοντέλα`}` : '☀️ χωρίς ουσιαστική βροχή';
  const extra = [d.gust >= 50 ? `💨 ριπές ${num(d.gust)} km/h` : '', d.storm ? '⚡ καταιγίδες' : ''].filter(Boolean);
  return `📅 <b>${label}</b>\n      🌡 ${deg(D.tmin)} → ${deg(D.tmax)}\n      ${rain}${extra.length ? `\n      ${extra.join(' · ')}` : ''}`;
}
function rainText(A) {
  if (!A.episodes.length) return `☀ <b>${esc(A.L.name)}</b>: καμία βροχή στις επόμενες 72 ώρες.\n${link(A)}`;
  return [`🌧 <b>${esc(A.L.name)} — βροχή επόμενες 72 ώρες</b>`, ...A.episodes.slice(0, 4).map((e, i) => `\n<b>${i + 1}.</b> ${episodeLines(e).join('\n')}`), '', link(A)].join('\n');
}
function modelsText(A) {
  const ks = Object.keys(A.modelDays).slice(0, 3);
  const name = Object.fromEntries(CFG.models);
  const lines = [`🧭 <b>${esc(A.L.name)} — τι λέει κάθε μοντέλο</b> (βροχή mm / μέγιστη)`];
  lines.push(`<code>${'μοντέλο'.padEnd(13)}${ks.map(k => dayLabelKey(k).slice(0, 6).padStart(11)).join('')}</code>`);
  for (const id of A.ids) lines.push(`<code>${(name[id] || id).slice(0, 12).padEnd(13)}${ks.map(k => { const m = A.modelDays[k]?.[id]; return (m ? `${mm(m.mm)}/${deg(m.tmax)}` : '—').padStart(11); }).join('')}</code>`);
  lines.push('', ...ks.flatMap(k => [dayText(A, k), '']), '', link(A, 'models'));
  return lines.join('\n');
}

/* ------------------------------------------------------------------ long-range outlook */
async function loadFar(L) {
  const O = CFG.outlook; if (!O) return null;
  const d = await getForecast({
    latitude: L.lat, longitude: L.lon, timezone: TZ, forecast_days: O.days,
    models: O.models.join(','), daily: 'precipitation_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max'
  }, d => d.daily?.time?.length >= O.startDay + 1);
  const D = d.daily, out = {};
  const avg = (name, i) => { const v = O.models.map(m => D[`${name}_${m}`]?.[i] ?? (O.models.length === 1 ? D[name]?.[i] : null)).filter(fin); return v.length ? { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v), n: v.length } : null; };
  (D.time || []).forEach((k, i) => {
    const mmv = avg('precipitation_sum', i), hi = avg('temperature_2m_max', i), lo = avg('temperature_2m_min', i), g = avg('wind_gusts_10m_max', i);
    if (mmv && hi && lo) out[k] = { mm: mmv.mean, mmMin: mmv.min, hi: hi.mean, lo: lo.mean, gust: g ? g.max : 0 };
  });
  return out;
}
function farRules(A) {
  const O = CFG.outlook, far = A.far; if (!O || !far) return [];
  const out = [], key = A.key, base = ((S.far ||= {})[key] ||= {});
  for (const k of Object.keys(base)) if (k < TODAY) delete base[k];
  const first = Date.parse(TODAY) + O.startDay * 86400e3;
  const keys = Object.keys(far).filter(k => Date.parse(k) >= first).sort();
  const events = [], changes = [], updatedDays = [];
  for (const k of keys) {
    const d = far[k], lbl = `${dayLabelKey(k)} ${k.slice(8)}/${k.slice(5, 7)}`;
    const ev = [];
    if (d.mm >= O.heavyMm && d.mmMin >= O.heavyMm / 2) ev.push(`🌊 πολλή βροχή ~${mm(d.mm)} mm`);
    if (d.gust >= O.gust) ev.push(`💨 ριπές έως ${num(d.gust)} km/h`);
    if (d.lo <= O.frostTmin) ev.push(`🥶 παγετός ${deg(d.lo)}`);
    if (d.hi >= O.heatTmax) ev.push(`🔥 καύσωνας ${deg(d.hi)}`);
    if (ev.length && !wasSent(`far:${key}:${k}:${ev.length}:${ev[0].slice(0, 2)}`)) events.push({ k, tag: `far:${key}:${k}:${ev.length}:${ev[0].slice(0, 2)}`, text: `• <b>${lbl}</b>: ${ev.join(' · ')}` });
    const b = base[k];
    if (!b) { base[k] = { mm: d.mm, hi: d.hi, lo: d.lo }; continue; }
    const p = [];
    if (Math.abs(d.mm - b.mm) >= O.mmDelta && Math.abs(d.mm - b.mm) >= 0.5 * Math.max(d.mm, b.mm)) p.push(`βροχή <b>~${mm(d.mm)} mm</b> (ήταν ${mm(b.mm)})`);
    if (Math.abs(d.hi - b.hi) >= O.tempDelta) p.push(`μέγιστη <b>${deg(d.hi)}</b> (ήταν ${deg(b.hi)})`);
    if (Math.abs(d.lo - b.lo) >= O.tempDelta) p.push(`ελάχιστη <b>${deg(d.lo)}</b> (ήταν ${deg(b.lo)})`);
    if (p.length) {
      changes.push(`• <b>${lbl}</b>: ${p.join(' · ')}`);
      updatedDays.push(k);
    }
  }
  const note = '<i>Οι προβλέψεις σε βάθος χρόνου αλλάζουν συχνά — ενημερωτικά.</i>';
  if (events.length) out.push({ tag: events[0].tag, extra: events.map(e => e.tag), loud: true, text: [`🔭 <b>${esc(A.L.name)}: έντονο φαινόμενο στον ορίζοντα</b>`, SEP, ...events.map(e => e.text), '', note, link(A, 'now')].join('\n') });
  if (changes.length && !wasSent(`farchg:${key}`, O.cooldownHours * H)) {
    out.push({
      tag: `farchg:${key}`,
      onDelivered: () => {
        for (const k of updatedDays) base[k] = { mm: far[k].mm, hi: far[k].hi, lo: far[k].lo };
      },
      text: [`🔭 <b>${esc(A.L.name)}: άλλαξε η πρόγνωση σε βάθος χρόνου</b>`, SEP, ...changes, '', note, link(A, 'now')].join('\n')
    });
  }
  return out;
}

/* ------------------------------------------------------------------ alert rules */
function rules(A) {
  const out = [], key = A.key, C = CFG.changes, R = CFG.rain;
  // 1. rain soon / rain started
  const e0 = A.episodes[0];
  if (e0 && e0.pmax >= R.minProb && e0.mm >= R.minMm) {
    const tag = `rain:${key}:${Math.round(e0.start / (3 * H))}`, tag2 = `rain:${key}:${Math.round(e0.start / (3 * H)) - 1}`, tag3 = `rain:${key}:${Math.round(e0.start / (3 * H)) + 1}`;
    const seen = wasSent(tag) || wasSent(tag2) || wasSent(tag3);
    if (!seen && e0.start - NOW <= R.soonHours * H && e0.start - NOW > -45 * 60e3) {
      out.push({ tag, text: [`🌧 <b>${esc(A.L.name)}: βροχή σε ${inTxt(e0.start - NOW)}</b>`, ...episodeLines(e0), '☂ Πάρε ομπρέλα.', link(A)].join('\n') });
    } else if (!seen && fin(A.nowRate) && A.nowRate >= 0.3 && e0.start <= NOW + 30 * 60e3) {
      out.push({ tag, text: [`🌧 <b>${esc(A.L.name)}: ξεκίνησε βροχή</b> (${WORD[level(A.nowRate)]})`, ...episodeLines(e0), link(A)].join('\n') });
    }
  } else if (fin(A.nowRate) && A.nowRate >= 0.5 && !wasSent(`surprise:${key}`, 3 * H)) {
    out.push({ tag: `surprise:${key}`, text: `🌦 <b>${esc(A.L.name)}: βρέχει απρόσμενα</b> — ${WORD[level(A.nowRate)]} (~${mm(A.nowRate)} mm/ώρα). Τα μοντέλα δεν έδιναν σημαντική βροχή.\n${link(A)}` });
  }
  // 2. forecast changes + model changes (baseline = what was last reported)
  const base = (S.base[key] ||= {}), mbase = (S.mbase[key] ||= {});
  for (const k of Object.keys(base)) if (k < TODAY) delete base[k];
  for (const k of Object.keys(mbase)) if (k < TODAY) delete mbase[k];
  const name = Object.fromEntries(CFG.models), changes = [], mchanges = [], updates = [];
  const delta = (a, b, limit) => fin(a) && fin(b) && Math.abs(a - b) >= limit;
  for (const k of Object.keys(A.dayStats).slice(0, 3)) {
    const d = A.dayStats[k], b = base[k];
    const rain = A.episodes.find(e => dkey(e.start) === k && e.mm >= R.minMm && e.pmax >= R.minProb);
    const snapshot = { mm: d.mm, prob: d.prob, tmax: d.tmax, tmin: d.tmin, gust: d.gust, storm: d.storm, snow: d.snow, rainStart: rain?.start ?? null };
    if (!b) { base[k] = snapshot; }
    else {
      // Older caches only have total rain, rain probability and maximum temperature.
      for (const [field, value] of Object.entries(snapshot)) {
        if (!(field in b)) b[field] = value;
      }
      const parts = [];
      if (delta(d.mm, b.mm, C.dayMmDelta) && (delta(d.mm, b.mm, 0.5 * Math.max(b.mm, d.mm)) || (d.mm >= CFG.severe.dayMm) !== (b.mm >= CFG.severe.dayMm))) parts.push(`βροχή <b>${mm(d.mm)} mm</b> (ήταν ${mm(b.mm)})`);
      if (delta(d.prob, b.prob, C.dayProbDelta) && (d.prob >= 0.5) !== (b.prob >= 0.5)) parts.push(`πιθανότητα βροχής <b>${pct(d.prob)}</b> (ήταν ${pct(b.prob)})`);
      if (delta(d.tmax, b.tmax, C.tempDelta)) parts.push(`μέγιστη <b>${deg(d.tmax)}</b> (ήταν ${deg(b.tmax)})`);
      if (delta(d.tmin, b.tmin, C.tempDelta)) parts.push(`ελάχιστη <b>${deg(d.tmin)}</b> (ήταν ${deg(b.tmin)})`);
      if (delta(d.gust, b.gust, C.gustDelta) && Math.max(d.gust, b.gust) >= 50) parts.push(`ριπές <b>${num(d.gust)} km/h</b> (ήταν ${num(b.gust)})`);
      if (d.storm !== b.storm) parts.push(d.storm ? 'προστέθηκε πιθανότητα καταιγίδας' : 'οι καταιγίδες αφαιρέθηκαν από την πρόγνωση');
      if (d.snow !== b.snow) parts.push(d.snow ? 'προστέθηκε πιθανότητα χιονιού' : 'το χιόνι αφαιρέθηκε από την πρόγνωση');
      if (b.rainStart > NOW && delta(snapshot.rainStart, b.rainStart, C.rainStartDeltaHours * H)) parts.push(`έναρξη βροχής <b>${hm(snapshot.rainStart)}</b> (ήταν ${hm(b.rainStart)})`);
      if (b.rainStart > NOW + H && !rain) parts.push(`η βροχή γύρω στις <b>${hm(b.rainStart)}</b> δεν προβλέπεται πλέον με την ίδια πιθανότητα`);
      if (parts.length) {
        changes.push(`• ${dayLabelKey(k)}: ${parts.join(', ')}`);
        updates.push(() => { base[k] = snapshot; });
      } else if (b.rainStart <= NOW) {
        b.rainStart = snapshot.rainStart;
      }
    }
    const mb = (mbase[k] ||= {}), dayM = [];
    for (const [id, m] of Object.entries(A.modelDays[k] || {})) {
      const o = mb[id];
      if (!o) { mb[id] = { ...m }; continue; }
      const p = [];
      if (delta(m.mm, o.mm, C.modelMmDelta)) p.push(`${mm(o.mm)}→<b>${mm(m.mm)} mm</b>`);
      if (delta(m.tmax, o.tmax, C.modelTempDelta)) p.push(`${deg(o.tmax)}→<b>${deg(m.tmax)}</b>`);
      if (p.length) {
        dayM.push({
          w: Math.abs(m.mm - o.mm) + Math.abs(m.tmax - o.tmax),
          t: `${esc(name[id] || id)} ${p.join(', ')}`,
          onDelivered: () => { mb[id] = { ...m }; }
        });
      }
    }
    if (dayM.length) {
      dayM.sort((a, b) => b.w - a.w);
      mchanges.push(`• ${dayLabelKey(k)}: ${dayM.slice(0, 4).map(x => x.t).join(' · ')}${dayM.length > 4 ? ` (+${dayM.length - 4} ακόμη)` : ''}`);
      updates.push(...dayM.map(m => m.onDelivered));
    }
  }
  if ((changes.length || mchanges.length) && !wasSent(`chg:${key}`, C.cooldownHours * H)) {
    const ks = Object.keys(A.dayStats).slice(0, 3);
    out.push({ tag: `chg:${key}`, onDelivered: () => updates.forEach(update => update()), text: [
      changes.length ? `🔄 <b>${esc(A.L.name)}: άλλαξε η πρόγνωση</b>` : `🧭 <b>${esc(A.L.name)}: νέα τρεξίματα μοντέλων</b>`,
      ...changes, ...(mchanges.length ? [changes.length ? '\n<b>Μοντέλα που άλλαξαν:</b>' : '', ...mchanges].filter(Boolean) : []),
      '', ...ks.flatMap(k => [dayText(A, k), '']), '', link(A)].join('\n') });
  }
  // 3. severe weather (next 2 days)
  for (const k of Object.keys(A.dayStats).slice(0, 2)) {
    const d = A.dayStats[k];
    if (d.mm >= CFG.severe.dayMm && !wasSent(`heavy:${key}:${k}`)) out.push({ tag: `heavy:${key}:${k}`, loud: true, text: `🌊 <b>${esc(A.L.name)}: πολλή βροχή ${dayLabelKey(k).toLowerCase()}</b>\n~${mm(d.mm)} mm (${d.wetModels}/${d.nModels} μοντέλα δίνουν βροχή) — ${totalWord(d.mm)}. Πρόσεχε σε υπόγεια, ρέματα και χαμηλά σημεία.\n${link(A)}` });
    if (d.gust >= CFG.severe.gust && !wasSent(`gust:${key}:${k}`)) out.push({ tag: `gust:${key}:${k}`, loud: true, text: `💨 <b>${esc(A.L.name)}: θυελλώδεις ριπές ${dayLabelKey(k).toLowerCase()}</b>\nΡιπές έως ${num(d.gust)} km/h. Μάζεψε ό,τι μπορεί να πετάξει από μπαλκόνια.\n${link(A, 'phen')}` });
    if (d.storm && !wasSent(`storm:${key}:${k}`)) out.push({ tag: `storm:${key}:${k}`, text: `⚡ <b>${esc(A.L.name)}: πιθανές καταιγίδες ${dayLabelKey(k).toLowerCase()}</b>\n${dayText(A, k)}\n${link(A, 'phen')}` });
  }
  // 4. official warnings
  const COLOR = { yellow: '🟡 Κίτρινη', orange: '🟠 Πορτοκαλί', red: '🔴 Κόκκινη' };
  for (const w of A.warnings) {
    const tag = `warn:${w.id}`; if (wasSent(tag)) continue;
    out.push({ tag, loud: w.color !== 'yellow', text: `⚠️ <b>${COLOR[w.color]} προειδοποίηση: ${esc(w.event)}</b>\n${esc(w.areas.slice(0, 4).join(', '))}\nΑπό ${at(w.on)} έως ${at(w.exp)}${w.desc ? `\n${esc(String(w.desc).slice(0, 300))}` : ''}\n(Meteoalarm / ΕΜΥ)` });
  }
  // 5. morning summary + evening outlook
  const hr = lhour(NOW), dayTag = TODAY;
  if (hr >= CFG.dailySummaryHour && hr < CFG.dailySummaryEndHour && S.day[`am:${key}`] !== dayTag) {
    out.push({ tag: `am:${key}:${dayTag}`, card: true, caption: `☀️ <b>Καλημέρα! ${esc(A.L.name)}</b>`, text: [`☀️ <b>Καλημέρα! ${esc(A.L.name)}</b>`, statusText(A).split('\n').slice(1).join('\n'), '', ...Object.keys(A.dayStats).slice(0, 2).flatMap(k => [dayText(A, k), '']), '', link(A, 'now')].join('\n') });
  }
  if (hr >= CFG.eveningOutlookHour && hr < CFG.eveningOutlookHour + 2 && S.day[`pm:${key}`] !== dayTag) {
    const k = Object.keys(A.dayStats)[1];
    if (k) out.push({ tag: `pm:${key}:${dayTag}`, text: [`🌙 <b>${esc(A.L.name)} — αύριο</b>`, dayText(A, k), ...A.episodes.filter(e => dkey(e.start) === k || dkey(e.end) === k).slice(0, 2).map(e => `🌧 ${at(e.start)} → ${at(e.end)} · ~${mm(e.mm)} mm · ${pct(e.pmax)}`), link(A, 'now')].join('\n') });
  }
  out.push(...farRules(A));
  return out;
}

/* ------------------------------------------------------------------ Telegram */
async function tg(method, body) {
  if (DRY) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) log(`⚠ telegram ${method}: ${j.description || r.status}`);
    return j;
  } catch (e) {
    log(`⚠ telegram ${method}: network request failed (${e.name})`);
    return null;
  }
}
const quiet = () => { const [a, b] = CFG.quietHours || []; const h = lhour(NOW); return fin(a) && fin(b) && (a > b ? h >= a || h < b : h >= a && h < b); };
const outbox = [];
async function send(chat, text, opts = {}) {
  if (DRY) { outbox.push(text); return false; }
  // The trailing "Άνοιγμα στο MONO" link becomes a tappable button under the message.
  const m = text.match(/\n*<a href="([^"]+)">([^<]+)<\/a>\s*$/);
  const body = m ? text.slice(0, m.index) : text;
  const reply_markup = m ? { inline_keyboard: [[{ text: `🔗 ${m[2]}`, url: m[1] }]] } : undefined;
  const response = await tg('sendMessage', { chat_id: chat, text: body, parse_mode: 'HTML', disable_web_page_preview: true, disable_notification: !!opts.silent, reply_markup });
  if (response?.ok) { outbox.push(text); return true; }
  return false;
}
/* ------------------------------------------------------------------ weather card (image) */
const kindOf = c => (c === 0 ? 'sun' : c <= 2 ? 'part' : c === 3 ? 'cloud' : c === 45 || c === 48 ? 'fog' : c >= 95 ? 'storm' : isSnow(c) ? 'snow' : c >= 51 ? 'rain' : 'cloud');
function cardView(A) {
  const c = A.current || {}, e0 = A.episodes[0], hr = lhour(NOW);
  let status;
  if (fin(A.nowRate) && A.nowRate >= 0.2) status = { title: 'Βρέχει τώρα', sub: `${WORD[level(A.nowRate)]} · ~${mm(A.nowRate)} mm/ώρα${e0 && e0.start <= NOW ? ` · σταματά ${hm(e0.end)}` : ''}` };
  else if (e0 && e0.start - NOW <= 24 * H) status = { title: `Βροχή σε ${inTxt(e0.start - NOW)}`, sub: `${hm(e0.start)}–${hm(e0.end)} · ~${mm(e0.mm)} mm · ${pct(e0.pmax)}` };
  else if (e0) status = { title: 'Χωρίς βροχή 24 ώρες', sub: `η επόμενη ${at(e0.start)}` };
  else status = { title: 'Χωρίς βροχή', sub: 'τις επόμενες 3 ημέρες' };
  const days = Object.keys(A.dayStats).slice(0, 3).map(k => {
    const D = A.dayStats[k], wet = D.mm >= 0.5 || D.prob >= 0.4;
    return { label: dayLabelKey(k), hi: deg(D.tmax), lo: deg(D.tmin), kind: D.storm ? 'storm' : wet ? 'rain' : 'sun', rain: wet ? `${pct(D.prob)} · ~${mm(D.mm)} mm` : 'χωρίς βροχή' };
  });
  return { place: A.L.name, time: hm(NOW), temp: deg(c.temperature_2m), cond: WMO[c.weather_code] || '', kind: kindOf(c.weather_code), night: hr < 7 || hr >= 19, wind: num(c.wind_speed_10m), gust: num(c.wind_gusts_10m), status, days };
}
let renderCard = null;
async function sendCard(chat, A, caption, opts = {}) {
  if (DRY) return false;
  try {
    renderCard ||= (await import('./card.mjs')).renderCard;
    const png = await renderCard(cardView(A));
    const form = new FormData();
    form.append('chat_id', String(chat));
    form.append('photo', new Blob([png], { type: 'image/png' }), 'mono.png');
    if (caption) { form.append('caption', caption); form.append('parse_mode', 'HTML'); }
    if (opts.silent) form.append('disable_notification', 'true');
    form.append('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: '🔗 Άνοιγμα στο MONO', url: `${CFG.site}/#${opts.page || 'now'}` }]] }));
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) { log(`⚠ telegram sendPhoto: ${j.description || r.status}`); return false; }
    outbox.push(`[κάρτα καιρού] ${caption || ''}`); return true;
  } catch (e) { log(`⚠ weather card unavailable (${e.message}); sending text`); return false; }
}
const chats = () => (FIXED.length ? FIXED : S.chats).filter(id => !S.stopped[String(id)]);
const allowed = id => (FIXED.length ? FIXED.includes(String(id)) : S.chats.includes(String(id)) || CFG.allowNewSubscribers || !S.chats.length);
const HELP = ['<b>MONO Weather</b> — ειδοποιήσεις για βροχή, αλλαγές πρόγνωσης και μοντέλων, προειδοποιήσεις.', '', '/now — καιρός τώρα και επόμενη βροχή', '/rain — βροχή επόμενες 72 ώρες', '/tomorrow — αύριο', '/models — τι λέει κάθε μοντέλο', '/stop — σταμάτα τις ειδοποιήσεις', '', 'Οι απαντήσεις έρχονται στον επόμενο έλεγχο (κάθε ~15 λεπτά).'].join('\n');

/* ------------------------------------------------------------------ main */
const results = [];
for (const L of CFG.locations) {
  try { results.push(await loadLocation(L)); log(`✓ ${L.name}: ${Object.keys(results.at(-1).modelDays[TODAY] || {}).length} models, ${results.at(-1).episodes.length} rain episodes, ${results.at(-1).warnings.length} warnings`); }
  catch (e) { log(`✗ ${L.name}: ${e.message}`); process.exitCode = 1; }
}
// commands
if (!DRY) {
  const u = await tg('getUpdates', { offset: S.offset, timeout: 0, allowed_updates: ['message'] });
  for (const up of u?.result || []) {
    S.offset = up.update_id + 1;
    const m = up.message; if (!m?.text) continue;
    const id = String(m.chat.id), cmd = m.text.trim().split(/[\s@]/)[0].toLowerCase();
    if (cmd === '/start') {
      if (!allowed(id)) { await send(id, 'Αυτό το bot είναι ιδιωτικό.'); continue; }
      if (!S.chats.includes(id)) S.chats.push(id);
      delete S.stopped[id];
      log('ℹ subscriber registered');
      await send(id, `✅ Εγγράφηκες στις ειδοποιήσεις.\n\n${HELP}`);
      for (const A of results) await send(id, statusText(A));
      continue;
    }
    if (!allowed(id) || !(FIXED.includes(id) || S.chats.includes(id))) continue;
    if (cmd === '/stop') { S.stopped[id] = true; S.chats = S.chats.filter(c => c !== id); await send(id, 'Οι ειδοποιήσεις σταμάτησαν. Στείλε /start για να ξαναρχίσουν.'); continue; }
    for (const A of results) {
      if (cmd === '/now' || cmd === '/tora') { if (!(await sendCard(id, A, ''))) await send(id, `${statusText(A)}\n\n${Object.keys(A.dayStats).slice(0, 2).map(k => dayText(A, k)).join('\n\n')}\n${link(A, 'now')}`); }
      else if (cmd === '/rain' || cmd === '/vroxi') await send(id, rainText(A));
      else if (cmd === '/tomorrow' || cmd === '/avrio') { const k = Object.keys(A.dayStats)[1]; await send(id, `${dayText(A, k)}\n${A.episodes.filter(e => dkey(e.start) === k).map(e => `🌧 ${at(e.start)} → ${at(e.end)} · ~${mm(e.mm)} mm · ${pct(e.pmax)}`).join('\n')}`); }
      else if (cmd === '/models' || cmd === '/montela') await send(id, modelsText(A));
      else { await send(id, HELP); break; }
    }
  }
}
// alerts
const silent = quiet();
for (const A of results) {
  const msgs = rules(A);
  if (TEST) msgs.unshift({ tag: `test:${NOW}`, card: true, caption: '✅ <b>Δοκιμή MONO → Telegram</b>', text: `✅ <b>Δοκιμή MONO → Telegram</b>\n${statusText(A)}\n\n${Object.keys(A.dayStats).slice(0, 3).map(k => dayText(A, k)).join('\n\n')}` });
  if (!chats().length && !DRY) { log('✗ no subscribed chat — send /start to the bot from Telegram, or set TELEGRAM_CHAT_ID'); process.exitCode = 1; continue; }
  for (const m of msgs) {
    let delivered = !DRY;
    for (const c of DRY ? ['dry-run'] : chats()) {
      const ok = (m.card && await sendCard(c, A, m.caption, { silent: silent && !m.loud })) || await send(c, m.text, { silent: silent && !m.loud });
      delivered = delivered && ok;
    }
    if (delivered) {
      mark(m.tag); for (const t of m.extra || []) mark(t);
      m.onDelivered?.();
      if (m.tag.startsWith('am:')) S.day[`am:${A.key}`] = TODAY;
      if (m.tag.startsWith('pm:')) S.day[`pm:${A.key}`] = TODAY;
    } else if (!DRY) { log(`✗ alert ${m.tag} was not delivered; will retry next run`); process.exitCode = 1; }
  }
  if (!msgs.length) log(`· ${A.key}: nothing new to send`);
}
// report + save
const report = outbox.length ? outbox.map(t => t.replace(/<[^>]+>/g, '')).join('\n\n———\n\n') : '(κανένα μήνυμα)';
log(`\n${DRY ? 'DRY RUN (no TELEGRAM_BOT_TOKEN) — would send:' : `delivered ${outbox.length} message(s) to ${chats().length} chat(s)`}\n\n${report}`);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### MONO → Telegram ${DRY ? '(not configured)' : ''}\n\n\`\`\`\n${report}\n\`\`\`\n`).catch(() => {});
if (DRY) {
  log('✗ TELEGRAM_BOT_TOKEN is missing. Add it under GitHub repository Settings → Secrets and variables → Actions.');
  process.exitCode = 1;
} else {
  await mkdir(STATE_DIR, { recursive: true });
  await writeFile(STATE_FILE, JSON.stringify(S));
}
