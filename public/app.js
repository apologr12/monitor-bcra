/* Monitor BCRA: lógica de datos, cálculos y gráficos (sin dependencias). */
{
'use strict';
const API = 'https://api.bcra.gob.ar';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = d => new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const N0 = nf(0), N1 = nf(1), N2 = nf(2);
const sg = v => v > 0 ? '+' : v < 0 ? '−' : '';
const ok = v => v != null && isFinite(v);
const usd = v => ok(v) ? 'USD ' + (v < 0 ? '−' : '') + N0.format(Math.abs(v)) + ' M' : '—';
const sUsd = v => ok(v) ? sg(Math.round(v)) + 'USD ' + N0.format(Math.abs(v)) + ' M' : '—';
const ars = v => !ok(v) ? '—' : (v < 0 ? '−' : '') + (Math.abs(v) >= 1e6 ? '$ ' + N1.format(Math.abs(v) / 1e6) + ' billones' : '$ ' + N0.format(Math.abs(v)) + ' M');
const sArs = v => !ok(v) ? '—' : (v > 0 ? '+' : '') + ars(v);
const pct = (v, d = 1) => ok(v) ? sg(+v.toFixed(d)) + nf(d).format(Math.abs(v)) + ' %' : '—';
const tc = v => ok(v) ? '$ ' + N0.format(v) : '—';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fd = d => d ? +d.slice(8, 10) + ' ' + MES[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : '—';
const fm = d => MES[+d.slice(5, 7) - 1] + ' ' + d.slice(2, 4);
const ms = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = t => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => iso(ms(d) + n * 864e5);
const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };

/* ---------- estado ---------- */
let S = {}, EXT = {}, META = null, GEN = null, LIVE = false;
let P = 'ytd';
const DEF = { enc: true, swap: true, swapModo: 'total', swapCny: 130000, tramoCny: 35000, repoOn: true,
  repo: [['2025-01-03', 1000], ['2025-06-11', 3000], ['2026-01-07', 6000]], bop: false, tes: false, otros: 0, oroOz: 1.98 };
let CFG = structuredClone(DEF);
try { const s = JSON.parse(localStorage.getItem('bcraMonitor.cfg') || 'null'); if (s) CFG = { ...CFG, ...s }; P = localStorage.getItem('bcraMonitor.p') || P; } catch (e) { /* sin almacenamiento */ }
const save = () => { try { localStorage.setItem('bcraMonitor.cfg', JSON.stringify(CFG)); localStorage.setItem('bcraMonitor.p', P); } catch (e) { /* nada */ } };

/* ---------- acceso a series ---------- */
function at(k, d) {
  const a = S[k]; if (!a || !a.length || a[0][0] > d) return NaN;
  let lo = 0, hi = a.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m][0] <= d) lo = m; else hi = m - 1; }
  return a[lo][1];
}
const last = k => { const a = S[k]; return a && a.length ? a[a.length - 1] : [null, NaN]; };
const sum = (k, a, b) => (S[k] || []).reduce((t, [d, v]) => d > a && d <= b ? t + v : t, 0);
const between = (k, a, b) => (S[k] || []).filter(p => p[0] >= a && p[0] <= b);
const dateLE = (k, d) => { const a = (S[k] || []).filter(p => p[0] <= d); return a.length ? a[a.length - 1][0] : (S[k] && S[k][0] ? S[k][0][0] : d); };

function period() {
  const end = last('res')[0];
  const a = { '30d': addDays(end, -30), '90d': addDays(end, -90), ytd: (end.slice(0, 4) - 1) + '-12-31', '12m': addDays(end, -365) }[P] || '2023-12-31';
  const base = dateLE('res', a);
  const e = [last('res')[0], last('dRes')[0]].sort()[0];
  return { a, end, base, e };
}

/* ---------- reservas netas ---------- */
const repoAt = d => { let v = 0; for (const [f, s] of [...CFG.repo].sort()) if (f <= d) v = s; return v; };
function ded(d) {
  const z = v => ok(v) ? v : 0;
  const r = {
    enc: CFG.enc ? z(at('encajesUsd', d)) : 0,
    swap: CFG.swap ? z(at('cny', d) * (CFG.swapModo === 'total' ? CFG.swapCny : CFG.tramoCny)) : 0,
    repo: CFG.repoOn ? repoAt(d) : 0,
    bop: CFG.bop ? z(at('letrasUsd', d)) : 0,
    tes: CFG.tes ? z(at('depGobMe', d) / at('tcVal', d)) : 0,
    otros: +CFG.otros || 0
  };
  r.total = r.enc + r.swap + r.repo + r.bop + r.tes + r.otros;
  return r;
}
const net = d => at('res', d) - ded(d).total;

/* ---------- utilidades de gráficos ---------- */
function nice(a, b, n) {
  const raw = (b - a || Math.abs(a) || 1) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const st = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw);
  const out = []; for (let v = Math.ceil(a / st) * st; v <= b + st * 1e-6; v += st) out.push(+v.toFixed(10));
  return out;
}
const axf = v => Math.abs(v) >= 1e6 ? N1.format(v / 1e6) + ' bill.' : N0.format(v);
function tipAt(fig, x, y, html) {
  const tip = fig.querySelector('.tip'); tip.innerHTML = html; tip.style.opacity = 1;
  const W = fig.clientWidth, tw = tip.offsetWidth;
  tip.style.left = (x + 14 + tw > W ? Math.max(0, x - tw - 14) : x + 14) + 'px';
  tip.style.top = Math.max(0, Math.min(y - 20, fig.clientHeight - tip.offsetHeight)) + 'px';
}
const hideTip = fig => { fig.querySelector('.tip').style.opacity = 0; };
const sw = (c, dash) => `<i style="background:${c}${dash ? ';opacity:.6' : ''}"></i>`;
function legend(id, items) {
  $(id).innerHTML = items.map(s => `<span>${s.dash ? `<i class="ln" style="background:repeating-linear-gradient(90deg,${s.color} 0 5px,transparent 5px 8px)"></i>` : `<i style="background:${s.color}"></i>`}${esc(s.name)}${s.v != null ? ' <b style="color:var(--ink)">' + esc(s.v) + '</b>' : ''}</span>`).join('');
}
function observe(fig, draw) { if (fig._ro) fig._ro.disconnect(); fig._draw = draw; fig._ro = new ResizeObserver(() => fig._draw()); fig._ro.observe(fig); draw(); }
function xTicks(x0, x1, w, narrow) {
  const days = (x1 - x0) / 864e5, out = [];
  if (days < 70) {
    const step = days < 35 ? 7 : 14, max = Math.max(2, Math.floor(w / (narrow ? 64 : 80)));
    let st = step; while (days / st > max) st *= 2;
    for (let t = x0; t <= x1; t += st * 864e5) out.push([t, (() => { const d = iso(t); return +d.slice(8) + ' ' + MES[+d.slice(5, 7) - 1]; })()]);
    return out;
  }
  const months = days / 30.44, max = Math.max(2, Math.floor(w / (narrow ? 62 : 78)));
  const step = [1, 2, 3, 6, 12, 24].find(s => months / s <= max) || 24;
  const d0 = new Date(x0); let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
  if (m > 11) { m = 0; y++; }
  while (m % step && step <= 12) { m++; if (m > 11) { m = 0; y++; } }
  for (let t = Date.UTC(y, m, 1); t <= x1; ) {
    const dd = new Date(t); out.push([t, step >= 12 ? String(dd.getUTCFullYear()) : MES[dd.getUTCMonth()] + ' ' + String(dd.getUTCFullYear()).slice(2)]);
    m += step; while (m > 11) { m -= 12; y++; } t = Date.UTC(y, m, 1);
  }
  return out;
}

/* Línea con cruz y tooltip. series: [{name,color,dash,pts:[[fecha,valor|null]]}] */
function lineChart(id, series, o = {}) {
  const fig = document.getElementById(id), svg = fig.querySelector('svg');
  const fmt = o.fmt || (v => N0.format(v));
  const ser = series.map(s => ({ ...s, pts: s.pts.map(p => [ms(p[0]), ok(p[1]) && (!o.log || p[1] > 0) ? p[1] : null, p[0]]) }));
  observe(fig, () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    const all = ser.flatMap(s => s.pts.filter(p => p[1] != null));
    if (!all.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Sin datos para el período</text>`; fig._st = null; return; }
    const narrow = W < 520, T = o.log ? Math.log10 : v => v;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of all) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    if (x1 === x0) x1 = x0 + 864e5;
    if (o.zero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
    let t0 = T(y0), t1 = T(y1); if (t1 === t0) { t0 -= 1; t1 += 1; }
    const pad = (t1 - t0) * 0.07; t1 += pad; if (!(o.zero && y0 === 0)) t0 -= pad;
    const m = { l: narrow ? 46 : 60, r: 12, t: 10, b: 24 };
    const X = t => m.l + (t - x0) / (x1 - x0) * (W - m.l - m.r);
    const Y = v => m.t + (1 - (T(v) - t0) / (t1 - t0)) * (H - m.t - m.b);
    let yt;
    if (o.log) { yt = []; for (let k = Math.floor(t0); k <= Math.ceil(t1); k++) for (const b of [1, 2, 5]) { const v = b * 10 ** k; if (T(v) >= t0 && T(v) <= t1) yt.push(v); } if (narrow) yt = yt.filter((_, i) => i % 2 === 0); }
    else yt = nice(t0, t1, narrow ? 4 : 6).filter(v => v >= t0 && v <= t1);
    let h = '<g class="grid">' + yt.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('') + '</g>';
    h += yt.map(v => `<text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc((o.axf || axf)(v))}</text>`).join('');
    h += xTicks(x0, x1, W - m.l - m.r, narrow).map(([t, l]) => `<text x="${X(t)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`).join('');
    if (o.zero && y0 < 0) h += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    const base = Y(o.log ? 10 ** t0 : (t0 <= 0 && t1 >= 0 ? 0 : t0));
    const anim = !fig._drawn ? ' anim' : '';
    let defs = '<defs>', areas = '', lines = '', ends = '';
    ser.forEach((s, si) => {
      let d = '', pen = false, segs = [], cur = [];
      for (const p of s.pts) {
        if (p[1] == null) { pen = false; if (cur.length) segs.push(cur); cur = []; continue; }
        const px = X(p[0]).toFixed(1), py = Y(p[1]).toFixed(1);
        d += (pen ? 'L' : 'M') + px + ',' + py; pen = true; cur.push([px, py]);
      }
      if (cur.length) segs.push(cur);
      const area = s.area != null ? s.area : (!s.dash && !o.log && ser.length <= 3 && o.area !== false);
      if (area) {
        const gid = `g-${id}-${si}`;
        defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity="${si ? .14 : .24}"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`;
        for (const sg of segs) if (sg.length > 1) areas += `<path class="area${anim}" d="M${sg[0][0]},${base.toFixed(1)}L${sg.map(q => q.join(',')).join('L')}L${sg[sg.length - 1][0]},${base.toFixed(1)}Z" fill="url(#${gid})"/>`;
      }
      lines += `<path class="ln${s.dash ? "" : anim}" ${s.dash ? '' : 'pathLength="1"'} d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || (s.dash ? 1.6 : 2.2)}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      const lp = segs.length ? segs[segs.length - 1].slice(-1)[0] : null;
      if (lp && !s.dash) ends += `<circle class="end${anim}" cx="${lp[0]}" cy="${lp[1]}" r="3.5" fill="${s.color}" stroke="var(--bg)" stroke-width="2"/>`;
    });
    h = defs + '</defs>' + h + areas + lines + ends;
    fig._drawn = true;
    h += `<line class="hl" y1="${m.t}" y2="${H - m.b}" stroke="var(--mute)" stroke-width="1" visibility="hidden"/>`;
    h += ser.map((s, i) => `<circle class="hc" data-i="${i}" r="4.5" fill="${s.color}" stroke="var(--bg)" stroke-width="2" visibility="hidden"/>`).join('');
    svg.innerHTML = h;
    fig._st = { X, Y, x0, x1, m, W, ser, fmt };
  });
  if (!fig._bound) {
    fig._bound = true;
    svg.addEventListener('pointermove', ev => {
      const st = fig._st; if (!st) return;
      const r = svg.getBoundingClientRect(), px = ev.clientX - r.left;
      const t = st.x0 + (px - st.m.l) / (st.W - st.m.l - st.m.r) * (st.x1 - st.x0);
      let ref = null, rows = '';
      st.ser.forEach((s, i) => {
        const c = svg.querySelector(`.hc[data-i="${i}"]`);
        let best = null; for (const p of s.pts) { if (p[1] == null) continue; if (p[0] <= t + 864e5 * 0.5) best = p; else { if (!best) best = p; break; } }
        if (!best) { c.setAttribute('visibility', 'hidden'); return; }
        if (!ref || Math.abs(best[0] - t) < Math.abs(ref[0] - t)) ref = best;
        c.setAttribute('cx', st.X(best[0])); c.setAttribute('cy', st.Y(best[1])); c.setAttribute('visibility', 'visible');
        rows += `<div class="r"><span>${sw(s.color, s.dash)}${esc(s.name)}</span><b>${esc(st.fmt(best[1]))}</b></div>`;
      });
      if (!ref) return;
      const hl = svg.querySelector('.hl'); hl.setAttribute('x1', st.X(ref[0])); hl.setAttribute('x2', st.X(ref[0])); hl.setAttribute('visibility', 'visible');
      tipAt(fig, st.X(ref[0]), ev.clientY - r.top, `<b>${esc(fd(ref[2]))}</b>${rows}`);
    });
    svg.addEventListener('pointerleave', () => { hideTip(fig); svg.querySelectorAll('.hl,.hc').forEach(n => n.setAttribute('visibility', 'hidden')); });
  }
}

/* Barras mensuales apiladas (positivas arriba, negativas abajo). */
function barChart(id, cats, series, o = {}) {
  const fig = document.getElementById(id), svg = fig.querySelector('svg');
  const fmt = o.fmt || (v => N0.format(v));
  observe(fig, () => {
    const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
    if (!cats.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Sin datos</text>`; return; }
    const narrow = W < 520, m = { l: narrow ? 46 : 60, r: 8, t: 10, b: 24 };
    let lo = 0, hi = 0;
    cats.forEach((_, i) => { let p = 0, n = 0; for (const s of series) { const v = s.vals[i] || 0; if (v > 0) p += v; else n += v; } hi = Math.max(hi, p, o.net ? o.net[i] : 0); lo = Math.min(lo, n, o.net ? o.net[i] : 0); });
    if (hi === lo) hi = lo + 1;
    const padv = (hi - lo) * 0.06; hi += hi > 0 ? padv : 0; lo -= lo < 0 ? padv : 0;
    const Y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const bw = (W - m.l - m.r) / cats.length, w = Math.max(2, Math.min(36, bw * 0.72));
    const yt = nice(lo, hi, narrow ? 4 : 6).filter(v => v >= lo && v <= hi);
    let h = '<g class="grid">' + yt.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/>`).join('') + '</g>';
    h += yt.map(v => `<text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(axf(v))}</text>`).join('');
    const every = Math.ceil(cats.length / Math.max(1, Math.floor((W - m.l) / (narrow ? 56 : 64))));
    cats.forEach((c, i) => {
      const cx = m.l + bw * (i + 0.5);
      if (i % every === 0) h += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${esc(fm(c + '-01'))}</text>`;
      let p = 0, n = 0;
      h += `<g class="col" data-i="${i}">`;
      for (const s of series) {
        const v = s.vals[i] || 0; if (!v) continue;
        const a = v > 0 ? p : n, b = a + v; if (v > 0) p = b; else n = b;
        const y1 = Math.min(Y(a), Y(b)), hh = Math.abs(Y(a) - Y(b));
        if (hh > 1.5) h += `<rect x="${cx - w / 2}" y="${(y1 + (v > 0 ? 1 : 0)).toFixed(1)}" width="${w}" height="${(hh - 1).toFixed(1)}" rx="2" fill="${s.color}"/>`;
      }
      if (o.net) h += `<circle cx="${cx}" cy="${Y(o.net[i])}" r="${narrow ? 3 : 4}" fill="var(--ink)" stroke="var(--bg)" stroke-width="1.5"/>`;
      h += '</g>';
    });
    h += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    h += cats.map((c, i) => `<rect class="hit" data-i="${i}" x="${m.l + bw * i}" y="${m.t}" width="${bw}" height="${H - m.t - m.b}" fill="transparent"/>`).join('');
    svg.innerHTML = h;
  });
  fig._bars = { cats, series, o, fmt };
  if (!fig._bbound) {
    fig._bbound = true;
    svg.addEventListener('pointermove', ev => {
      const t = ev.target.closest('.hit'); if (!t) { fig.classList.remove('hov'); return hideTip(fig); }
      const { cats, series, o, fmt } = fig._bars, i = +t.dataset.i, c = cats[i];
      fig.classList.add('hov'); svg.querySelectorAll('.col').forEach(g => g.classList.toggle('on', +g.dataset.i === i));
      const r = svg.getBoundingClientRect();
      let rows = series.map(s => `<div class="r"><span>${sw(s.color)}${esc(s.name)}</span><b>${esc(fmt(s.vals[i] || 0))}</b></div>`).join('');
      if (o.net) rows += `<div class="r"><span>${sw('var(--ink)')}${esc(o.netName || 'Neto')}</span><b>${esc(fmt(o.net[i]))}</b></div>`;
      tipAt(fig, ev.clientX - r.left, ev.clientY - r.top, `<b>${esc(MESL[+c.slice(5, 7) - 1] + ' ' + c.slice(0, 4))}</b>${rows}`);
    });
    svg.addEventListener('pointerleave', () => { hideTip(fig); fig.classList.remove('hov'); });
  }
}
const monthsOf = (a, b) => { const out = []; let y = +a.slice(0, 4), m = +a.slice(5, 7); const ye = +b.slice(0, 4), me = +b.slice(5, 7); while (y < ye || (y === ye && m <= me)) { out.push(y + '-' + String(m).padStart(2, '0')); if (++m > 12) { m = 1; y++; } } return out; };
const monthly = (k, cats) => { const mp = Object.fromEntries(cats.map(c => [c, 0])); for (const [d, v] of S[k] || []) { const c = d.slice(0, 7); if (c in mp) mp[c] += v; } return cats.map(c => mp[c]); };
const C = { s1: 'var(--s1)', s2: 'var(--s2)', s3: 'var(--s3)', s4: 'var(--s4)', s5: 'var(--s5)', ink: 'var(--ink)', mute: 'var(--mute)' };

/* ---------- render ---------- */
function render() {
  if (!S.res || !S.res.length) return;
  const { a: pa, end, base, e } = period();
  const r0 = at('res', base), r1 = at('res', e), rEnd = at('res', end);
  const nEnd = net(end), nBase = net(base);
  const comp = sum('dCompras', base, e), org = sum('dOrgInt', base, e), sec = sum('dSecPub', base, e), enc = sum('dEfMin', base, e), otr = sum('dOtros', base, e);
  const oro = CFG.oroOz * (at('xau', e) - at('xau', base));
  const yuan = CFG.swapCny * (at('cny', e) - at('cny', base));
  const bm = last('bm')[1], bmBase = at('bm', base), may = last('tcMay')[1];
  const realBm = (bm / bmBase) / (last('uva')[1] / at('uva', base)) - 1;
  const lbl = { '30d': 'en los últimos 30 días', '90d': 'en los últimos 90 días', ytd: 'en ' + end.slice(0, 4), '12m': 'en los últimos 12 meses', all: 'desde 2024' }[P];

  /* título: siempre el año en curso */
  const yb = dateLE('res', (end.slice(0, 4) - 1) + '-12-31');
  const yc = sum('dCompras', yb, e), yr = at('res', end) - at('res', yb), yo = sum('dOrgInt', yb, e) + sum('dSecPub', yb, e);
  const yoro = CFG.oroOz * (at('xau', e) - at('xau', yb)), Y = end.slice(0, 4);
  $('#titulo').textContent = yc > 0
    ? (yr <= 0 ? `En ${Y} el BCRA compró ${usd(yc)}, pero las reservas brutas bajaron ${usd(-yr)}`
      : yr < yc * 0.9 ? `En ${Y} el BCRA compró ${usd(yc)}, pero las reservas brutas subieron sólo ${usd(yr)}`
        : `En ${Y} el BCRA compró ${usd(yc)} y las reservas brutas subieron ${usd(yr)}`)
    : `En ${Y} el BCRA no fue comprador neto de dólares; las reservas variaron ${sUsd(yr)}`;
  $('#bajada').textContent = `En el mismo lapso, los pagos y cobros con organismos internacionales y el sector público dejaron un saldo de ${sUsd(yo)}` +
    (ok(yoro) && Math.abs(yoro) > 50 ? `, y la ${yoro < 0 ? 'baja' : 'suba'} del oro ${yoro < 0 ? 'restó' : 'sumó'} unos ${usd(Math.abs(yoro))} en valuación.` : '.') +
    ` Las reservas netas estimadas son ${usd(nEnd)}.`;

  /* cifras clave */
  const im = last('infMes'), rp = (EXT.riesgoPais || []).slice(-1)[0];
  const K = [
    ['Reservas brutas', usd(rEnd), `${sUsd(rEnd - r0)} ${lbl} · ${fd(end)}`],
    ['Reservas netas estimadas', usd(nEnd), `${sUsd(nEnd - nBase)} ${lbl}`, 1],
    ['Compras de divisas', sUsd(comp), lbl],
    ['Organismos y sector público', sUsd(org + sec), 'saldo ' + lbl],
    ['Base monetaria', ars(bm), `${pct((bm / bmBase - 1) * 100)} nominal · ${pct(realBm * 100)} real`],
    ['Base por dólar neto', nEnd > 0 ? tc(bm / nEnd) : 'Sin respaldo', nEnd > 0 ? `${N1.format(bm / nEnd / may)} veces el oficial (${tc(may)})` : 'las netas son negativas'],
    ['Inflación mensual', im[0] ? N1.format(im[1]) + ' %' : '—', im[0] ? `${MESL[+im[0].slice(5, 7) - 1]} · ${N1.format(last('infIa')[1])} % interanual` : ''],
    ['Riesgo país', rp ? N0.format(rp[1]) + ' pb' : '—', rp ? fd(rp[0]) + ' · fuente no oficial' : 'sin datos']
  ];
  const tone = t => /^\+/.test(t) ? 'up' : /^−/.test(t) ? 'down' : '';
  $('#kpis').innerHTML = K.map(k => {
    const m = String(k[2]).match(/^([+−]\S+(?: \S+ M| %)?)\s(.*)$/), t = m ? tone(m[1]) : '';
    return `<div class="k${k[3] ? ' hi' : ''}"><div class="l">${esc(k[0])}</div><div class="v">${esc(k[1])}</div><div class="d">${t ? `<span class="chip ${t}">${esc(m[1])}</span> ${esc(m[2])}` : esc(k[2])}</div></div>`;
  }).join('');

  /* puente */
  const rest = otr - (ok(oro) ? oro : 0) - (ok(yuan) ? yuan : 0);
  const flows = [
    ['Compras de divisas', 'BCRA en el mercado de cambios', comp],
    ['Organismos internacionales', 'FMI, BID, Banco Mundial, BIS', org],
    ['Otras operaciones del sector público', 'pagos y colocaciones de deuda del Tesoro', sec],
    ['Efectivo mínimo', 'encajes de depósitos en dólares', enc],
    ['Otras operaciones', 'valuación de activos y resto', otr]
  ];
  const subs = [['Oro (estimado)', oro], ['Yuanes del swap (estimado)', yuan], ['Resto', rest]];
  const mx = Math.max(1, ...flows.map(f => Math.abs(f[2])));
  const bar = (v, sub) => { const w = Math.abs(v) / mx * 50; return `<div class="tr"><div class="c" style="left:50%"></div>${ok(v) ? `<div class="b ${v < 0 ? 'n' : 'p'}" style="left:${v < 0 ? 50 - w : 50}%;width:${w}%;background:${v < 0 ? 'var(--neg)' : 'var(--pos)'}${sub ? ';opacity:.5' : ''}"></div>` : ''}</div>`; };
  const row = (cls, nm, tr, val) => `<div class="br ${cls}"><div class="nm">${nm}</div>${tr}<div class="val">${val}</div></div>`;
  let bh = row('tot first', `Reservas al ${esc(fd(base))}`, '<div class="tr"></div>', esc(usd(r0)));
  for (const f of flows) {
    bh += row('', `${esc(f[0])}<small>${esc(f[1])}</small>`, bar(f[2]), esc(sUsd(f[2])));
    if (f[0] === 'Otras operaciones') for (const s of subs) bh += row('sub', esc(s[0]), bar(s[1], 1), esc(sUsd(s[1])));
  }
  const resid = (r1 - r0) - (comp + org + sec + enc + otr);
  if (Math.abs(resid) >= 1) bh += row('sub', 'Diferencia entre series', '<div class="tr"></div>', esc(sUsd(resid)));
  bh += row('tot', `Reservas al ${esc(fd(e))}`, '<div class="tr"></div>', esc(usd(r1)));
  $('#bridge').innerHTML = bh;
  $('#puenteH').textContent = `Variación de reservas brutas ${lbl}: ${sUsd(r1 - r0)}`;
  $('#verdict').innerHTML = comp > 0
    ? `De cada USD 100 que compró el BCRA ${esc(lbl)}, las reservas brutas sumaron <strong>USD ${esc(N0.format(Math.max(-999, (r1 - r0) / comp * 100)))}</strong>. Las salidas a organismos y al sector público equivalen a ${esc(N0.format(Math.max(0, -(org + sec)) / comp * 100))} de cada 100 comprados.`
    : `El BCRA no fue comprador neto ${esc(lbl)}. Las reservas brutas variaron <strong>${esc(sUsd(r1 - r0))}</strong>.`;
  $('#puenteT').textContent = comp > 0 && r1 - r0 < comp ? `De los ${usd(comp)} comprados, a las reservas llegaron ${usd(r1 - r0)}` : 'Adónde fueron los dólares';

  const fStart = [addDays(pa, 1), addDays(e, -334)].sort()[0];
  const cats = monthsOf(fStart.slice(0, 7) < S.res[0][0].slice(0, 7) ? S.res[0][0] : fStart, e);
  const fser = [
    { name: 'Compras', color: C.s1, vals: monthly('dCompras', cats) },
    { name: 'Organismos internacionales', color: C.s2, vals: monthly('dOrgInt', cats) },
    { name: 'Sector público', color: C.s3, vals: monthly('dSecPub', cats) },
    { name: 'Efectivo mínimo', color: C.s4, vals: monthly('dEfMin', cats) },
    { name: 'Otras', color: C.s5, vals: monthly('dOtros', cats) }
  ];
  legend('#flowsLg', [...fser, { name: 'Variación neta', color: C.ink }]);
  barChart('flows', cats, fser, { net: monthly('dRes', cats), netName: 'Variación neta', fmt: sUsd });

  /* netas */
  const dts = between('res', base, end).map(p => p[0]);
  const thin = (arr, n = 420) => arr.length <= n ? arr : arr.filter((_, i) => i % Math.ceil(arr.length / n) === 0 || i === arr.length - 1);
  const dd = thin(dts);
  legend('#resLg', [{ name: 'Brutas', color: C.s1, v: usd(rEnd) }, { name: 'Netas estimadas', color: C.s2, v: usd(nEnd) }]);
  lineChart('resChart', [
    { name: 'Brutas', color: C.s1, pts: dd.map(d => [d, at('res', d)]) },
    { name: 'Netas estimadas', color: C.s2, pts: dd.map(d => [d, net(d)]) }
  ], { zero: true, fmt: usd });
  const D = ded(end);
  $('#aEnc').textContent = usd(at('encajesUsd', end)); $('#aSwap').textContent = usd(at('cny', end) * (CFG.swapModo === 'total' ? CFG.swapCny : CFG.tramoCny));
  $('#aRepo').textContent = usd(repoAt(end)); $('#aBop').textContent = usd(at('letrasUsd', end)); $('#aTes').textContent = usd(at('depGobMe', end) / at('tcVal', end));
  $('#aNet').textContent = usd(rEnd - D.total);
  $('#netasT').textContent = nEnd > 0 ? `De ${usd(rEnd)} brutos, unos ${usd(nEnd)} son del BCRA` : `Las reservas netas estimadas son negativas: ${usd(nEnd)}`;

  /* pagos de deuda */
  const big = [];
  for (const [k, nm] of [['dOrgInt', 'Organismos internacionales'], ['dSecPub', 'Otras operaciones del sector público']])
    for (const [d, v] of S[k] || []) if (d > base && d <= e && Math.abs(v) >= 300) big.push([d, nm, v]);
  big.sort((a, b) => a[0] < b[0] ? 1 : -1);
  const bono = d => (d.slice(5, 7) === '01' || d.slice(5, 7) === '07') && +d.slice(8) >= 5 && +d.slice(8) <= 15;
  const outs = big.filter(b => b[2] < 0).reduce((t, b) => t + b[2], 0), ins = big.filter(b => b[2] > 0).reduce((t, b) => t + b[2], 0);
  $('#deudaTb').innerHTML = big.length
    ? `<thead><tr><th>Fecha</th><th>Concepto</th><th class="n">Monto</th><th>Lectura</th></tr></thead><tbody>` +
      big.map(b => `<tr><td data-l="Fecha" style="white-space:nowrap">${esc(fd(b[0]))}</td><td data-l="Concepto">${esc(b[1])}</td><td data-l="Monto" class="n ${b[2] < 0 ? 'neg' : 'pos'}">${esc(sUsd(b[2]))}</td><td data-l="Lectura">${esc(b[2] < 0 ? 'Salida: probable pago de capital o intereses' + (bono(b[0]) ? '; coincide con el vencimiento de Bonares y Globales (9 ene / 9 jul)' : '') : 'Entrada: probable desembolso o colocación de deuda')}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td data-l="">Total de estos días</td><td data-l="">Salidas ${esc(sUsd(outs))} · entradas ${esc(sUsd(ins))}</td><td class="n" data-l="Neto">${esc(sUsd(outs + ins))}</td><td data-l=""></td></tr></tfoot>`
    : `<tbody><tr><td class="empty">No hubo movimientos mayores a USD 300 M ${esc(lbl)}.</td></tr></tbody>`;
  $('#deudaT').textContent = org + sec < 0 ? `Organismos y sector público se llevaron ${usd(-(org + sec))} ${lbl}` : `Organismos y sector público aportaron ${usd(org + sec)} ${lbl}`;

  /* respaldo */
  const aggs = [['Efectivo del público', 'billPub'], ['Base monetaria', 'bm'], ['M2', 'm2'], ['M3', 'm3']];
  const cell = (num, den) => den > 0 ? `${tc(num / den)} <span style="color:var(--mute)">(${N1.format(num / den / may)}×)</span>` : 'sin respaldo';
  $('#respTb').innerHTML = `<thead><tr><th>Pesos</th><th class="n">Monto</th><th class="n">÷ brutas</th><th class="n">÷ netas</th></tr></thead><tbody>` +
    aggs.map(([n, k]) => `<tr><td>${esc(n)}</td><td class="n">${esc(ars(last(k)[1]))}</td><td class="n">${cell(last(k)[1], rEnd)}</td><td class="n">${cell(last(k)[1], nEnd)}</td></tr>`).join('') +
    `<tr><td>Tipo de cambio mayorista oficial</td><td class="n"></td><td class="n" colspan="2">${esc(tc(may))}</td></tr></tbody>`;
  $('#respT').textContent = nEnd > 0 ? `Hay ${tc(bm / nEnd)} de base monetaria por cada dólar de reservas netas` : 'Cuánto valdría el dólar si los pesos se cambiaran por reservas';
  legend('#impLg', [{ name: 'Base ÷ brutas', color: C.s1 }, { name: 'Base ÷ netas', color: C.s2 }, { name: 'Mayorista', color: C.ink }, { name: 'Techo de banda', color: C.mute, dash: 1 }]);
  lineChart('impChart', [
    { name: 'Base ÷ brutas', color: C.s1, pts: dd.map(d => [d, at('bm', d) / at('res', d)]) },
    { name: 'Base ÷ netas', color: C.s2, pts: dd.map(d => { const n = net(d); return [d, n > 300 ? at('bm', d) / n : null]; }) },
    { name: 'Mayorista', color: C.ink, pts: dd.map(d => [d, at('tcMay', d)]) },
    { name: 'Techo de banda', color: C.mute, dash: 1, pts: dd.filter(d => d >= (S.bandaSup[0] || [''])[0]).map(d => [d, at('bandaSup', d)]) }
  ], { log: true, fmt: tc, axf: v => N0.format(v) });

  /* pesos */
  const f = k => sum(k, base, e);
  $('#pesosF').innerHTML = [
    ['Base monetaria', ars(bm), fd(last('bm')[0])],
    ['Variación nominal', pct((bm / bmBase - 1) * 100), lbl],
    ['Variación real', pct(realBm * 100), 'deflactada por UVA'],
    ['Emisión por compras de divisas', sArs(f('f47')), 'al sector privado, ' + lbl],
    ['Operaciones con el Tesoro', sArs(f('f48') + f('f49') + f('f50') + f('f51')), lbl],
    ['M2 privado', pct(last('m2privIa')[1]), 'interanual, promedio 30 días']
  ].map(x => `<div class="f"><div class="l">${esc(x[0])}</div><div class="v">${esc(x[1])}</div><div class="d">${esc(x[2])}</div></div>`).join('');
  $('#pesosT').textContent = `La base monetaria suma ${ars(bm)} y ${realBm >= 0 ? 'creció' : 'cayó'} ${pct(Math.abs(realBm) * 100).replace('+', '')} real ${lbl}`;
  const u0 = at('uva', base);
  legend('#realLg', [{ name: 'Base monetaria', color: C.s1 }, { name: 'M2 privado', color: C.s2 }]);
  lineChart('realChart', [
    { name: 'Base monetaria', color: C.s1, pts: dd.map(d => [d, at('bm', d) / bmBase / (at('uva', d) / u0) * 100]) },
    { name: 'M2 privado', color: C.s2, pts: dd.map(d => [d, at('m2priv', d) / at('m2priv', base) / (at('uva', d) / u0) * 100]) }
  ], { fmt: v => N1.format(v), axf: v => N0.format(v) });
  const FN = { f47: 'Compras de divisas al sector privado y otros', f48: 'Compras de divisas al Tesoro', f49: 'Adelantos transitorios al Tesoro', f50: 'Transferencia de utilidades al Tesoro', f51: 'Otras operaciones con el Tesoro', f52: 'Pases', f53: 'LELIQ y NOTALIQ', f54: 'Redescuentos y adelantos', f55: 'Intereses y remuneración de cuentas', f56: 'LEBAC y NOBAC', f57: 'Rescate de cuasimonedas', f58: 'Letras fiscales de liquidez (LEFI)', f59: 'Otras operaciones' };
  const frows = Object.entries(FN).map(([k, n]) => [n, f(k)]).filter(r => Math.abs(r[1]) >= 1);
  $('#factTb').innerHTML = `<thead><tr><th>Factor</th><th class="n">Efecto ${esc(lbl)}</th></tr></thead><tbody>` +
    frows.map(r => `<tr><td>${esc(r[0])}</td><td class="n ${r[1] < 0 ? 'neg' : ''}">${esc(sArs(r[1]))}</td></tr>`).join('') +
    `<tr><td><b>Variación de la base monetaria</b></td><td class="n"><b>${esc(sArs(f('f46')))}</b></td></tr></tbody>`;

  /* precios y tasas */
  const tea = last('tamarTea')[1], rem = last('rem12')[1], real = ((1 + tea / 100) / (1 + rem / 100) - 1) * 100;
  $('#precF').innerHTML = [
    ['Inflación mensual', N1.format(im[1]) + ' %', im[0] ? MESL[+im[0].slice(5, 7) - 1] + ' ' + im[0].slice(0, 4) : ''],
    ['Inflación interanual', N1.format(last('infIa')[1]) + ' %', 'IPC nacional'],
    ['Inflación esperada', N1.format(rem) + ' %', 'próximos 12 meses (REM)'],
    ['TAMAR bancos privados', N1.format(tea) + ' %', 'efectiva anual'],
    ['Tasa real esperada', pct(real), 'TAMAR frente a expectativa REM'],
    ['Plazo fijo en pesos', N1.format(last('pfTasa')[1]) + ' %', 'nominal anual']
  ].map(x => `<div class="f"><div class="l">${esc(x[0])}</div><div class="v">${esc(x[1])}</div><div class="d">${esc(x[2])}</div></div>`).join('');
  $('#precT').textContent = `Inflación de ${N1.format(im[1])} % mensual y tasa real esperada de ${pct(real)}`;
  const ic = monthsOf([base, addDays(e, -365 * 2)].sort()[0] < S.infMes[0][0] ? S.infMes[0][0] : [base, addDays(e, -365 * 2)].sort()[0], im[0]);
  barChart('inflChart', ic, [{ name: 'Inflación mensual', color: C.s1, vals: ic.map(c => at('infMes', c + '-31')) }], { fmt: v => N1.format(v) + ' %' });
  legend('#tasLg', [{ name: 'TAMAR', color: C.s1 }, { name: 'Plazo fijo', color: C.s2 }, { name: 'Caución 1 día', color: C.s3 }, { name: 'Inflación interanual', color: C.ink, dash: 1 }]);
  const tA = [base, addDays(e, -365)].sort()[0];
  lineChart('tasChart', [
    { name: 'TAMAR', color: C.s1, pts: thin(between('tamar', tA, end)) },
    { name: 'Plazo fijo', color: C.s2, pts: thin(between('pfTasa', tA, end)) },
    { name: 'Caución 1 día', color: C.s3, pts: thin(between('caucion', tA, end)), w: 1.5 },
    { name: 'Inflación interanual', color: C.ink, dash: 1, pts: between('infIa', tA, end) }
  ], { zero: true, fmt: v => N1.format(v) + ' %', axf: v => N0.format(v) + '%' });

  /* dólar */
  const bs = last('bandaSup')[1];
  $('#dolT').textContent = ok(bs) ? `El mayorista (${tc(may)}) está ${N1.format((bs / may - 1) * 100)} % por debajo del techo de la banda` : 'Dólar oficial';
  legend('#fxLg', [{ name: 'Mayorista', color: C.s1, v: tc(may) }, { name: 'Bandas', color: C.mute, dash: 1 }]);
  lineChart('fxChart', [
    { name: 'Mayorista', color: C.s1, pts: thin(between('tcMay', base, end)) },
    { name: 'Techo', color: C.mute, dash: 1, pts: thin(between('bandaSup', base, end)) },
    { name: 'Piso', color: C.mute, dash: 1, pts: thin(between('bandaInf', base, end)) }
  ], { fmt: tc, axf: v => N0.format(v) });
  const dl = EXT.dolares || [];
  $('#brechaTb').innerHTML = `<thead><tr><th>Cotización</th><th class="n">Compra</th><th class="n">Venta</th><th class="n">Brecha</th></tr></thead><tbody>` +
    `<tr><td>Mayorista BCRA</td><td class="n"></td><td class="n">${esc(tc(may))}</td><td class="n"></td></tr>` +
    (dl.length ? dl.map(x => `<tr><td>${esc(x.nombre)}</td><td class="n">${esc(tc(+x.compra))}</td><td class="n">${esc(tc(+x.venta))}</td><td class="n">${esc(pct((+x.venta / may - 1) * 100))}</td></tr>`).join('') : `<tr><td colspan="4" class="empty">Sin datos de mercado.</td></tr>`) + '</tbody>';
  if (dl[0] && dl[0].fechaActualizacion) $('#brechaN').textContent = `Fuente: dolarapi.com (no oficial), ${fd(String(dl[0].fechaActualizacion).slice(0, 10))}. Brecha frente al mayorista del BCRA.`;
  lineChart('rpChart', [{ name: 'Riesgo país', color: C.s1, pts: thin((EXT.riesgoPais || []).filter(p => p[0] >= base)) }], { fmt: v => N0.format(v) + ' pb', axf: v => N0.format(v) });

  /* balance */
  const tes = d => at('depGobMe', d) / at('tcVal', d);
  const B = [
    ['Depósitos en dólares del sector privado', d => at('depUsdPriv', d), 'u', 'depUsdPriv'],
    ['Encajes en dólares en el BCRA', d => at('encajesUsd', d), 'u', 'encajesUsd'],
    ['BOPREAL, LEDIV y LEBAC en dólares', d => at('letrasUsd', d), 'u', 'letrasUsd'],
    ['Depósitos del Tesoro en dólares en el BCRA', tes, 'u', 'depGobMe'],
    ['Depósitos del Tesoro en pesos en el BCRA', d => at('depGobArs', d), 'a', 'depGobArs'],
    ['Adelantos transitorios al Tesoro', d => at('adelTrans', d), 'a', 'adelTrans'],
    ['Pasivos monetarios del BCRA', d => at('pasivosMon', d), 'a', 'pasivosMon'],
    ['Depósitos en pesos (total)', d => at('depTot', d), 'a', 'depTot'],
    ['Préstamos en pesos al sector privado', d => at('prestPriv', d), 'a', 'prestPriv']
  ];
  $('#balTb').innerHTML = `<thead><tr><th>Partida</th><th class="n">Último dato</th><th class="n">Fecha</th><th class="n">Variación</th><th class="n">Var. %</th></tr></thead><tbody>` +
    B.map(([n, fn, u, k]) => { const d1 = last(k)[0], v1 = fn(d1), v0 = fn(base), F = u === 'u' ? usd : ars, G = u === 'u' ? sUsd : sArs;
      return `<tr><td data-l="Partida">${esc(n)}</td><td data-l="Último dato" class="n">${esc(F(v1))}</td><td data-l="Fecha" class="n">${esc(fd(d1))}</td><td data-l="Variación" class="n">${esc(G(v1 - v0))}</td><td data-l="Var. %" class="n">${esc(v0 ? pct((v1 / v0 - 1) * 100) : '—')}</td></tr>`; }).join('') + '</tbody>';

  /* series usadas */
  if (META) $('#serTb').innerHTML = `<thead><tr><th>Clave</th><th>Origen</th><th class="n">Último dato</th></tr></thead><tbody>` +
    Object.entries(META.monetarias).map(([k, id]) => `<tr><td>${esc(k)}</td><td>monetarias/${esc(id)}</td><td class="n">${esc(fd(last(k)[0]))}</td></tr>`).join('') +
    Object.entries(META.cambiarias).map(([k, c]) => `<tr><td>${esc(k)}</td><td>Cotizaciones/${esc(c)}</td><td class="n">${esc(fd(last(k)[0]))}</td></tr>`).join('') + '</tbody>';
}

/* ---------- controles ---------- */
function syncInputs() {
  $('#cEnc').checked = CFG.enc; $('#cSwap').checked = CFG.swap; $('#cRepo').checked = CFG.repoOn; $('#cBop').checked = CFG.bop; $('#cTes').checked = CFG.tes;
  $('#swapModo').value = CFG.swapModo; $('#swapCny').value = CFG.swapCny; $('#tramoCny').value = CFG.tramoCny;
  $('#otros').value = CFG.otros; $('#oroOz').value = CFG.oroOz;
  $('#repoTl').value = CFG.repo.map(r => r[0] + ', ' + r[1]).join('\n');
  document.querySelectorAll('.seg').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.p === P)));
}
const upd = () => {
  CFG.enc = $('#cEnc').checked; CFG.swap = $('#cSwap').checked; CFG.repoOn = $('#cRepo').checked; CFG.bop = $('#cBop').checked; CFG.tes = $('#cTes').checked;
  CFG.swapModo = $('#swapModo').value; CFG.swapCny = +$('#swapCny').value || 0; CFG.tramoCny = +$('#tramoCny').value || 0;
  CFG.otros = +$('#otros').value || 0; CFG.oroOz = +$('#oroOz').value || 0;
  CFG.repo = $('#repoTl').value.split('\n').map(l => l.match(/(\d{4}-\d{2}-\d{2})\D+?(-?\d+(?:[.,]\d+)?)/)).filter(Boolean).map(m => [m[1], +m[2].replace(',', '.')]);
  save(); render();
};
['#cEnc', '#cSwap', '#cRepo', '#cBop', '#cTes', '#swapModo', '#swapCny', '#tramoCny', '#otros', '#oroOz', '#repoTl'].forEach(s => $(s).addEventListener('change', upd));
$('#reset').addEventListener('click', () => { CFG = structuredClone(DEF); syncInputs(); save(); render(); });
document.querySelectorAll('.seg').forEach(b => b.addEventListener('click', () => { P = b.dataset.p; syncInputs(); save(); render(); }));
syncInputs();

/* ---------- carga de datos ---------- */
async function getJSON(url, t = 15000) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), t);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(url + ' ' + r.status); return await r.json(); }
  finally { clearTimeout(timer); }
}
function merge(k, rows) {
  const mp = new Map((S[k] || []).map(p => [p[0], p[1]]));
  for (const [d, v] of rows) if (d && v != null) mp.set(d, +v);
  S[k] = [...mp].sort((a, b) => a[0] < b[0] ? -1 : 1);
}
async function live() {
  const hoy = today(), jobs = [];
  const from = k => S[k] && S[k].length ? addDays(last(k)[0], -10) : META.desde;
  for (const [k, id] of Object.entries(META.monetarias))
    jobs.push(getJSON(`${API}/estadisticas/v4.0/monetarias/${id}?desde=${from(k)}&hasta=${hoy}&limit=3000`)
      .then(j => merge(k, ((j.results && j.results[0] && j.results[0].detalle) || []).map(x => [x.fecha, x.valor]))));
  for (const [k, code] of Object.entries(META.cambiarias)) {
    const f0 = from(k);
    for (let y = +f0.slice(0, 4); y <= +hoy.slice(0, 4); y++) {
      const a = [f0, y + '-01-01'].sort()[1], b = [hoy, y + '-12-31'].sort()[0];
      jobs.push(getJSON(`${API}/estadisticascambiarias/v1.0/Cotizaciones/${code}?fechadesde=${a}&fechahasta=${b}&limit=1000`)
        .then(j => merge(k, (j.results || []).flatMap(day => day.detalle.filter(x => x.codigoMoneda === code && x.tipoPase).map(x => [day.fecha, x.tipoPase])))));
    }
  }
  const res = await Promise.allSettled(jobs);
  const n = res.filter(r => r.status === 'fulfilled').length;
  if (n) {
    await Promise.allSettled([
      getJSON('https://dolarapi.com/v1/dolares', 8000).then(j => { if (Array.isArray(j)) EXT.dolares = j; }),
      getJSON('https://api.argentinadatos.com/v1/finanzas/indices/riesgo-pais/ultimo', 8000).then(j => { if (j && j.fecha) { const a = (EXT.riesgoPais || []).filter(p => p[0] !== j.fecha); a.push([j.fecha, j.valor]); EXT.riesgoPais = a; } })
    ]);
  }
  return n;
}
function status(kind) {
  const dot = $('#dot'), el = $('#estado');
  dot.className = 'dot' + (kind === 'live' ? ' live' : '');
  if (kind === 'live') el.textContent = `Datos en vivo de la API del BCRA · último dato de reservas: ${fd(last('res')[0])}`;
  else if (kind === 'snap') el.textContent = `Copia de los datos oficiales del ${fd(String(GEN || '').slice(0, 10))} · reservas al ${fd(last('res')[0])}. Buscando datos en vivo…`;
  else if (kind === 'snapOnly') el.textContent = `Copia de los datos oficiales del ${fd(String(GEN || '').slice(0, 10))} · reservas al ${fd(last('res')[0])}. La API en vivo no responde desde aquí.`;
  else el.textContent = 'No se pudieron cargar los datos. Abrí la página desde un servidor (ver README) o probá más tarde.';
}
async function boot() {
  try { META = await getJSON('data/series.json'); } catch (e) { META = null; }
  let snap = false;
  try { const sn = await getJSON('data/snapshot.json', 30000); S = sn.series || {}; EXT = sn.externos || {}; GEN = sn.generado; snap = !!(S.res && S.res.length); } catch (e) { /* sin copia */ }
  if (snap) { render(); status('snap'); }
  let n = 0;
  if (META) { try { n = await live(); } catch (e) { n = 0; } }
  if (n && S.res && S.res.length) { LIVE = true; render(); status('live'); }
  else status(snap ? 'snapOnly' : 'fail');
}
/* sección activa en la navegación */
{
  const links = [...document.querySelectorAll('nav.scroll a')], map = new Map(links.map(a => [a.getAttribute('href').slice(1), a]));
  const vis = new Map();
  const io = new IntersectionObserver(ents => {
    for (const en of ents) vis.set(en.target.id, en.isIntersecting ? en.intersectionRatio : 0);
    let best = null, br = 0; for (const [k, r] of vis) if (r > br) { br = r; best = k; }
    links.forEach(a => a.classList.toggle('on', a === map.get(best)));
    const a = map.get(best), nav = a && a.parentNode;
    if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: a.offsetLeft - 40, behavior: 'smooth' });
  }, { rootMargin: '-30% 0px -55% 0px', threshold: [0, .01, .25, .5, 1] });
  for (const id of map.keys()) { const el = document.getElementById(id); if (el) io.observe(el); }
}
boot();
}
