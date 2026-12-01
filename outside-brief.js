/* "Πώς θα νιώσω έξω": next-12-hours clothing / umbrella / UV summary from the hourly forecast rows. Indicative only. */
(function (root) {
  'use strict';
  const fin = Number.isFinite, HOUR = 3600e3;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function summarize(rows, now = Date.now(), hours = 12) {
    if (!Array.isArray(rows) || !fin(now)) return null;
    const w = rows.filter(r => fin(r?.t) && r.t >= now - HOUR / 2 && r.t <= now + hours * HOUR).sort((a, b) => a.t - b.t);
    if (w.length < 3) return null;
    const temps = w.map(r => r.temp).filter(fin), pops = w.filter(r => fin(r.pop)), uvs = w.filter(r => fin(r.uv) && r.isDay !== 0);
    const gusts = w.map(r => r.gust).filter(fin);
    if (!temps.length) return null;
    const rain = pops.reduce((b, r) => (!b || r.pop > b.pop ? r : b), null), uv = uvs.reduce((b, r) => (!b || r.uv > b.uv ? r : b), null);
    return { min: Math.min(...temps), max: Math.max(...temps), rain, uv, gust: gusts.length ? Math.max(...gusts) : null, hours };
  }
  const layer = min => min <= 0 ? 0 : min < 8 ? 1 : min < 14 ? 2 : min < 20 ? 3 : min < 27 ? 4 : 5;
  const CLOTHES = [['Βαρύ μπουφάν, σκούφος, γάντια', 'Heavy coat, hat and gloves'], ['Μπουφάν και κλειστά ρούχα', 'Jacket and warm layers'], ['Ελαφρύ μπουφάν ή ζακέτα', 'Light jacket or cardigan'], ['Μακρυμάνικο, ίσως ένα επιπλέον στρώμα', 'Long sleeves, maybe an extra layer'], ['Κοντομάνικο και άνετα ρούχα', 'T-shirt and light clothes'], ['Ελαφριά ρούχα και νερό μαζί σου', 'Light clothes and carry water']];
  function tiles(s, lang, fmtTime, fmtNum) {
    const el = lang !== 'en', X = (a, b) => el ? a : b, out = [];
    const n = fmtNum || (v => String(Math.round(v)));
    out.push({ ico: '🧥', k: X('Ντύσιμο', 'What to wear'), v: CLOTHES[layer(s.min)][el ? 0 : 1], sub: n(s.min) + '° – ' + n(s.max) + '°' + (s.gust >= 50 ? ' · ' + X('ριπές ', 'gusts ') + n(s.gust) + ' km/h' : ''), tone: layer(s.min) <= 1 ? 'cold' : layer(s.min) >= 5 ? 'hot' : '' });
    if (s.rain) {
      const p = s.rain.pop, t = fmtTime(s.rain.t);
      out.push(p >= .5 ? { ico: '☂', k: X('Ομπρέλα', 'Umbrella'), v: X('Πάρε ομπρέλα', 'Take an umbrella'), sub: X('Μέγιστη πιθανότητα ', 'Peak chance ') + Math.round(p * 100) + '% · ' + t, tone: 'rain' }
        : p >= .25 ? { ico: '☂', k: X('Ομπρέλα', 'Umbrella'), v: X('Πιθανή μπόρα', 'Possible shower'), sub: Math.round(p * 100) + '% · ' + t, tone: 'rain' }
        : { ico: '☂', k: X('Ομπρέλα', 'Umbrella'), v: X('Δεν χρειάζεται', 'Not needed'), sub: X('Χαμηλή πιθανότητα βροχής', 'Low rain chance'), tone: '' });
    }
    if (s.uv) {
      const u = s.uv.uv, label = u >= 8 ? X('Πολύ υψηλός · αντηλιακό', 'Very high · sunscreen') : u >= 6 ? X('Υψηλός · αντηλιακό', 'High · sunscreen') : u >= 3 ? X('Μέτριος · αντηλιακό αν μείνεις έξω', 'Moderate · sunscreen if outdoors') : X('Χαμηλός', 'Low');
      out.push({ ico: '☀', k: 'UV', v: label, sub: 'UV ' + n(u) + ' · ' + fmtTime(s.uv.t), tone: u >= 6 ? 'hot' : '' });
    }
    return out;
  }
  function html(rows, opts = {}) {
    const lang = opts.lang === 'en' ? 'en' : 'el', s = summarize(rows, opts.now);
    if (!s) return '';
    const t = tiles(s, lang, opts.fmtTime || (ms => new Date(ms).toTimeString().slice(0, 5)), opts.fmtNum);
    return '<section class="section home-outside"><div class="home-outside-head"><h2>' + esc(lang === 'en' ? 'How it will feel outside' : 'Πώς θα νιώσεις έξω') + '</h2><span>' + esc(lang === 'en' ? 'Next 12 hours · forecast' : 'Επόμενες 12 ώρες · πρόγνωση') + '</span></div><div class="home-outside-grid">' +
      t.map(x => '<div class="home-outside-tile ' + x.tone + '"><span class="ho-ico" aria-hidden="true">' + x.ico + '</span><small>' + esc(x.k) + '</small><b>' + esc(x.v) + '</b><em>' + esc(x.sub) + '</em></div>').join('') + '</div></section>';
  }
  const api = { summarize, layer, tiles, html };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MONOOutsideBrief = api;
})(typeof window !== 'undefined' ? window : globalThis);
