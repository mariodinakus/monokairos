/* Weather card renderer: builds an SVG from a plain `view` object and turns it
 * into a PNG with `sharp` (installed on demand by the workflow). Pure and
 * dependency-light so it can be tested with mock data.
 *
 * view = { place, time, temp, cond, kind, night, wind, gust,
 *          status: { title, sub }, days: [{ label, hi, lo, kind, rain }] }
 * kind: 'sun' | 'part' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'
 */
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = "'DejaVu Sans','Noto Sans','Liberation Sans',Arial,sans-serif";

const cloudPath = (x, y, s, fill) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><ellipse cx="40" cy="62" rx="34" ry="22"/><circle cx="46" cy="40" r="26"/><circle cx="76" cy="52" r="22"/><ellipse cx="78" cy="64" rx="30" ry="18"/></g>`;

function icon(kind, x, y, s, night) {
  const k = s / 120;
  const sun = (cx, cy, r) => {
    const col = night ? '#e8edff' : '#ffc83d';
    let rays = '';
    if (!night) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; rays += `<line x1="${cx + Math.cos(a) * (r + 8)}" y1="${cy + Math.sin(a) * (r + 8)}" x2="${cx + Math.cos(a) * (r + 22)}" y2="${cy + Math.sin(a) * (r + 22)}" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`; }
    return night
      ? `<path d="M${cx + 14} ${cy - r} A${r} ${r} 0 1 0 ${cx + r} ${cy + 14} A${r * 0.8} ${r * 0.8} 0 0 1 ${cx + 14} ${cy - r}Z" fill="${col}"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>${rays}`;
  };
  let g = '';
  const grey = '#dfe6f2', dark = '#9fb0c9';
  if (kind === 'sun') g = sun(60, 60, 28);
  else if (kind === 'part') g = sun(42, 44, 20) + cloudPath(18, 34, 0.9, grey);
  else if (kind === 'cloud') g = cloudPath(6, 18, 1.1, grey);
  else if (kind === 'fog') g = cloudPath(6, 6, 1, grey) + [88, 100, 112].map((yy, i) => `<line x1="${24 + i * 6}" y1="${yy}" x2="${96 - i * 6}" y2="${yy}" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>`).join('');
  else if (kind === 'rain') g = cloudPath(6, 0, 1.05, dark) + [34, 58, 82].map(xx => `<line x1="${xx}" y1="96" x2="${xx - 8}" y2="116" stroke="#5db7ff" stroke-width="7" stroke-linecap="round"/>`).join('');
  else if (kind === 'snow') g = cloudPath(6, 0, 1.05, grey) + [34, 58, 82].map(xx => `<circle cx="${xx}" cy="106" r="6" fill="#ffffff"/>`).join('');
  else if (kind === 'storm') g = cloudPath(6, 0, 1.05, '#7f8fab') + `<path d="M62 82 L46 108 L60 108 L52 130 L82 98 L66 98 L76 82Z" fill="#ffd23f"/>`;
  return `<g transform="translate(${x} ${y}) scale(${k})">${g}</g>`;
}

const THEMES = {
  day: ['#2f7fe0', '#6fb4f2'], dayRain: ['#3d4f6b', '#6d839f'], night: ['#0f1b3a', '#27407a'], nightRain: ['#10192c', '#2b3a58']
};

export function cardSvg(v) {
  const W = 960, H = 620, wet = ['rain', 'storm', 'snow'].includes(v.kind);
  const [c1, c2] = THEMES[(v.night ? 'night' : 'day') + (wet ? 'Rain' : '')] || THEMES.day;
  const days = (v.days || []).slice(0, 3), colW = 280, gap = 20, x0 = (W - (days.length * colW + (days.length - 1) * gap)) / 2;
  const dayBlocks = days.map((d, i) => {
    const x = x0 + i * (colW + gap), y = 408;
    return `<g>
  <rect x="${x}" y="${y}" width="${colW}" height="170" rx="26" fill="#ffffff" fill-opacity="0.14"/>
  <text x="${x + 24}" y="${y + 42}" font-size="24" font-weight="700" fill="#fff">${esc(d.label)}</text>
  ${icon(d.kind, x + 22, y + 56, 70, false)}
  <text x="${x + 112}" y="${y + 100}" font-size="40" font-weight="700" fill="#fff">${esc(d.hi)}</text>
  <text x="${x + 112}" y="${y + 128}" font-size="22" fill="#fff" fill-opacity="0.72">${esc(d.lo)}</text>
  <text x="${x + 24}" y="${y + 156}" font-size="20" fill="#fff" fill-opacity="0.9">${esc(d.rain)}</text>
</g>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="${W}" height="${H}" rx="36" fill="url(#bg)"/>
<text x="48" y="74" font-size="34" font-weight="700" fill="#fff">${esc(v.place)}</text>
<text x="${W - 48}" y="74" font-size="28" text-anchor="end" fill="#fff" fill-opacity="0.8">${esc(v.time)}</text>
${icon(v.kind, 48, 100, 190, v.night)}
<text x="270" y="228" font-size="132" font-weight="700" fill="#fff">${esc(v.temp)}</text>
<text x="274" y="272" font-size="32" fill="#fff" fill-opacity="0.92">${esc(v.cond)}</text>
<text x="274" y="312" font-size="24" fill="#fff" fill-opacity="0.75">💨 ${esc(v.wind)} km/h · ριπές ${esc(v.gust)}</text>
<rect x="48" y="334" width="${W - 96}" height="58" rx="29" fill="#000" fill-opacity="0.22"/>
<text x="80" y="372" font-size="25" font-weight="700" fill="#fff">${esc(v.status?.title)}<tspan dx="12" font-weight="400" fill-opacity="0.85">${esc(v.status?.sub || '')}</tspan></text>
${dayBlocks}
</svg>`.replace('💨 ', '');
}

export async function renderCard(view) {
  const { default: sharp } = await import('sharp');
  return sharp(Buffer.from(cardSvg(view)), { density: 144 }).resize({ width: 960 }).png().toBuffer();
}
