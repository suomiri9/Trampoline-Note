// @ts-nocheck
/* eslint-disable */
// GENERATED from the Claude Training Hub sources (hub.js, muscle.js, pw.js, data.js).
// The hub is plain DOM + d3 code written against a tiny `dash` API (loader/calc/draw/data);
// health-runtime.ts provides that API here. Edit the logic in this file directly.
export function installHub(document, window, dash, d3) {
// ── hub.js ──
window.HUB = {
  SLEEP_TARGET: 8.5,
  TAGS: [
    ['alcohol', 'Alcohol'], ['late_meal', 'Ate within 2 h of bed'], ['caffeine', 'Caffeine after 3 pm'], ['screens', 'Phone in bed'],
    ['stress', 'Felt stressed'], ['sore', 'Sore or niggly'], ['sick', 'Feeling sick'], ['travel', 'Travel or jet lag'],
    ['competition', 'Competition'], ['stretch', 'Stretched or rolled'], ['hydrated', 'Drank plenty of water'], ['nap', 'Napped']
  ],
  parse: d3.utcParse('%Y-%m-%d'),
  fmtDay: d3.utcFormat('%-d %b'),
  lparse: d3.timeParse('%Y-%m-%d'),
  lfmt: d3.timeFormat('%Y-%m-%d'),
  clock: d3.timeFormat('%H:%M'),
  today() { return d3.timeFormat('%Y-%m-%d')(new Date()); },
  shift(day, n) { return HUB.lfmt(d3.timeDay.offset(HUB.lparse(day), n)); },
  rows(id) { const d = dash.data(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; },
  loading(...ids) { return ids.every((id) => dash.data(id).status === 'loading'); },
  setText(el, id, fn) {
    const d = dash.data(id);
    if (d.status === 'loading') return;
    const r = Array.isArray(d.data) ? d.data[0] : null;
    el.textContent = d.status === 'ok' && r ? fn(r) : '—';
  },
  recClass(v) { return v >= 67 ? 'ok' : v >= 34 ? 'warn' : 'bad'; },
  hm(h) { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; },
  cap(s) { return String(s || '').replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase()); },
  tip(box) {
    let t = box.querySelector('.tip');
    if (!t) { t = document.createElement('div'); t.className = 'tip'; box.appendChild(t); }
    t.hidden = true;
    return t;
  },
  place(tip, box, x, y) {
    const w = box.clientWidth;
    tip.style.left = Math.max(0, Math.min(x - 60, w - tip.offsetWidth - 4)) + 'px';
    tip.style.top = Math.max(0, y) + 'px';
  },
  failed(box, id, what) {
    const st = dash.data(id).status;
    if (st === 'ok') return false;
    if (st === 'loading' && box.firstChild) return true;
    box.replaceChildren();
    if (st !== 'loading') { const p = document.createElement('p'); p.className = 'err'; p.textContent = what + " didn't load."; box.appendChild(p); }
    return true;
  },
  empty(box, text) { box.replaceChildren(); const p = document.createElement('p'); p.className = 'err'; p.textContent = text; box.appendChild(p); }
};
HUB.day = HUB.today();
HUB.tr = { range: 30 };
HUB.jr = { dirty: false };

// ── Tabs ─────────────────────────────────────────────────────
for (const b of document.querySelectorAll('.tab')) {
  b.addEventListener('click', () => {
    for (const o of document.querySelectorAll('.tab')) { o.classList.toggle('is-on', o === b); o.setAttribute('aria-selected', String(o === b)); }
    for (const s of document.querySelectorAll('.pane')) s.hidden = s.id !== 'tab-' + b.dataset.tab;
    dash.setLink('tab-' + b.dataset.tab);
  });
}

// ── Day switcher ─────────────────────────────────────────────
HUB.DAY_DRAWS = ['dayLabel', 'dial', 'strainCoach', 'adviceSel', 'myDay', 'norm', 'normDelta', 'vitalsFlag'];
for (const b of document.querySelectorAll('.dn-btn')) {
  b.addEventListener('click', () => {
    const next = HUB.shift(HUB.day, +b.dataset.step);
    if (next > HUB.today()) return;
    HUB.day = next;
    HUB.DAY_DRAWS.forEach((n) => dash.draw(n));
  });
}
dash.draw('dayLabel', (el) => {
  const t = HUB.today();
  const d = HUB.lparse(HUB.day);
  el.textContent = (HUB.day === t ? 'Today, ' : HUB.day === HUB.shift(t, -1) ? 'Yesterday, ' : '') + d3.timeFormat('%a %-d %b')(d);
  for (const n of document.querySelectorAll('.dn-next')) n.disabled = HUB.day >= t;
});

// ── Calculations ─────────────────────────────────────────────
dash.calc('daily', {
  title: 'Day by day',
  description: 'Whoop recovery, HRV, resting heart rate, blood oxygen, skin temperature, main sleep (with deep and REM hours and respiratory rate), naps and strain joined by day, newest first.',
  inputs: ['recovery', 'sleep', 'strain'],
  fn: (recovery, sleep, strain) => {
    const by = new Map();
    const get = (d) => by.get(d) || by.set(d, { date: d, recovery: null, hrv: null, rhr: null, spo2: null, skin: null, sleep: null, perf: null, naps: 0, deep: null, rem: null, resp: null, strain: null }).get(d);
    for (const r of recovery || []) Object.assign(get(r.date), { recovery: r.recovery, hrv: r.hrv, rhr: r.rhr, spo2: r.spo2 ?? null, skin: r.skin ?? null });
    for (const s of sleep || []) Object.assign(get(s.date), { sleep: s.hours, perf: s.performance, naps: s.naps || 0, deep: s.deep ?? null, rem: s.rem ?? null, resp: s.resp ?? null });
    for (const c of strain || []) get(c.date).strain = c.strain;
    return [...by.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }
});

dash.calc('pmc', {
  title: 'Fitness, fatigue and form',
  description: 'Daily load from Whoop strain ((strain ÷ 21)² × 100, so strain 21 = 100 and 15 ≈ 51), fitness = 42-day weighted average load, fatigue = 7-day, form = yesterday\'s fitness minus fatigue as % of fitness, load ratio = 7-day ÷ 28-day average load. Newest first.',
  inputs: ['daily'],
  fn: (daily) => {
    const strain = new Map((daily || []).filter((d) => d.strain != null).map((d) => [d.date, d.strain]));
    if (!strain.size) return [];
    const p = d3.timeParse('%Y-%m-%d'), f = d3.timeFormat('%Y-%m-%d');
    const first = [...strain.keys()].sort()[0];
    const dates = d3.timeDays(p(first), d3.timeDay.offset(d3.timeDay.floor(new Date()), 1)).map(f);
    const load = dates.map((d) => { const s = strain.get(d); return s == null ? 0 : Math.round((s / 21) ** 2 * 1000) / 10; });
    const r1 = (v) => Math.round(v * 10) / 10;
    const seed = d3.mean(load.slice(0, 14)) || 0;
    let fit = seed, fat = seed;
    const out = dates.map((d, i) => {
      const form = fit - fat;
      const formPct = fit > 0 ? Math.round((form / fit) * 100) : 0;
      fit += (load[i] - fit) / 42;
      fat += (load[i] - fat) / 7;
      const a7 = d3.mean(load.slice(Math.max(0, i - 6), i + 1)), a28 = d3.mean(load.slice(Math.max(0, i - 27), i + 1));
      return { date: d, load: load[i], fitness: r1(fit), fatigue: r1(fat), form: r1(form), formPct, acwr: i >= 27 && a28 > 0 ? Math.round((a7 / a28) * 100) / 100 : null };
    });
    return out.reverse();
  }
});

dash.calc('coach', {
  title: 'Strain target',
  description: 'Recommended strain range for each day: 14–18 when recovery is 67% or more, 10–14 from 34%, 0–10 below that, one step lower when form is below −30%. Newest first.',
  inputs: ['daily', 'pmc'],
  fn: (daily, pmc) => {
    const form = new Map((pmc || []).map((r) => [r.date, r.formPct]));
    return (daily || []).filter((d) => d.recovery != null).map((d) => {
      const fp = form.has(d.date) ? form.get(d.date) : null;
      let zone = d.recovery >= 67 ? 2 : d.recovery >= 34 ? 1 : 0;
      const overreach = fp != null && fp < -30;
      if (overreach && zone > 0) zone -= 1;
      const R = [[0, 10], [10, 14], [14, 18]][zone];
      return { date: d.date, recovery: d.recovery, formPct: fp, zone: ['restore', 'maintain', 'push'][zone], low: R[0], high: R[1], strain: d.strain, overreach };
    });
  }
});

dash.calc('sleep_coach', {
  title: 'Sleep coach',
  description: 'Tonight\'s sleep need (8.5 h target, plus 0.04 h per strain point above 8 today, plus a third of the last 3 nights\' shortfall up to 1.5 h, minus naps today), bedtime for your median wake time over 7 nights, and consistency of bed and wake times over the last 4 nights.',
  inputs: ['sleep', 'strain'],
  fn: (sleep, strain) => {
    const target = HUB.SLEEP_TARGET;
    const nights = (sleep || []).filter((s) => s.start && s.end).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    if (!nights.length) return [];
    const today = d3.timeFormat('%Y-%m-%d')(new Date());
    const st = (strain || []).find((s) => s.date === today);
    const strainToday = st ? st.strain : 0;
    const debt = d3.sum(nights.slice(0, 3), (n) => Math.max(0, target - n.hours));
    const napToday = d3.sum((sleep || []).filter((s) => s.date === today), (s) => s.naps || 0);
    const strainAdd = Math.max(0, strainToday - 8) * 0.04;
    const debtAdd = Math.min(1.5, debt / 3);
    const need = Math.max(0, target + strainAdd + debtAdd - napToday);
    const mins = (iso) => { const t = new Date(iso); return t.getHours() * 60 + t.getMinutes(); };
    const shifted = (m) => (m + 360) % 1440; // minutes since 18:00, so a night doesn't wrap at midnight
    const wake = d3.median(nights.slice(0, 7), (n) => shifted(mins(n.end))) - 360;
    const bed = Math.round(wake - need * 60 - 15);
    const hm = (m) => { const v = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); };
    const last4 = nights.slice(0, 4);
    const sd = (fn) => (last4.length > 1 ? d3.deviation(last4, fn) : 0);
    const spread = (sd((n) => shifted(mins(n.start))) + sd((n) => shifted(mins(n.end)))) / 2;
    const r2 = (v) => Math.round(v * 100) / 100;
    return [{
      need: r2(need), target, strainAdd: r2(strainAdd), debtAdd: r2(debtAdd), napSub: r2(napToday), debt: r2(debt),
      strainToday: Math.round(strainToday * 10) / 10, wake: hm(wake), bedtime: hm(bed), whoopNeed: nights[0].needWhoop ?? null,
      consistency: Math.max(0, Math.min(100, Math.round(100 - spread / 1.8)))
    }];
  }
});

dash.calc('sleep_avg', {
  title: 'Sleep, 30-night average',
  description: 'Average hours of main sleep over the last 30 nights, and nights under 6 hours.',
  inputs: ['sleep'],
  fn: (sleep) => {
    const h = (sleep || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30).map((r) => +r.hours).filter((v) => Number.isFinite(v));
    if (!h.length) return [];
    return [{ avg: Math.round(d3.mean(h) * 10) / 10, under6: h.filter((v) => v < 6).length, nights: h.length }];
  }
});

dash.calc('journal_impact', {
  title: 'Journal and recovery',
  description: 'For each habit in your journal: average Whoop recovery the morning after days you ticked it, against days you logged without it.',
  inputs: ['journal', 'recovery'],
  fn: (journal, recovery) => {
    const rec = new Map((recovery || []).map((r) => [r.date, r.recovery]));
    const p = d3.timeParse('%Y-%m-%d'), f = d3.timeFormat('%Y-%m-%d');
    const out = [];
    for (const [k, label] of HUB.TAGS) {
      const w = [], wo = [];
      for (const j of journal || []) {
        const day = p(String(j.id));
        if (!day) continue;
        const next = rec.get(f(d3.timeDay.offset(day, 1)));
        if (next == null) continue;
        (j[k] ? w : wo).push(next);
      }
      if (!w.length) continue;
      out.push({
        tag: label, days: w.length, with: Math.round(d3.mean(w)),
        without: wo.length ? Math.round(d3.mean(wo)) : null,
        diff: w.length >= 3 && wo.length >= 3 ? Math.round(d3.mean(w) - d3.mean(wo)) : null
      });
    }
    return out.sort((a, b) => (a.diff ?? 0) - (b.diff ?? 0));
  }
});

// ── Today ────────────────────────────────────────────────────
HUB.dayRow = () => HUB.rows('daily').find((d) => d.date === HUB.day) || {};

dash.draw('dial', (box) => {
  if (dash.data('daily').status === 'loading' && !box.firstChild) return;
  const k = box.dataset.k;
  const r = HUB.dayRow();
  const v = r[k];
  box.setAttribute('data-where', 'date=' + HUB.day);
  const cfg = {
    perf: { max: 100, color: 'var(--c2)', fmt: (x) => x + '%', sub: r.sleep != null ? r.sleep.toFixed(1) + ' h asleep' : '' },
    recovery: { max: 100, color: v != null ? `var(--color-${HUB.recClass(v)})` : 'none', fmt: (x) => x + '%', sub: r.hrv != null ? `HRV ${r.hrv} · RHR ${r.rhr}` : '' },
    strain: { max: 21, color: 'var(--c0)', fmt: (x) => x.toFixed(1), sub: v == null ? '' : HUB.day === HUB.today() ? 'so far today' : 'of 21' }
  }[k];
  box.replaceChildren();
  const svg = d3.select(box).append('svg').attr('viewBox', '0 0 120 120').attr('role', 'img')
    .attr('aria-label', v == null ? 'No data for this day' : cfg.fmt(v) + (cfg.sub ? ', ' + cfg.sub : ''));
  const arc = d3.arc().innerRadius(45).outerRadius(55).startAngle(0).cornerRadius(5);
  const g = svg.append('g').attr('transform', 'translate(60,60)');
  g.append('path').attr('class', 'track').attr('d', arc({ endAngle: 2 * Math.PI }));
  if (v != null) g.append('path').style('fill', cfg.color).style('color', cfg.color).attr('d', arc({ endAngle: 2 * Math.PI * Math.max(0.01, Math.min(1, v / cfg.max)) }));
  svg.append('text').attr('class', 'dv').attr('x', 60).attr('y', 64).text(v == null ? '—' : cfg.fmt(v));
  svg.append('text').attr('class', 'du').attr('x', 60).attr('y', 82).text(cfg.sub);
});

dash.draw('strainCoach', (box) => {
  if (dash.data('coach').status === 'loading' && !box.firstChild) return;
  const r = HUB.rows('coach').find((d) => d.date === HUB.day);
  box.replaceChildren();
  const W = Math.max(280, box.clientWidth), H = 74, m = 10;
  const x = d3.scaleLinear().domain([0, 21]).range([m, W - m]);
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
    .attr('aria-label', r ? `Strain target ${r.low} to ${r.high}; strain ${r.strain == null ? 'not recorded' : r.strain.toFixed(1)}` : 'No strain target for this day');
  svg.append('rect').attr('class', 'sc-track').attr('x', x(0)).attr('y', 30).attr('width', x(21) - x(0)).attr('height', 12).attr('rx', 6);
  for (const t of [0, 7, 14, 21]) svg.append('text').attr('x', x(t)).attr('y', 60).attr('text-anchor', t === 0 ? 'start' : t === 21 ? 'end' : 'middle').text(t);
  if (!r) return;
  const col = `var(--color-${{ restore: 'bad', maintain: 'warn', push: 'ok' }[r.zone]})`;
  svg.append('rect').attr('x', x(r.low)).attr('y', 30).attr('width', x(r.high) - x(r.low)).attr('height', 12).attr('rx', 6).style('fill', col).style('opacity', 0.6);
  svg.append('text').attr('class', 'strong').attr('x', x((r.low + r.high) / 2)).attr('y', 20).attr('text-anchor', 'middle').text(`Target ${r.low}–${r.high}`);
  if (r.strain != null) {
    const sx = x(Math.min(21, r.strain));
    svg.append('circle').attr('cx', sx).attr('cy', 36).attr('r', 8).style('fill', 'var(--c0)').style('stroke', 'var(--color-panel)').attr('stroke-width', 2);
    svg.append('text').attr('class', 'strong').attr('x', Math.max(m + 14, Math.min(W - m - 14, sx))).attr('y', 72).attr('text-anchor', 'middle').text(r.strain.toFixed(1));
  }
});

dash.draw('adviceSel', (el) => {
  const st = dash.data('coach').status;
  const r = HUB.rows('coach').find((d) => d.date === HUB.day);
  const zone = st === 'loading' ? '' : r ? r.zone : 'none';
  for (const p of document.querySelectorAll('.advice')) {
    p.hidden = !(p.dataset.advice === zone || (p.dataset.advice === 'overreach' && r && r.overreach));
  }
});

dash.draw('myDay', (ul) => {
  if (HUB.loading('sleep', 'whoop_workouts', 'tramp_load', 'gym') && !ul.firstChild) return;
  const day = HUB.day;
  const items = [];
  const sl = HUB.rows('sleep').find((s) => s.date === day);
  if (sl) items.push({ t: new Date(sl.end), kind: 'Sleep', main: `${sl.hours.toFixed(1)} h asleep · ${sl.performance}% performance`, sub: `${HUB.clock(new Date(sl.start))} to ${HUB.clock(new Date(sl.end))}${sl.naps ? ` · plus ${sl.naps.toFixed(1)} h of naps` : ''}` });
  for (const w of HUB.rows('whoop_workouts').filter((w) => w.date === day)) {
    items.push({ t: new Date(w.start), kind: HUB.cap(w.sport), main: `${w.minutes} min · strain ${w.strain.toFixed(1)}`, sub: `${HUB.clock(new Date(w.start))} to ${HUB.clock(new Date(w.end))} · average HR ${w.avgHr}${w.hard ? ` · ${w.hard} min in zones 3–5` : ''}` });
  }
  const tr = HUB.rows('tramp_load').find((r) => r.date === day && r.skills > 0);
  if (tr) items.push({ t: new Date(tr.start), kind: 'Trampoline note', main: `${tr.skills} skills logged`, sub: 'From your training menu in Trampoline Note' });
  for (const g of HUB.rows('gym').filter((g) => g.date === day)) {
    items.push({ t: g.start ? new Date(g.start) : new Date(day + 'T22:00'), kind: 'Gym (Hevy)', main: g.title, sub: `${g.exercises} exercises · ${g.sets} sets · ${d3.format(',')(g.volume)} kg` });
  }
  items.sort((a, b) => a.t - b.t);
  ul.replaceChildren(...items.map((it) => {
    const li = document.createElement('li');
    const at = document.createElement('span'); at.className = 'at'; at.textContent = Number.isFinite(+it.t) ? HUB.clock(it.t) : '';
    const body = document.createElement('div');
    const k = document.createElement('div'); k.className = 'ak'; k.textContent = it.kind;
    const mn = document.createElement('div'); mn.className = 'am'; mn.textContent = it.main;
    const sb = document.createElement('div'); sb.className = 'sub'; sb.textContent = it.sub;
    body.append(k, mn, sb); li.append(at, body);
    return li;
  }));
  if (!items.length) { const li = document.createElement('li'); li.className = 'err'; li.textContent = 'Nothing recorded for this day yet.'; ul.appendChild(li); }
});

HUB.NORM = {
  hrv: { unit: ' ms', d: 0, better: 1 }, rhr: { unit: ' bpm', d: 0, better: -1 }, recovery: { unit: '%', d: 0, better: 1 },
  sleep: { unit: ' h', d: 1, better: 1 }, strain: { unit: '', d: 1, better: 0 },
  resp: { unit: '/min', d: 1, better: -1, abs: 0.5 }, spo2: { unit: '%', d: 1, better: 1, abs: 1 }, skin: { unit: ' °C', d: 1, better: -1, abs: 0.3 }
};
HUB.normFor = (k) => {
  const rows = HUB.rows('daily');
  const from = HUB.shift(HUB.day, -30);
  const base = d3.mean(rows.filter((r) => r.date < HUB.day && r.date >= from && r[k] != null), (r) => r[k]);
  return { v: HUB.dayRow()[k], base };
};
dash.draw('norm', (el) => {
  if (dash.data('daily').status === 'loading') return;
  const k = el.dataset.k, c = HUB.NORM[k];
  el.setAttribute('data-where', 'date=' + HUB.day);
  const { v } = HUB.normFor(k);
  el.textContent = v == null ? '—' : v.toFixed(c.d) + c.unit;
});
dash.draw('normDelta', (el) => {
  if (dash.data('daily').status === 'loading') return;
  const k = el.dataset.k, c = HUB.NORM[k];
  const { v, base } = HUB.normFor(k);
  el.className = 'delta';
  if (v == null || base == null) { el.textContent = base == null ? '—' : `Normal ${base.toFixed(c.d)}${c.unit}`; return; }
  const diff = v - base;
  const pct = base ? Math.round((diff / base) * 100) : 0;
  const small = c.abs != null ? Math.abs(diff) < c.abs : Math.abs(pct) < 3;
  const tone = c.better === 0 || small ? '' : Math.sign(diff) === c.better ? ' good' : ' badd';
  el.className = 'delta' + tone;
  el.textContent = `${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(c.d)}${c.unit} vs normal ${base.toFixed(c.d)}`;
});
dash.draw('weightNow', (el) => HUB.setText(el, 'weight', (r) => r.weight.toFixed(1) + ' kg'));
dash.draw('weightDelta', (el) => {
  const rows = HUB.rows('weight');
  if (!rows.length) { if (dash.data('weight').status !== 'loading') el.textContent = '—'; return; }
  const last = rows[0];
  const from = HUB.shift(last.date, -30);
  const base = d3.mean(rows.filter((r) => r.date < last.date && r.date >= from), (r) => r.weight);
  el.textContent = `Weighed ${HUB.fmtDay(HUB.parse(last.date))}` + (base != null ? ` · 30-day avg ${base.toFixed(1)}` : '');
});

// ── Sleep ────────────────────────────────────────────────────
dash.draw('needBig', (el) => HUB.setText(el, 'sleep_coach', (r) => HUB.hm(r.need)));
dash.draw('wakeTime', (el) => HUB.setText(el, 'sleep_coach', (r) => r.wake));
dash.draw('bedTime', (el) => HUB.setText(el, 'sleep_coach', (r) => r.bedtime));
dash.draw('debt', (el) => HUB.setText(el, 'sleep_coach', (r) => HUB.hm(r.debt)));
dash.draw('consistency', (el) => HUB.setText(el, 'sleep_coach', (r) => r.consistency + '%'));
dash.draw('sleepAvg', (el) => HUB.setText(el, 'sleep_avg', (r) => r.avg.toFixed(1) + ' h'));
dash.draw('under6', (el) => HUB.setText(el, 'sleep_avg', (r) => String(r.under6)));
dash.draw('target', (el) => { el.textContent = HUB.SLEEP_TARGET + ' h'; });
dash.draw('target2', (el) => { el.textContent = HUB.SLEEP_TARGET + ' h'; });
dash.draw('needParts', (ul) => {
  const d = dash.data('sleep_coach');
  if (d.status === 'loading') return;
  const r = Array.isArray(d.data) ? d.data[0] : null;
  if (!r) { ul.replaceChildren(); return; }
  const line = (a, b) => { const li = document.createElement('li'); const s1 = document.createElement('span'); s1.textContent = a; const s2 = document.createElement('span'); s2.textContent = b; li.append(s1, s2); return li; };
  const mins = (h) => Math.round(h * 60) + ' min';
  ul.replaceChildren(
    line('Your target', HUB.hm(r.target)),
    line(`Today's strain (${r.strainToday.toFixed(1)} so far)`, '+ ' + mins(r.strainAdd)),
    line(`Sleep debt (${HUB.hm(r.debt)} over 3 nights)`, '+ ' + mins(r.debtAdd)),
    line('Naps today', '− ' + mins(r.napSub)),
    line('Sleep need tonight', HUB.hm(r.need))
  );
  if (r.whoopNeed != null) { const li = line("Whoop's own need for last night", HUB.hm(r.whoopNeed)); li.className = 'aside'; ul.appendChild(li); }
});

// Shared time chart helper, drawn inside each chart's own drawing.
HUB.chart = function (box, opts) {
  const W = Math.max(280, box.clientWidth), H = opts.height || 210, m = { t: 10, r: opts.right ? 40 : 12, b: 26, l: 34 };
  box.replaceChildren();
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', opts.label);
  const x = d3.scaleUtc().domain(opts.xDomain || d3.extent(opts.data, (d) => d.t)).range([m.l, W - m.r]);
  if (opts.bars) { const [a, b] = x.domain(); x.domain([d3.utcHour.offset(a, -14), d3.utcHour.offset(b, 14)]); }
  const y = d3.scaleLinear().domain(opts.yDomain).nice(4).range([H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat('')).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 90))).tickFormat(d3.utcFormat('%-d %b')).tickSizeOuter(0));
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat(opts.yFmt || null)).call((g) => g.select('.domain').remove());
  return { svg, x, y, W, H, m };
};
HUB.hover = function (box, c, data, text) {
  const tip = HUB.tip(box);
  c.svg.append('rect').attr('x', c.m.l).attr('y', c.m.t).attr('width', c.W - c.m.l - c.m.r).attr('height', c.H - c.m.t - c.m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const t = c.x.invert(px);
      const d = data[d3.leastIndex(data, (e) => Math.abs(e.t - t))];
      tip.hidden = false;
      tip.textContent = text(d);
      HUB.place(tip, box, (c.x(d.t) / c.W) * box.clientWidth, 0);
    })
    .on('pointerleave', () => { tip.hidden = true; });
};

dash.draw('sleepChart', (box) => {
  if (HUB.failed(box, 'sleep', 'Whoop sleep')) return;
  const data = HUB.rows('sleep').slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30).map((r) => ({ ...r, t: HUB.parse(r.date) })).reverse();
  if (!data.length) return HUB.empty(box, 'No sleep recorded yet.');
  const c = HUB.chart(box, { data, bars: true, yDomain: [0, Math.max(10, d3.max(data, (d) => d.hours + (d.naps || 0)))], label: `Hours asleep each night for the last ${data.length} nights, with naps, against the ${HUB.SLEEP_TARGET} hour target`, yFmt: (v) => v + 'h' });
  const bw = Math.max(3, ((c.W - c.m.l - c.m.r) / (data.length + 1)) * 0.7);
  const segs = [];
  for (const d of data) {
    const st = d.deep != null && d.rem != null && d.light != null ? [['deep', d.deep], ['rem', d.rem], ['light', d.light]] : [['main', d.hours]];
    let y0 = 0;
    for (const [k, v] of st) { segs.push({ t: d.t, k, y0, y1: y0 + v }); y0 += v; }
  }
  c.svg.selectAll('rect.s').data(segs).join('rect').attr('class', 's').attr('x', (d) => c.x(d.t) - bw / 2).attr('width', bw)
    .attr('y', (d) => c.y(d.y1)).attr('height', (d) => Math.max(0, c.y(d.y0) - c.y(d.y1) - 0.5))
    .style('fill', (d) => `var(--st-${d.k})`);
  c.svg.selectAll('rect.n').data(data.filter((d) => d.naps > 0)).join('rect').attr('class', 'n').attr('x', (d) => c.x(d.t) - bw / 2).attr('width', bw)
    .attr('y', (d) => c.y(d.hours + d.naps)).attr('height', (d) => Math.max(0, c.y(d.hours) - c.y(d.hours + d.naps) - 1)).attr('rx', 1.5)
    .style('fill', `color-mix(in srgb, ${'var(--c2)'} 45%, var(--color-panel))`);
  c.svg.append('line').attr('x1', c.m.l).attr('x2', c.W - c.m.r).attr('y1', c.y(HUB.SLEEP_TARGET)).attr('y2', c.y(HUB.SLEEP_TARGET))
    .style('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '5 4').attr('stroke-width', 1.5);
  HUB.hover(box, c, data, (d) => `${HUB.fmtDay(d.t)} · ${d.hours.toFixed(1)} h${d.deep != null ? ` (deep ${d.deep.toFixed(1)}, REM ${d.rem.toFixed(1)}, light ${d.light.toFixed(1)})` : ''} · ${d.performance}%${d.naps ? ` · naps ${d.naps.toFixed(1)} h` : ''}`);
});
dash.draw('swDeep', (el) => { el.style.background = 'var(--st-deep)'; });
dash.draw('swRem', (el) => { el.style.background = 'var(--st-rem)'; });
dash.draw('swLight', (el) => { el.style.background = 'var(--st-light)'; });
dash.draw('swAwake', (el) => { el.style.background = 'var(--st-awake)'; });

// Last night's stages (newest main sleep)
HUB.lastNight = () => HUB.rows('sleep')[0] || null;
dash.draw('lastNightDate', (el) => HUB.setText(el, 'sleep', (r) => 'Woke ' + d3.timeFormat('%a %-d %b, %H:%M')(new Date(r.end))));
dash.draw('stage', (el) => HUB.setText(el, 'sleep', (r) => {
  const v = r[el.dataset.k];
  return v == null ? '—' : HUB.hm(v);
}));
dash.draw('stagePct', (el) => HUB.setText(el, 'sleep', (r) => {
  const v = r[el.dataset.k];
  return v == null || !r.hours ? '—' : Math.round((v / r.hours) * 100) + '% of sleep';
}));
dash.draw('stageBar', (box) => {
  const r = HUB.lastNight();
  if (dash.data('sleep').status === 'loading' && !box.firstChild) return;
  box.replaceChildren();
  if (!r || r.deep == null) return;
  const parts = [['deep', r.deep], ['rem', r.rem], ['light', r.light], ['awake', r.awake || 0]];
  const tot = d3.sum(parts, (p) => p[1]) || 1;
  for (const [k, v] of parts) {
    const seg = document.createElement('span');
    seg.style.flexGrow = String(v / tot);
    seg.style.background = `var(--st-${k})`;
    box.appendChild(seg);
  }
});
dash.draw('sleepStat', (el) => HUB.setText(el, 'sleep', (r) => {
  const k = el.dataset.k, v = r[k];
  if (v == null) return '—';
  return k === 'efficiency' ? v + '%' : k === 'needWhoop' ? HUB.hm(v) : k === 'resp' ? v.toFixed(1) + '/min' : String(v);
}));

// Night vitals flag: breathing rate and skin temperature both up on normal
dash.draw('vitalsFlag', (el) => {
  if (dash.data('daily').status === 'loading') return;
  const up = (k, by) => { const { v, base } = HUB.normFor(k); return v != null && base != null && v - base >= by; };
  const r = HUB.dayRow();
  const has = r.resp != null || r.skin != null;
  const flag = has && ((up('resp', 1) && up('skin', 0.3)) || up('resp', 1.5) || up('skin', 0.6));
  for (const p of document.querySelectorAll('.vitals-msg')) p.hidden = !has || (p.dataset.flag === 'up') !== flag;
});
dash.draw('swNap', (el) => { el.style.background = `color-mix(in srgb, ${'var(--c2)'} 45%, var(--color-panel))`; });

dash.draw('sleepTimes', (box) => {
  if (HUB.failed(box, 'sleep', 'Whoop sleep')) return;
  const rows = HUB.rows('sleep').filter((r) => r.start && r.end).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 21);
  if (!rows.length) return HUB.empty(box, 'No sleep times recorded yet.');
  const data = rows.map((r) => {
    const base = d3.timeHour.offset(HUB.lparse(r.date), -6); // 18:00 the evening before
    return { ...r, a: (new Date(r.start) - base) / 6e4, b: (new Date(r.end) - base) / 6e4 };
  });
  const W = Math.max(280, box.clientWidth), m = { t: 6, r: 12, b: 24, l: 52 }, row = 14, H = m.t + m.b + row * data.length;
  box.replaceChildren();
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `Falling-asleep and waking times for the last ${data.length} nights`);
  const x = d3.scaleLinear().domain([Math.min(0, d3.min(data, (d) => d.a)), Math.max(1440, d3.max(data, (d) => d.b))]).range([m.l, W - m.r]);
  const y = d3.scaleBand().domain(data.map((d) => d.date)).range([m.t, H - m.b]).padding(0.25);
  const step = W < 560 ? 360 : 180;
  const ticks = d3.range(Math.ceil(x.domain()[0] / step) * step, x.domain()[1] + 1, step);
  const lab = (v) => String((((Math.round(v / 60) + 18) % 24) + 24) % 24).padStart(2, '0') + ':00';
  svg.append('g').attr('class', 'grid').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).tickValues(ticks).tickSize(-(H - m.t - m.b)).tickFormat(lab)).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickSize(0).tickPadding(6).tickFormat((d) => d3.timeFormat('%a %-d')(HUB.lparse(d)))).call((g) => g.select('.domain').remove());
  svg.selectAll('rect.b').data(data).join('rect').attr('class', 'b').attr('x', (d) => x(d.a)).attr('width', (d) => Math.max(2, x(d.b) - x(d.a)))
    .attr('y', (d) => y(d.date)).attr('height', y.bandwidth()).attr('rx', 3).style('fill', 'var(--c2)');
  const tip = HUB.tip(box);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [, py] = d3.pointer(ev);
      const d = data[Math.max(0, Math.min(data.length - 1, Math.floor((py - m.t) / y.step())))];
      tip.hidden = false;
      tip.textContent = `${d3.timeFormat('%a %-d %b')(HUB.lparse(d.date))} · ${HUB.clock(new Date(d.start))} to ${HUB.clock(new Date(d.end))} · ${d.hours.toFixed(1)} h`;
      HUB.place(tip, box, (x(d.a) / W) * box.clientWidth, (y(d.date) / H) * box.clientHeight - 30);
    })
    .on('pointerleave', () => { tip.hidden = true; });
});

// ── Training: fitness, fatigue, form ─────────────────────────
dash.draw('pmcVal', (el) => HUB.setText(el, 'pmc', (r) => {
  const v = r[el.dataset.k];
  if (v == null) return '—';
  return el.dataset.k === 'formPct' ? (v > 0 ? '+' : '') + v + '%' : el.dataset.k === 'acwr' ? v.toFixed(2) : String(Math.round(v));
}));
dash.draw('formZone', (el) => HUB.setText(el, 'pmc', (r) => (r.formPct > 10 ? 'Fresh' : r.formPct >= -10 ? 'Balanced' : r.formPct >= -30 ? 'Building' : 'Overreaching')));
dash.draw('acwrZone', (el) => HUB.setText(el, 'pmc', (r) => (r.acwr == null ? 'Needs 4 weeks of data' : r.acwr < 0.8 ? 'Lighter than usual' : r.acwr <= 1.3 ? 'In the safe zone' : r.acwr <= 1.5 ? 'Rising fast' : 'Big jump in load')));
dash.draw('swFit', (el) => { el.style.background = 'var(--c0)'; });
dash.draw('swFat', (el) => { el.style.background = 'var(--c1)'; });
dash.draw('swForm', (el) => { el.style.background = 'var(--c3)'; });

dash.draw('pmcChart', (box) => {
  if (HUB.failed(box, 'pmc', 'Fitness and fatigue')) return;
  const data = HUB.rows('pmc').map((r) => ({ ...r, t: HUB.parse(r.date) })).reverse();
  if (!data.length) return HUB.empty(box, 'No Whoop strain yet.');
  const W = Math.max(280, box.clientWidth), m = { t: 10, r: 40, b: 26, l: 34 }, H1 = 170, H2 = 90, gap = 12, H = H1 + gap + H2 + m.b;
  box.replaceChildren();
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Fitness and fatigue lines, and form bars, for the last 90 days');
  const x = d3.scaleUtc().domain(d3.extent(data, (d) => d.t)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(data, (d) => Math.max(d.fitness, d.fatigue)) * 1.1]).nice(4).range([H1, m.t]);
  const yf = d3.scaleLinear().domain([Math.min(-40, d3.min(data, (d) => d.formPct)), Math.max(20, d3.max(data, (d) => d.formPct))]).nice(4).range([H1 + gap + H2, H1 + gap]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r))).call((g) => g.select('.domain').remove());
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(yf).ticks(3).tickSize(-(W - m.l - m.r)).tickFormat((v) => v + '%')).call((g) => g.select('.domain').remove());
  svg.append('rect').attr('x', m.l).attr('width', W - m.l - m.r).attr('y', yf(-10)).attr('height', yf(-30) - yf(-10)).style('fill', 'var(--color-ok)').style('opacity', 0.08);
  svg.append('g').attr('transform', `translate(0,${H1 + gap + H2})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 90))).tickFormat(d3.utcFormat('%-d %b')).tickSizeOuter(0));
  svg.append('path').datum(data).attr('fill', 'none').style('stroke', 'var(--c1)').attr('stroke-width', 1.5).attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.fatigue)));
  svg.append('path').datum(data).attr('fill', 'none').style('stroke', 'var(--c0)').attr('stroke-width', 2.5).attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.fitness)));
  const bw = Math.max(1, ((W - m.l - m.r) / data.length) * 0.7);
  svg.selectAll('rect.f').data(data).join('rect').attr('class', 'f').attr('x', (d) => x(d.t) - bw / 2).attr('width', bw)
    .attr('y', (d) => yf(Math.max(0, d.formPct))).attr('height', (d) => Math.abs(yf(d.formPct) - yf(0)))
    .style('fill', (d) => (d.formPct < -30 ? 'var(--color-bad)' : 'var(--c3)'));
  const tip = HUB.tip(box);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const t = x.invert(px);
      const d = data[d3.leastIndex(data, (e) => Math.abs(e.t - t))];
      tip.hidden = false;
      tip.textContent = `${HUB.fmtDay(d.t)} · load ${Math.round(d.load)} · fitness ${Math.round(d.fitness)} · fatigue ${Math.round(d.fatigue)} · form ${d.formPct}%`;
      HUB.place(tip, box, (x(d.t) / W) * box.clientWidth, 0);
    })
    .on('pointerleave', () => { tip.hidden = true; });
});

dash.draw('strainChart', (box) => {
  if (HUB.failed(box, 'daily', 'Whoop strain')) return;
  const from = HUB.shift(HUB.today(), -29);
  const data = HUB.rows('daily').filter((r) => r.strain != null && r.date >= from).map((r) => ({ ...r, t: HUB.parse(r.date) })).reverse();
  if (!data.length) return HUB.empty(box, 'No strain in the last 30 days.');
  const c = HUB.chart(box, { data, bars: true, xDomain: [HUB.parse(from), HUB.parse(HUB.today())], yDomain: [0, 21], label: 'Whoop strain each day for the last 30 days', height: 180 });
  const bw = Math.max(3, ((c.W - c.m.l - c.m.r) / 31) * 0.7);
  c.svg.selectAll('rect.b').data(data).join('rect').attr('class', 'b').attr('x', (d) => c.x(d.t) - bw / 2).attr('width', bw)
    .attr('y', (d) => c.y(d.strain)).attr('height', (d) => c.y(0) - c.y(d.strain)).attr('rx', 1.5).style('fill', 'var(--c0)');
  c.svg.selectAll('circle.r').data(data.filter((d) => d.recovery != null)).join('circle').attr('class', 'r').attr('r', 3)
    .attr('cx', (d) => c.x(d.t)).attr('cy', c.y(21) - 2).style('fill', (d) => `var(--color-${HUB.recClass(d.recovery)})`);
  HUB.hover(box, c, data, (d) => `${HUB.fmtDay(d.t)} · strain ${d.strain.toFixed(1)}${d.recovery != null ? ` · recovery ${d.recovery}%` : ''}`);
});

// ── Trends ───────────────────────────────────────────────────
for (const b of document.querySelectorAll('.tr-tab')) {
  b.addEventListener('click', () => {
    HUB.tr.range = +b.dataset.range;
    for (const o of document.querySelectorAll('.tr-tab')) { o.classList.toggle('is-on', o === b); o.setAttribute('aria-selected', String(o === b)); }
    dash.draw('trend');
  });
}
HUB.METRICS = {
  recovery: { src: 'daily', f: 'recovery', unit: '%', d: 0, better: 1 },
  hrv: { src: 'daily', f: 'hrv', unit: ' ms', d: 0, better: 1 },
  rhr: { src: 'daily', f: 'rhr', unit: ' bpm', d: 0, better: -1 },
  sleep: { src: 'daily', f: 'sleep', unit: ' h', d: 1, better: 1 },
  perf: { src: 'daily', f: 'perf', unit: '%', d: 0, better: 1 },
  strain: { src: 'daily', f: 'strain', unit: '', d: 1, better: 0 },
  deep: { src: 'daily', f: 'deep', unit: ' h', d: 1, better: 1 },
  rem: { src: 'daily', f: 'rem', unit: ' h', d: 1, better: 1 },
  resp: { src: 'daily', f: 'resp', unit: '/min', d: 1, better: -1 },
  spo2: { src: 'daily', f: 'spo2', unit: '%', d: 1, better: 1 },
  skills: { src: 'daily_load', f: 'skills', unit: '', d: 0, better: 0, keep: (r) => r.skills > 0 },
  weight: { src: 'weight', f: 'weight', unit: ' kg', d: 1, better: 0 },
  tof: { src: 'scores', f: 'tof', unit: ' s', d: 2, better: 1, keep: (r) => r.tof > 0 && !r.synchro }
};
dash.draw('trend', (box) => {
  const c = HUB.METRICS[box.dataset.metric];
  if (!c || HUB.failed(box, c.src, 'This metric')) return;
  const n = HUB.tr.range, today = HUB.today();
  const from = HUB.shift(today, -(n - 1)), prevFrom = HUB.shift(today, -(2 * n - 1));
  const all = HUB.rows(c.src).filter((r) => r[c.f] != null && (!c.keep || c.keep(r)));
  const cur = all.filter((r) => r.date >= from && r.date <= today).map((r) => ({ ...r, t: HUB.parse(r.date) })).sort((a, b) => a.t - b.t);
  const prev = all.filter((r) => r.date >= prevFrom && r.date < from);
  box.replaceChildren();
  if (!cur.length) return HUB.empty(box, `No readings in the last ${n} days.`);
  const avg = d3.mean(cur, (r) => r[c.f]), pavg = prev.length ? d3.mean(prev, (r) => r[c.f]) : null;
  const head = document.createElement('div'); head.className = 'head';
  const big = document.createElement('span'); big.className = 'big'; big.textContent = avg.toFixed(c.d) + c.unit;
  head.appendChild(big);
  if (pavg != null) {
    const diff = avg - pavg;
    const dl = document.createElement('span');
    const tone = c.better === 0 || Math.abs(diff) < Math.abs(pavg) * 0.02 ? '' : Math.sign(diff) === c.better ? ' good' : ' badd';
    dl.className = 'delta' + tone;
    dl.textContent = `${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(c.d)}${c.unit} vs previous ${n} days`;
    head.appendChild(dl);
  }
  box.appendChild(head);
  const holder = document.createElement('div'); holder.style.position = 'relative'; box.appendChild(holder);
  const W = Math.max(240, box.clientWidth), H = 130, m = { t: 8, r: 8, b: 22, l: 34 };
  const svg = d3.select(holder).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${box.dataset.metric} over the last ${n} days`);
  const x = d3.scaleUtc().domain([HUB.parse(from), HUB.parse(today)]).range([m.l, W - m.r]);
  const [lo, hi] = d3.extent(cur, (r) => r[c.f]);
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.05 || 1;
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice(3).range([H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(3).tickSize(-(W - m.l - m.r))).call((g) => g.select('.domain').remove());
  svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 80))).tickFormat(d3.utcFormat(n === 7 ? '%a' : '%-d %b')).tickSizeOuter(0));
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(avg)).attr('y2', y(avg)).style('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '4 3');
  svg.append('path').datum(cur).attr('fill', 'none').style('stroke', 'var(--c0)').attr('stroke-width', 2).attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d[c.f])));
  svg.selectAll('circle').data(cur).join('circle').attr('r', cur.length > 40 ? 1.8 : 3).attr('cx', (d) => x(d.t)).attr('cy', (d) => y(d[c.f])).style('fill', 'var(--c0)');
  const tip = HUB.tip(holder);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const t = x.invert(px);
      const d = cur[d3.leastIndex(cur, (e) => Math.abs(e.t - t))];
      tip.hidden = false;
      tip.textContent = `${HUB.fmtDay(d.t)} · ${(+d[c.f]).toFixed(c.d)}${c.unit}`;
      HUB.place(tip, holder, (x(d.t) / W) * holder.clientWidth, 0);
    })
    .on('pointerleave', () => { tip.hidden = true; });
});

// ── Journal ──────────────────────────────────────────────────
HUB.jrDay = (form) => {
  const inp = form.querySelector('.jr-date');
  const v = inp && inp.value;
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= HUB.today() && v >= '2025-01-01' ? v : null;
};
for (const form of document.querySelectorAll('.jr-form')) {
  for (const inp of form.querySelectorAll('.jr-date')) inp.value = HUB.today();
  form.addEventListener('input', (e) => {
    if (e.target.classList.contains('jr-date')) return;
    HUB.jr.dirty = true;
    for (const p of form.querySelectorAll('.jr-ok, .jr-bad')) p.hidden = true;
  });
  form.addEventListener('change', (e) => {
    if (!e.target.classList.contains('jr-date')) return;
    HUB.jr.dirty = false;
    for (const p of form.querySelectorAll('.jr-ok, .jr-bad')) p.hidden = true;
    dash.draw('journalSync');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const day = HUB.jrDay(form);
    let ok = !!day;
    if (day) {
      const row = { at: new Date().toISOString() };
      for (const cb of form.querySelectorAll('input[type=checkbox]')) row[cb.name] = cb.checked;
      const note = form.querySelector('.jr-note');
      row.note = note ? note.value.slice(0, 300) : '';
      try {
        await HUB.saveJournal(day, row);
      } catch { ok = false; }
    }
    if (ok) HUB.jr.dirty = false;
    for (const p of form.querySelectorAll('.jr-ok')) p.hidden = !ok;
    for (const p of form.querySelectorAll('.jr-bad')) p.hidden = ok;
  });
}
dash.draw('journalSync', (el) => {
  const st = dash.data('journal').status;
  if (st === 'loading') return;
  const form = el.closest('.jr-form');
  const day = form ? HUB.jrDay(form) : null;
  const row = day ? HUB.rows('journal').find((r) => r.id === day) : null;
  el.textContent = !day ? 'Pick a day up to today.' : row ? 'Logged · you can change it' : 'Not logged yet';
  if (!form || HUB.jr.dirty) return;
  for (const cb of form.querySelectorAll('input[type=checkbox]')) cb.checked = !!(row && row[cb.name]);
  for (const t of form.querySelectorAll('.jr-note')) t.value = (row && row.note) || '';
});
dash.draw('impactRows', (tb) => {
  const d = dash.data('journal_impact');
  if (d.status === 'loading') return;
  const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.tag;
    const cells = [r.tag, r.days, r.with + '%', r.without == null ? '—' : r.without + '%', r.diff == null ? 'Need more days' : (r.diff > 0 ? '+' : '') + r.diff + ' pts'];
    cells.forEach((v, i) => {
      const td = document.createElement('td'); td.textContent = String(v);
      if (i > 0) td.className = 'num';
      if (i === 4 && r.diff != null && Math.abs(r.diff) >= 5) td.classList.add(r.diff > 0 ? 'ok' : 'bad');
      tr.appendChild(td);
    });
    return tr;
  }));
  if (!rows.length) {
    const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 5; td.className = 'err';
    td.textContent = d.status === 'ok' ? 'No entries yet. Log a few days above and this fills in.' : "Your journal didn't load.";
    tr.appendChild(td); tb.appendChild(tr);
  }
});
dash.draw('journalRows', (ul) => {
  const d = dash.data('journal');
  if (d.status === 'loading') return;
  const label = new Map(HUB.TAGS);
  const rows = HUB.rows('journal').filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.id))).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 14);
  ul.replaceChildren(...rows.map((r) => {
    const li = document.createElement('li');
    const at = document.createElement('span'); at.className = 'at'; at.textContent = d3.timeFormat('%-d %b')(HUB.lparse(r.id));
    const body = document.createElement('div');
    const k = document.createElement('div'); k.className = 'am';
    const ticked = HUB.TAGS.filter(([key]) => r[key]).map(([key]) => label.get(key));
    k.textContent = ticked.length ? ticked.join(' · ') : 'Nothing ticked';
    body.appendChild(k);
    if (r.note) { const n = document.createElement('div'); n.className = 'sub'; n.textContent = String(r.note); body.appendChild(n); }
    li.append(at, body);
    return li;
  }));
  if (!rows.length) { const li = document.createElement('li'); li.className = 'err'; li.textContent = d.status === 'ok' ? 'No entries yet.' : "Your journal didn't load."; ul.appendChild(li); }
});

// ── muscle.js ──
// ── Muscle load (gym + trampoline) ───────────────────────────
HUB.ml = { range: 7, mode: 'load' };
HUB.ML_DRAWS = ['rangeLabel', 'muscleBody', 'bodyLegend', 'volBars', 'setBars', 'skillBars'];

for (const b of document.querySelectorAll('.ml-tab')) {
  b.addEventListener('click', () => {
    HUB.ml.range = +b.dataset.range;
    for (const o of document.querySelectorAll('.ml-tab')) { o.classList.toggle('is-on', o === b); o.setAttribute('aria-selected', String(o === b)); }
    HUB.ML_DRAWS.forEach((n) => dash.draw(n));
  });
}
for (const b of document.querySelectorAll('.ml-modebtn')) {
  b.addEventListener('click', () => {
    HUB.ml.mode = b.dataset.mode;
    for (const o of document.querySelectorAll('.ml-modebtn')) o.classList.toggle('is-on', o === b);
    HUB.ML_DRAWS.forEach((n) => dash.draw(n));
  });
}

dash.calc('muscle_status', {
  title: 'Muscle load and recovery',
  description: 'Gym working sets plus estimated trampoline sets per muscle over 7, 30 and 90 days, and an estimate of how recovered each muscle is now.',
  inputs: ['muscle_sets', 'tramp_load'],
  fn: (gymSets, trampSets) => {
    const muscleSets = [...(gymSets || []), ...(trampSets || [])];
    const BIG = ['quadriceps', 'hamstrings', 'glutes', 'lower_back', 'lats', 'upper_back', 'chest'];
    const FULL = 6; // sets still inside their window that count as fully loaded
    const now = Date.now(), H = 3600e3;
    const by = new Map();
    for (const r of muscleSets) {
      const m = r.muscle || 'other';
      const t = Date.parse(r.start);
      if (!Number.isFinite(t)) continue;
      const age = (now - t) / H;
      const win = BIG.includes(m) ? 72 : 48;
      const g = by.get(m) || { key: m, load: 0, sets7: 0, sets30: 0, sets90: 0, tramp7: 0, tramp30: 0, tramp90: 0, lastT: 0 };
      const tr = r.source === 'trampoline';
      g.load += r.sets * Math.max(0, 1 - age / win);
      if (age <= 24 * 7) { g.sets7 += r.sets; if (tr) g.tramp7 += r.sets; }
      if (age <= 24 * 30) { g.sets30 += r.sets; if (tr) g.tramp30 += r.sets; }
      if (age <= 24 * 90) { g.sets90 += r.sets; if (tr) g.tramp90 += r.sets; }
      g.lastT = Math.max(g.lastT, t);
      by.set(m, g);
    }
    return [...by.values()]
      .filter((g) => g.sets90 > 0)
      .map((g) => ({
        key: g.key,
        muscle: g.key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        recovery: Math.round(Math.max(0, 100 - (g.load / FULL) * 100)),
        sets7: Math.round(g.sets7), sets30: Math.round(g.sets30), sets90: Math.round(g.sets90),
        tramp7: Math.round(g.tramp7), tramp30: Math.round(g.tramp30), tramp90: Math.round(g.tramp90),
        last: new Date(g.lastT).toISOString().slice(0, 10)
      }))
      .sort((a, b) => a.recovery - b.recovery || b.sets30 - a.sets30);
  }
});

dash.calc('daily_load', {
  title: 'Training load per day',
  description: 'Gym working sets, total weight lifted (kg × reps), trampoline skills and estimated trampoline sets on each training day in the last 90 days.',
  inputs: ['muscle_sets', 'tramp_load'],
  fn: (gymSets, trampSets) => {
    const by = new Map();
    const get = (date) => by.get(date) || by.set(date, { date, gym: 0, tramp: 0, sets: 0, volume: 0, skills: 0 }).get(date);
    for (const r of gymSets || []) { const g = get(r.date); g.gym += r.sets; g.volume += r.volume || 0; }
    // Trampoline: one estimated set per calf set-equivalent, the muscle every skill loads.
    for (const r of trampSets || []) { const g = get(r.date); g.skills += r.skills || 0; if (r.muscle === 'calves') g.tramp += r.sets; }
    return [...by.values()]
      .map((g) => ({ ...g, tramp: Math.round(g.tramp * 10) / 10, sets: Math.round((g.gym + g.tramp) * 10) / 10, volume: Math.round(g.volume) }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }
});

HUB.rangeDays = () => {
  const end = d3.utcDay.floor(new Date());
  const start = d3.utcDay.offset(end, -(HUB.ml.range - 1));
  return { start, end };
};
dash.draw('rangeLabel', (el) => {
  const { start, end } = HUB.rangeDays();
  const f = d3.utcFormat('%b %-d');
  el.textContent = `${f(start)} – ${f(end)}`;
});

HUB.ANATOMY = (() => {
  const mir = (pts) => pts.map(([x, y]) => [200 - x, y]);
  const sil = [[92,50],[86,58],[72,62],[60,66],[52,76],[49,94],[48,118],[46,140],[44,160],[41,178],[40,190],[44,198],[50,196],[53,184],[56,160],[60,140],[64,118],[67,104],[69,128],[70,150],[69,170],[67,200],[68,230],[71,260],[72,290],[73,320],[72,352],[68,366],[72,374],[86,374],[90,366],[90,340],[92,300],[94,262],[96,226],[98,196],[100,190]];
  const silhouette = [...sil, ...mir(sil).reverse()];
  const front = {
    shoulders: [[72,64],[62,68],[54,80],[52,98],[58,98],[66,88],[76,76]],
    chest: [[78,72],[97,72],[98,84],[96,98],[84,102],[72,96],[68,86]],
    biceps: [[54,102],[61,100],[65,112],[64,130],[58,136],[52,126],[51,112]],
    forearms: [[50,140],[59,138],[61,152],[57,176],[51,180],[46,164],[47,150]],
    abs1: [[88,106],[98,106],[98,121],[88,122]],
    abs2: [[88,125],[98,124],[98,140],[88,140]],
    abs3: [[88,143],[98,143],[98,162],[90,160]],
    obliques: [[74,104],[86,108],[87,140],[84,160],[77,150],[72,126]],
    abductors: [[72,158],[82,164],[82,184],[75,192],[70,176]],
    adductors: [[93,176],[99,182],[98,214],[93,232],[88,208]],
    quadriceps: [[76,190],[86,178],[92,200],[92,238],[88,262],[80,266],[73,246],[71,214]],
    calves: [[75,282],[86,280],[89,302],[87,336],[81,350],[75,332],[73,302]]
  };
  const back = {
    traps: null,
    shoulders: front.shoulders,
    upper_back: [[78,76],[94,80],[96,100],[86,104],[72,94]],
    lats: [[70,98],[84,106],[96,114],[96,132],[88,150],[78,152],[70,128]],
    lower_back: [[89,136],[98,138],[98,162],[92,166],[86,156]],
    triceps: [[54,102],[61,100],[65,112],[64,130],[58,136],[52,126],[51,112]],
    forearms: front.forearms,
    glutes: [[80,164],[97,166],[98,186],[94,202],[80,204],[71,192],[71,174]],
    hamstrings: [[75,208],[92,206],[94,234],[90,262],[82,268],[75,248],[71,226]],
    calves: [[73,280],[88,278],[92,300],[88,326],[80,338],[73,320],[71,296]]
  };
  const trapsPts = [[100,50],[110,58],[124,66],[110,76],[105,98],[100,108],[95,98],[90,76],[76,66],[90,58]];
  const shapes = [];
  const add = (key, pts, dx) => shapes.push({ key, pts: pts.map(([x, y]) => [x + dx, y]) });
  for (const [k, pts] of Object.entries(front)) { const key = k === 'obliques' || k.startsWith('abs') ? 'abdominals' : k; add(key, pts, 0); add(key, mir(pts), 0); }
  for (const [k, pts] of Object.entries(back)) {
    if (k === 'traps') { add('traps', trapsPts, 200); continue; }
    add(k, pts, 200); add(k, mir(pts), 200);
  }
  return { silhouette, shapes };
})();

dash.draw('muscleBody', (box) => {
  const d = dash.data('muscle_status');
  if (d.status === 'loading' && !box.firstChild) return;
  const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  const by = new Map(rows.map((r) => [r.key, r]));
  const sk = 'sets' + HUB.ml.range;
  const maxSets = d3.max(rows, (r) => r[sk]) || 1;
  const loadColor = (n) => `color-mix(in srgb, ${'var(--c0)'} ${Math.round(35 + 65 * Math.min(1, n / maxSets))}%, var(--color-panel))`;
  box.replaceChildren();
  const svg = d3.select(box).append('svg').attr('viewBox', '0 0 400 392').attr('role', 'img')
    .attr('aria-label', 'Front and back body diagram, muscles colored by ' + (HUB.ml.mode === 'load' ? 'sets in the selected range' : 'estimated recovery'));
  const curve = d3.line().curve(d3.curveCatmullRomClosed.alpha(0.5));
  for (const dx of [0, 200]) {
    svg.append('ellipse').attr('class', 'sil').attr('cx', 100 + dx).attr('cy', 30).attr('rx', 15).attr('ry', 19);
    svg.append('path').attr('class', 'sil').attr('d', curve(HUB.ANATOMY.silhouette.map(([x, y]) => [x + dx, y])));
  }
  svg.append('text').attr('class', 'vlabel').attr('x', 100).attr('y', 390).text('FRONT');
  svg.append('text').attr('class', 'vlabel').attr('x', 300).attr('y', 390).text('BACK');
  const tip = HUB.tip(box);
  for (const s of HUB.ANATOMY.shapes) {
    const r = by.get(s.key);
    const n = r ? r[sk] : 0;
    const p = svg.append('path').attr('d', curve(s.pts)).attr('data-k', s.key);
    let active = false;
    if (HUB.ml.mode === 'load' && n > 0) { p.style('fill', loadColor(n)); active = true; }
    if (HUB.ml.mode === 'recovery' && r && r.sets30 > 0) { p.style('fill', 'var(--color-' + HUB.recClass(r.recovery) + ')'); active = true; }
    p.attr('class', 'm' + (active ? '' : ' idle'))
      .on('pointerenter', (ev) => {
        const name = s.key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
        tip.hidden = false;
        tip.textContent = r
          ? `${r.muscle} · ${n} sets in ${HUB.ml.range} days${r['tramp' + HUB.ml.range] ? ` (${r['tramp' + HUB.ml.range]} from trampoline)` : ''} · ${r.recovery}% recovered`
          : `${name} · not trained in 90 days`;
        const bb = box.getBoundingClientRect(), eb = ev.currentTarget.getBoundingClientRect();
        HUB.place(tip, box, eb.left - bb.left + 20, eb.top - bb.top - 32);
        svg.selectAll(`[data-k="${s.key}"]`).classed('on', true);
      })
      .on('pointerleave', () => { tip.hidden = true; svg.selectAll('.m').classed('on', false); });
  }
  if (d.status === 'error') { const e = document.createElement('p'); e.className = 'err'; e.textContent = "Muscle load didn't load."; box.appendChild(e); }
});

dash.draw('bodyLegend', (el) => {
  el.replaceChildren();
  const item = (bg, text) => { const s = document.createElement('span'); const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = bg; s.append(sw, text); el.appendChild(s); };
  if (HUB.ml.mode === 'load') {
    const s = document.createElement('span');
    const ramp = document.createElement('span'); ramp.className = 'ramp';
    ramp.style.background = `linear-gradient(90deg, color-mix(in srgb, ${'var(--c0)'} 35%, var(--color-panel)), ${'var(--c0)'})`;
    s.append('Fewer sets', ramp, 'More sets');
    el.appendChild(s);
    item('color-mix(in srgb, var(--color-fg) 24%, var(--color-panel))', 'Not trained');
  } else {
    item('var(--color-ok)', 'Recovered');
    item('var(--color-warn)', 'Recovering');
    item('var(--color-bad)', 'Loaded');
    item('color-mix(in srgb, var(--color-fg) 24%, var(--color-panel))', 'Not trained in 30 days');
  }
});

// Bars for the selected range: one bar per day (7 and 30 days) or per week (90 days).
HUB.bars = (box, field, label, fmt, unit) => {
  const d = dash.data('daily_load');
  if (d.status === 'loading' && !box.firstChild) return;
  box.replaceChildren();
  if (d.status === 'error') { const e = document.createElement('p'); e.className = 'err'; e.textContent = label + " didn't load."; box.appendChild(e); return; }
  const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  const { start, end } = HUB.rangeDays();
  const weekly = HUB.ml.range === 90;
  const step = weekly ? d3.utcMonday : d3.utcDay;
  const stack = Array.isArray(field) ? field : [{ key: field, color: 'var(--c0)' }];
  const buckets = (weekly ? d3.utcMondays(d3.utcMonday.floor(start), d3.utcDay.offset(end, 1)) : d3.utcDays(start, d3.utcDay.offset(end, 1)))
    .map((t) => ({ t, v: 0, parts: stack.map(() => 0) }));
  const idx = new Map(buckets.map((b, i) => [+b.t, i]));
  for (const r of rows) {
    const t = HUB.parse(r.date);
    if (!t || t < start || t > end) continue;
    const i = idx.get(+step.floor(t));
    if (i != null) stack.forEach((s, k) => { buckets[i].parts[k] += r[s.key] || 0; buckets[i].v += r[s.key] || 0; });
  }
  if (!buckets.some((b) => b.v)) { const e = document.createElement('p'); e.className = 'err empty'; e.textContent = 'Nothing logged in this range yet.'; box.appendChild(e); return; }
  const W = Math.max(280, box.clientWidth), H = 150, m = { t: 8, r: 34, b: 22, l: 4 };
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
    .attr('aria-label', `${label} per ${weekly ? 'week' : 'day'} for the last ${HUB.ml.range} days`);
  const x = d3.scaleBand().domain(buckets.map((b) => +b.t)).range([m.l, W - m.r]).padding(0.35);
  const y = d3.scaleLinear().domain([0, d3.max(buckets, (b) => b.v) || 1]).nice(3).range([H - m.b, m.t]);
  svg.append('g').attr('class', 'grid').attr('transform', `translate(${W - m.r},0)`)
    .call(d3.axisRight(y).ticks(3).tickSize(-(W - m.l - m.r)).tickFormat(fmt))
    .call((g) => g.select('.domain').remove()).call((g) => g.selectAll('text').attr('dx', 4));
  const every = Math.ceil(buckets.length / Math.max(2, Math.floor(W / 46)));
  const lf = HUB.ml.range === 7 ? d3.utcFormat('%a') : d3.utcFormat('%-d %b');
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickSizeOuter(0).tickSize(0).tickPadding(6).tickFormat((t, i) => (i % every === 0 ? lf(new Date(t)) : '')))
    .call((g) => g.select('.domain').remove());
  const segs = buckets.flatMap((b) => { let acc = 0; return stack.map((s, k) => { const y0 = acc; acc += b.parts[k]; return { b, y0, y1: acc, color: s.color, top: k === stack.length - 1 || b.parts.slice(k + 1).every((v) => !v) }; }); })
    .filter((s) => s.y1 > s.y0);
  svg.selectAll('rect.b').data(segs).join('rect').attr('class', 'b')
    .attr('x', (s) => x(+s.b.t)).attr('width', x.bandwidth())
    .attr('y', (s) => y(s.y1)).attr('height', (s) => Math.max(0, y(s.y0) - y(s.y1) - (s.y0 > 0 ? 1 : 0)))
    .attr('rx', (s) => (s.top ? Math.min(2, x.bandwidth() / 2) : 0))
    .style('fill', (s) => s.color);
  const tip = HUB.tip(box);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const i = Math.max(0, Math.min(buckets.length - 1, Math.floor((px - m.l) / x.step())));
      const b = buckets[i];
      tip.hidden = false;
      const detail = stack.length > 1 ? ' (' + stack.map((s, k) => `${s.name} ${fmt(b.parts[k])}`).join(', ') + ')' : '';
      tip.textContent = `${weekly ? 'Week of ' : ''}${d3.utcFormat('%a %-d %b')(b.t)} · ${fmt(b.v)} ${unit}${detail}`;
      HUB.place(tip, box, (x(+b.t) / W) * box.clientWidth, 0);
    })
    .on('pointerleave', () => { tip.hidden = true; });
};
dash.draw('volBars', (box) => HUB.bars(box, 'volume', 'Gym volume', d3.format(','), 'kg'));
dash.draw('setBars', (box) => HUB.bars(box, [
  { key: 'gym', name: 'gym', color: 'var(--c0)' },
  { key: 'tramp', name: 'trampoline', color: 'var(--c3)' }
], 'Training load', d3.format(',.0f'), 'sets'));
dash.draw('skillBars', (box) => HUB.bars(box, [{ key: 'skills', name: 'skills', color: 'var(--c3)' }], 'Trampoline skills', d3.format(','), 'skills'));
dash.draw('swGym', (el) => { el.style.background = 'var(--c0)'; });
dash.draw('swTramp', (el) => { el.style.background = 'var(--c3)'; });

dash.draw('muscleRows', (tb) => {
  const d = dash.data('muscle_status');
  const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.muscle;
    const name = document.createElement('td'); name.textContent = r.muscle;
    const rc = document.createElement('td');
    const bar = document.createElement('div'); bar.className = 'rbar';
    const track = document.createElement('div'); track.className = 'track';
    const fill = document.createElement('div'); fill.className = 'fill';
    fill.style.width = r.recovery + '%';
    fill.style.background = 'var(--color-' + HUB.recClass(r.recovery) + ')';
    track.appendChild(fill);
    const pct = document.createElement('span'); pct.className = 'pct'; pct.textContent = r.recovery + '%';
    bar.append(track, pct); rc.appendChild(bar);
    const cells = [r.sets7, r.sets30, r.sets90].map((v) => { const td = document.createElement('td'); td.className = 'num'; td.textContent = String(v); return td; });
    const last = document.createElement('td'); last.textContent = HUB.fmtDay(HUB.parse(r.last));
    tr.append(name, rc, ...cells, last);
    return tr;
  }));
  if (!rows.length && d.status !== 'loading') {
    const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 6; td.className = 'err';
    td.textContent = d.status === 'error' ? "Muscle load didn't load." : 'No gym or trampoline training in the last 90 days.';
    tr.appendChild(td); tb.appendChild(tr);
  }
});

// ── Scores, ToF and gym log ──────────────────────────────────
dash.draw('swComp', (el) => { el.style.background = 'var(--c0)'; });
dash.draw('swPrac', (el) => { el.style.background = 'var(--c3)'; });
dash.draw('tofChart', (box) => {
  if (HUB.failed(box, 'scores', 'Scores')) return;
  const data = HUB.rows('scores').filter((r) => r.tof > 0 && !r.synchro).map((r) => ({ ...r, t: HUB.parse(r.date) })).sort((a, b) => a.t - b.t);
  if (!data.length) return HUB.empty(box, 'No scored routines with ToF yet.');
  const [lo, hi] = d3.extent(data, (d) => d.tof);
  const c = HUB.chart(box, { data, yDomain: [Math.floor(lo - 0.5), Math.ceil(hi + 0.5)], label: 'Routine time of flight from scored practice and competition routines', yFmt: (v) => v + 's' });
  c.svg.selectAll('circle.p').data(data).join('circle').attr('class', 'p').attr('r', 4).attr('cx', (d) => c.x(d.t)).attr('cy', (d) => c.y(d.tof))
    .style('fill', (d) => (d.type === 'competition' ? 'var(--c0)' : 'var(--c3)'));
  HUB.hover(box, c, data, (d) => `${HUB.fmtDay(d.t)} · ${d.tof.toFixed(2)} s · ${d.event}`);
});
dash.draw('gymRows', (tb) => {
  const rows = HUB.rows('gym');
  if (!rows.length && dash.data('gym').status !== 'loading') return HUB.emptyRow(tb, 5, 'No Hevy sessions in the last 90 days.');
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = String(r.id);
    const cells = [HUB.fmtDay(HUB.parse(r.date)), r.title, r.exercises, r.sets, d3.format(',')(r.volume)];
    cells.forEach((v, i) => { const td = document.createElement('td'); td.textContent = String(v); if (i >= 2) td.className = 'num'; tr.appendChild(td); });
    return tr;
  }));
  if (!rows.length && dash.data('gym').status === 'error') { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 5; td.className = 'err'; td.textContent = "Hevy sessions didn't load."; tr.appendChild(td); tb.appendChild(tr); }
});
dash.draw('scoreRows', (tb) => {
  const rows = HUB.rows('scores').slice(0, 12);
  if (!rows.length && dash.data('scores').status !== 'loading') return HUB.emptyRow(tb, 7, 'No scores logged in Trampoline Note yet.');
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = String(r.id);
    const cells = [HUB.fmtDay(HUB.parse(r.date)) + ' ' + r.date.slice(0, 4), r.event, r.routine || '', r.execution.toFixed(2), r.difficulty.toFixed(1), r.tof.toFixed(2), r.total.toFixed(2)];
    cells.forEach((v, i) => { const td = document.createElement('td'); td.textContent = String(v); if (i >= 3) td.className = 'num'; tr.appendChild(td); });
    return tr;
  }));
  if (!rows.length && dash.data('scores').status === 'error') { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 7; td.className = 'err'; td.textContent = "Scores didn't load."; tr.appendChild(td); tb.appendChild(tr); }
});

// ── pw.js ──
// PeakWatch-style views: Today cards, Health tiles, Workouts cards, detail pages.
HUB.view = { back: 'tab-today', metric: 'hrv', range: 7, wrange: 8, end: null, month: null };
HUB.DAY_DRAWS.push('pwDate', 'pwTitle', 'pwSuggest', 'recCard', 'exCard', 'energyCard', 'bmCol', 'sleepCard', 'loadCard');

// ── Small helpers ───────────────────────────────────────────────────
HUB.el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// "9h14m" with small unit letters, like PeakWatch
HUB.hmNode = (h) => {
  const f = document.createDocumentFragment();
  const m = Math.round(h * 60);
  f.append(String(Math.floor(m / 60)), HUB.el('small', null, 'h'), String(m % 60).padStart(2, '0'), HUB.el('small', null, 'm'));
  return f;
};
HUB.valNode = (v, unit) => { const f = document.createDocumentFragment(); f.append(v); if (unit) f.append(HUB.el('small', null, unit)); return f; };
HUB.emptyRow = (tb, n, text) => { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = n; td.className = 'err'; td.textContent = text; tr.appendChild(td); tb.replaceChildren(tr); };
HUB.wkStart = (day) => HUB.lfmt(d3.timeMonday.floor(HUB.lparse(day)));

// ── Weekly totals (for the "/ wk" tiles) ────────────────────────────
dash.calc('weekly', {
  title: 'Weekly totals',
  description: 'Per week (Monday start): minutes in heart-rate zones 1–3 and 4–5 and workout hours from Whoop, gym working sets from Hevy, trampoline skills from Trampoline Note, and average daily strain. Oldest first.',
  inputs: ['whoop_workouts', 'daily_load', 'daily'],
  fn: (wk, load, daily) => {
    const by = new Map();
    const get = (d) => { const w = HUB.wkStart(d); return by.get(w) || by.set(w, { date: w, z13: 0, z45: 0, hours: 0, gym: 0, skills: 0, strainSum: 0, strainN: 0 }).get(w); };
    for (const w of wk || []) {
      const g = get(w.date);
      g.hours += (w.minutes || 0) / 60;
      if (w.zones) { g.z13 += w.zones[1] + w.zones[2] + w.zones[3]; g.z45 += w.zones[4] + w.zones[5]; }
    }
    for (const l of load || []) { const g = get(l.date); g.gym += l.gym || 0; g.skills += l.skills || 0; }
    for (const d of daily || []) if (d.strain != null) { const g = get(d.date); g.strainSum += d.strain; g.strainN += 1; }
    return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((g) => ({
      date: g.date, z13: Math.round(g.z13), z45: Math.round(g.z45), hours: Math.round(g.hours * 10) / 10,
      gym: Math.round(g.gym), skills: Math.round(g.skills), strain: g.strainN ? Math.round((g.strainSum / g.strainN) * 10) / 10 : null
    }));
  }
});

// ── Metric catalogue ────────────────────────────────────────────────
HUB.M = {
  recovery: { name: 'Recovery', src: 'daily', f: 'recovery', unit: '%', d: 0, better: 1, bands: [[0, 33, 'bad', 'Low'], [34, 66, 'warn', 'Medium'], [67, 100, 'ok', 'High']] },
  hrv: { name: 'HRV', src: 'daily', f: 'hrv', unit: 'ms', d: 0, better: 1 },
  rhr: { name: 'Resting HR', src: 'daily', f: 'rhr', unit: 'bpm', d: 0, better: -1 },
  resp: { name: 'Respiratory Rate', src: 'daily', f: 'resp', unit: 'BrPM', d: 1, better: -1 },
  spo2: { name: 'Blood Oxygen', src: 'daily', f: 'spo2', unit: '%', d: 1, better: 1 },
  skin: { name: 'Skin Temp', src: 'daily', f: 'skin', unit: '°C', d: 1, better: 0 },
  strain: { name: 'Exertion', src: 'daily', f: 'strain', unit: '', d: 1, better: 0, bands: [[0, 9.9, 'c0', 'Light'], [10, 13.9, 'ok', 'Moderate'], [14, 17.9, 'warn', 'High'], [18, 21, 'bad', 'All out']] },
  sleep: { name: 'Sleep Duration', src: 'daily', f: 'sleep', unit: 'h', d: 1, better: 1, hm: true },
  perf: { name: 'Sleep Quality', src: 'daily', f: 'perf', unit: '%', d: 0, better: 1 },
  deep: { name: 'Deep Sleep', src: 'daily', f: 'deep', unit: 'h', d: 1, better: 1, hm: true },
  rem: { name: 'REM Sleep', src: 'daily', f: 'rem', unit: 'h', d: 1, better: 1, hm: true },
  weight: { name: 'Weight', src: 'weight', f: 'weight', unit: 'kg', d: 1, better: 0 },
  z13: { name: 'Zone 1–3 / wk', src: 'weekly', f: 'z13', unit: 'min', d: 0, better: 1, weekly: true },
  z45: { name: 'Zone 4–5 / wk', src: 'weekly', f: 'z45', unit: 'min', d: 0, better: 1, weekly: true },
  hours: { name: 'Training time / wk', src: 'weekly', f: 'hours', unit: 'h', d: 1, better: 0, weekly: true },
  gym: { name: 'Gym sets / wk', src: 'weekly', f: 'gym', unit: 'sets', d: 0, better: 0, weekly: true },
  skills: { name: 'Trampoline skills / wk', src: 'weekly', f: 'skills', unit: '', d: 0, better: 0, weekly: true }
};
HUB.series = (k) => {
  const c = HUB.M[k];
  return HUB.rows(c.src).filter((r) => r[c.f] != null).map((r) => ({ date: r.date, v: +r[c.f] })).sort((a, b) => (a.date < b.date ? -1 : 1));
};
// Normal range: your mean ± 1 SD over the 30 days (or 8 weeks) before `end`
HUB.normal = (k, end) => {
  const c = HUB.M[k];
  const from = c.weekly ? HUB.shift(end, -56) : HUB.shift(end, -30);
  const v = HUB.series(k).filter((r) => r.date < end && r.date >= from).map((r) => r.v);
  if (v.length < 3) return null;
  const m = d3.mean(v), sd = d3.deviation(v) || 0;
  return { mean: m, sd, lo: m - sd, hi: m + sd };
};
HUB.status = (k, v, end) => {
  const c = HUB.M[k];
  if (v == null) return { text: 'No data yet', cls: 'mut', pos: null };
  if (c.bands) { const b = c.bands.find((x) => v <= x[1]) || c.bands[c.bands.length - 1]; return { text: b[3], cls: b[2], pos: v / c.bands[c.bands.length - 1][1] }; }
  const n = HUB.normal(k, end);
  if (!n) return { text: 'Building your normal', cls: 'mut', pos: 0.5 };
  const z = n.sd ? (v - n.mean) / n.sd : 0;
  const pos = Math.max(0, Math.min(1, 0.5 + z / 4));
  if (Math.abs(z) <= 1) return { text: 'Normal', cls: 'ok', pos, n };
  const up = z > 0, strong = Math.abs(z) > 2;
  const word = (strong ? '' : 'Slightly ') + (up ? 'high' : 'low');
  const good = c.better !== 0 && Math.sign(z) === c.better;
  return { text: word.charAt(0).toUpperCase() + word.slice(1), cls: good ? 'c0' : strong ? 'bad' : 'warn', pos, n };
};
HUB.fmtV = (k, v) => { const c = HUB.M[k]; return c.hm ? HUB.hmNode(v) : HUB.valNode((+v).toFixed(c.d), c.unit); };
HUB.latest = (k, onOrBefore) => { const s = HUB.series(k).filter((r) => r.date <= onOrBefore); return s.length ? s[s.length - 1] : null; };

// ── Navigation: open a detail page, go back ─────────────────────────
HUB.showPane = (id) => {
  for (const s of document.querySelectorAll('.pane')) s.hidden = s.id !== id;
  HUB.toTop();
};
HUB.toTop = () => { const r = document.querySelector('.pw'); if (r && r.getBoundingClientRect().top < 0) r.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0); };
for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => HUB.toTop());
HUB.openDetail = (spec) => {
  const vis = [...document.querySelectorAll('.pane')].find((s) => !s.hidden);
  if (vis && !vis.id.startsWith('tab-d-')) HUB.view.back = vis.id;
  const [kind, key] = spec.split(':');
  if (kind === 'metric') {
    HUB.view.metric = key;
    HUB.view.end = HUB.M[key].weekly ? HUB.wkStart(HUB.today()) : HUB.day;
    HUB.showPane('tab-d-metric');
    ['dTitle', 'dMode', 'dHead', 'dChart', 'dWindow', 'dInsight', 'dAbout', 'stressWhy'].forEach((n) => dash.draw(n));
  } else {
    HUB.showPane('tab-d-' + kind);
  }
};
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]');
  if (o) { e.preventDefault(); HUB.openDetail(o.dataset.open); return; }
  if (e.target.closest('.d-back')) HUB.showPane(HUB.view.back);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const o = e.target.closest && e.target.closest('[data-open]');
  if (o) { e.preventDefault(); HUB.openDetail(o.dataset.open); }
});
for (const b of document.querySelectorAll('.d-range button')) {
  b.addEventListener('click', () => {
    const wk = HUB.M[HUB.view.metric].weekly;
    if (wk) HUB.view.wrange = +b.dataset.range; else HUB.view.range = +b.dataset.range;
    for (const o of b.parentElement.querySelectorAll('button')) o.classList.toggle('is-on', o === b);
    ['dChart', 'dWindow', 'dInsight'].forEach((n) => dash.draw(n));
  });
}
for (const b of document.querySelectorAll('.d-step')) {
  b.addEventListener('click', () => {
    const c = HUB.M[HUB.view.metric], step = +b.dataset.step;
    const span = c.weekly ? HUB.view.wrange * 7 : HUB.view.range;
    let next = HUB.shift(HUB.view.end, step * span);
    const max = c.weekly ? HUB.wkStart(HUB.today()) : HUB.today();
    if (next > max) next = max;
    HUB.view.end = next;
    ['dHead', 'dChart', 'dWindow', 'dInsight', 'stressWhy'].forEach((n) => dash.draw(n));
  });
}

// ── Today header ────────────────────────────────────────────────────
dash.draw('pwDate', (el) => { el.textContent = d3.timeFormat('%b %-d %A')(HUB.lparse(HUB.day)); });
dash.draw('pwTitle', (el) => {
  const t = HUB.today();
  el.textContent = HUB.day === t ? 'Today' : HUB.day === HUB.shift(t, -1) ? 'Yesterday' : d3.timeFormat('%a %-d')(HUB.lparse(HUB.day));
  for (const n of document.querySelectorAll('.dn-next')) n.disabled = HUB.day >= t;
});

// Suggestion card: pick the sentences that apply
dash.draw('pwSuggest', (el) => {
  if (dash.data('coach').status === 'loading') return;
  const c = HUB.rows('coach').find((d) => d.date === HUB.day);
  const sc = HUB.rows('sleep_coach')[0];
  const on = new Set();
  on.add(c ? c.zone : 'none');
  if (c && c.overreach) on.add('overreach');
  const up = (k, by) => { const { v, base } = HUB.normFor(k); return v != null && base != null && v - base >= by; };
  if (up('resp', 1) || up('skin', 0.5)) on.add('vitals');
  if (sc && sc.debt >= 2) on.add('debt');
  for (const p of document.querySelectorAll('.sugg [data-s]')) p.hidden = !on.has(p.dataset.s);
});

// Recovery card
dash.draw('recCard', (box) => {
  if (dash.data('daily').status === 'loading' && box.firstChild) return;
  const r = HUB.dayRow();
  box.replaceChildren();
  const v = r.recovery;
  const bar = HUB.el('div', 'rbar3');
  for (const z of ['bad', 'warn', 'ok']) bar.appendChild(HUB.el('span', 'z-' + z));
  if (v != null) { const m = HUB.el('i', 'mark'); m.style.left = v + '%'; bar.appendChild(m); }
  const row = HUB.el('div', 'cv');
  const big = HUB.el('span', 'big'); big.append(v == null ? '--' : HUB.valNode(String(v), '%'));
  const st = HUB.status('recovery', v, HUB.day);
  row.append(big, HUB.el('span', 'st ' + st.cls, v == null ? 'No data' : st.text));
  box.append(bar, row);
});

// Exertion card: strain against today's target band
dash.draw('exCard', (box) => {
  if (dash.data('coach').status === 'loading' && box.firstChild) return;
  const r = HUB.dayRow();
  const c = HUB.rows('coach').find((d) => d.date === HUB.day);
  box.replaceChildren();
  const bar = HUB.el('div', 'tbar');
  if (c) { const t = HUB.el('span', 'tgt'); t.style.left = (c.low / 21) * 100 + '%'; t.style.width = ((c.high - c.low) / 21) * 100 + '%'; bar.appendChild(t); }
  if (r.strain != null) { const f = HUB.el('span', 'fill'); f.style.width = Math.min(100, (r.strain / 21) * 100) + '%'; bar.appendChild(f); }
  const row = HUB.el('div', 'cv');
  const big = HUB.el('span', 'big', r.strain == null ? '--' : r.strain.toFixed(1));
  row.append(big, HUB.el('span', 'st mut', c ? `Target ${c.low}–${c.high}` : 'No target'));
  box.append(bar, row);
});

// Body Energy (estimate): starts at recovery, drains while awake and with
// workout strain, recharges a little with naps.
HUB.energyCurve = (day) => {
  const rec = HUB.rows('recovery').find((r) => r.date === day);
  const sl = HUB.rows('sleep').find((s) => s.date === day);
  if (!rec || !sl) return null;
  const wake = new Date(sl.end);
  const endT = day === HUB.today() ? new Date() : d3.timeHour.offset(wake, 16);
  const wk = HUB.rows('whoop_workouts').filter((w) => w.date === day && w.sport !== 'sleep');
  const pts = [];
  let e = rec.recovery;
  for (let t = new Date(wake); t <= endT; t = d3.timeMinute.offset(t, 30)) {
    pts.push({ t: new Date(t), v: Math.max(0, Math.round(e)) });
    e -= 0.9; // ~1.8 per waking hour
    for (const w of wk) {
      const a = new Date(w.start), b = new Date(w.end);
      if (t >= a && t < b) e -= ((w.strain / 21) ** 2 * 55) / Math.max(1, (b - a) / 1.8e6);
    }
  }
  return pts;
};
dash.draw('energyCard', (box) => {
  if (HUB.loading('recovery', 'sleep', 'whoop_workouts') && box.firstChild) return;
  box.replaceChildren();
  const pts = HUB.energyCurve(HUB.day);
  const bars = HUB.el('div', 'ebars');
  const row = HUB.el('div', 'cv');
  if (!pts) { row.append(HUB.el('span', 'big', '--'), HUB.el('span', 'st mut', 'No data')); box.append(bars, row); return; }
  const n = 36, step = Math.max(1, Math.ceil(pts.length / n));
  for (let i = 0; i < pts.length; i += step) {
    const b = HUB.el('i'); b.style.height = Math.max(4, pts[i].v) + '%';
    b.className = pts[i].v >= 67 ? 'ok' : pts[i].v >= 34 ? 'warn' : 'bad';
    bars.appendChild(b);
  }
  const now = pts[pts.length - 1].v;
  row.append(HUB.el('span', 'big', String(now)), HUB.el('span', 'st mut', `from ${pts[0].v} at wake`));
  box.append(bars, row);
});

// Sleep card
dash.draw('sleepCard', (box) => {
  if (HUB.loading('sleep', 'sleep_coach') && box.firstChild) return;
  const s = HUB.rows('sleep').find((r) => r.date === HUB.day);
  const sc = HUB.rows('sleep_coach')[0];
  box.replaceChildren();
  const bar = HUB.el('div', 'stagebar');
  if (s && s.deep != null) {
    for (const [k, v] of [['deep', s.deep], ['rem', s.rem], ['light', s.light], ['awake', s.awake || 0]]) { const g = HUB.el('span'); g.style.flexGrow = String(v); g.style.background = `var(--st-${k})`; bar.appendChild(g); }
  }
  const cols = HUB.el('div', 'cols3');
  const col = (lbl, node) => { const c = HUB.el('div'); c.append(HUB.el('span', 'lbl', lbl)); const v = HUB.el('span', 'mid'); v.append(node); c.append(v); return c; };
  cols.append(
    col('Duration', s ? HUB.hmNode(s.hours) : '--'),
    col('Sleep Quality', s && s.performance != null ? HUB.valNode(String(s.performance), '%') : '--'),
    col('Sleep Needed', sc ? HUB.hmNode(sc.need) : '--')
  );
  box.append(bar, cols);
});

// Body metrics columns on Today
dash.draw('bmCol', (el) => {
  if (dash.data('daily').status === 'loading') return;
  const k = el.dataset.m, c = HUB.M[k];
  const v = HUB.dayRow()[c.f];
  const st = HUB.status(k, v, HUB.day);
  el.replaceChildren();
  const val = HUB.el('span', 'mid'); val.append(v == null ? '--' : HUB.valNode((+v).toFixed(c.d), ''));
  const short = st.text.replace('Slightly ', '').replace(/^high$/i, '↑ High').replace(/^low$/i, '↓ Low');
  el.append(val, HUB.el('span', 'st ' + st.cls, v == null ? '' : short));
});

// Training load card (form on a blue→red bar, like TSB)
dash.draw('loadCard', (box) => {
  if (dash.data('pmc').status === 'loading' && box.firstChild) return;
  const r = HUB.rows('pmc').find((d) => d.date === HUB.day) || HUB.rows('pmc')[0];
  box.replaceChildren();
  const bar = HUB.el('div', 'tsb');
  for (const z of ['c0', 'ok', 'warn', 'bad']) bar.appendChild(HUB.el('span', 'z-' + z));
  if (!r) { box.append(bar, HUB.el('span', 'big', '--')); return; }
  const pos = Math.max(0, Math.min(100, ((25 - r.formPct) / 85) * 100));
  const m = HUB.el('i', 'mark'); m.style.left = pos + '%'; bar.appendChild(m);
  const zone = r.formPct > 10 ? ['Fresh', 'c0'] : r.formPct >= -10 ? ['Optimal', 'ok'] : r.formPct >= -30 ? ['Building', 'warn'] : ['Overload', 'bad'];
  const row = HUB.el('div', 'cv');
  const left = HUB.el('div');
  const big = HUB.el('span', 'big ' + zone[1], (r.formPct > 0 ? '+' : '') + r.formPct + '%');
  left.append(big, HUB.el('div', 'st ' + zone[1], 'Form · ' + zone[0]));
  const right = HUB.el('div', 'sub2');
  right.append(HUB.el('span', 'c1', 'Fatigue ' + Math.round(r.fatigue)), ' · ', HUB.el('span', 'c0', 'Fitness ' + Math.round(r.fitness)));
  row.append(left, right);
  box.append(bar, row);
});

// ── Health tiles ────────────────────────────────────────────────────
dash.draw('pwTile', (box) => {
  const k = box.dataset.m, c = HUB.M[k];
  if (dash.data(c.src).status === 'loading' && box.firstChild) return;
  const last = c.weekly ? HUB.latest(k, HUB.wkStart(HUB.today())) : HUB.latest(k, HUB.today());
  // A week in progress is compared against full weeks, so show last full week
  let row = last;
  if (c.weekly) { const s = HUB.series(k); row = s.length > 1 ? s[s.length - 2] : last; }
  box.replaceChildren();
  const left = HUB.el('div');
  const v = HUB.el('span', 'mid');
  v.append(row ? HUB.fmtV(k, row.v) : '--');
  const st = row ? HUB.status(k, row.v, row.date) : { text: 'No data yet', cls: 'mut', pos: null };
  const s = HUB.el('span', 'st ' + st.cls); s.append(HUB.el('i', 'dot'), st.text);
  left.append(v, s);
  const g = HUB.el('div', 'gauge');
  if (st.pos != null) { const m = HUB.el('i', st.cls); m.style.bottom = st.pos * 100 + '%'; g.appendChild(m); }
  box.append(left, g);
});

// ── Detail page (generic metric) ────────────────────────────────────
HUB.window = () => {
  const c = HUB.M[HUB.view.metric];
  if (c.weekly) { const end = HUB.view.end; return { from: HUB.shift(end, -(HUB.view.wrange - 1) * 7), to: end }; }
  return { from: HUB.shift(HUB.view.end, -(HUB.view.range - 1)), to: HUB.view.end };
};
dash.draw('dTitle', (el) => { el.textContent = HUB.M[HUB.view.metric].name; });
dash.draw('dMode', (el) => {
  const wk = !!HUB.M[HUB.view.metric].weekly;
  for (const g of document.querySelectorAll('.d-range')) g.hidden = (g.dataset.kind === 'weeks') !== wk;
});
dash.draw('dWindow', (el) => {
  const w = HUB.window(), f = d3.timeFormat('%b %-d');
  const to = HUB.M[HUB.view.metric].weekly ? HUB.shift(w.to, 6) : w.to;
  el.textContent = `${f(HUB.lparse(w.from))} – ${f(HUB.lparse(to))}`;
  for (const b of document.querySelectorAll('.d-step[data-step="1"]')) {
    const c = HUB.M[HUB.view.metric];
    b.disabled = HUB.view.end >= (c.weekly ? HUB.wkStart(HUB.today()) : HUB.today());
  }
});
dash.draw('dHead', (box) => {
  const k = HUB.view.metric, c = HUB.M[k];
  if (dash.data(c.src).status === 'loading' && box.firstChild) return;
  box.replaceChildren();
  const last = HUB.latest(k, HUB.view.end);
  const a = HUB.el('div'), b = HUB.el('div');
  const big = HUB.el('span', 'big'); big.append(last ? HUB.fmtV(k, last.v) : '--');
  const dt = last ? (c.weekly ? 'Week of ' : '') + d3.timeFormat('%b %-d, %a')(HUB.lparse(last.date)) : 'No data';
  const st = last ? HUB.status(k, last.v, last.date) : { text: '', cls: 'mut' };
  const s = HUB.el('span', 'st ' + st.cls); s.append(HUB.el('i', 'dot'), st.text);
  a.append(big, HUB.el('span', 'lbl', dt), s);
  const n = HUB.normal(k, HUB.view.end);
  const rng = HUB.el('span', 'big');
  if (c.bands) rng.textContent = k === 'recovery' ? '67–100' : `${n ? n.mean.toFixed(c.d) : '--'}`;
  else rng.textContent = n ? `${Math.max(0, n.lo).toFixed(c.d)}–${n.hi.toFixed(c.d)}` : '--';
  b.append(rng, HUB.el('span', 'lbl', c.bands ? (k === 'recovery' ? 'Green range' : '30-day average') : 'Your normal range'));
  box.append(a, b);
});
dash.draw('dChart', (box) => {
  const k = HUB.view.metric, c = HUB.M[k];
  if (HUB.failed(box, c.src, c.name)) return;
  const w = HUB.window();
  const data = HUB.series(k).filter((r) => r.date >= w.from && r.date <= w.to).map((r) => ({ ...r, t: HUB.lparse(r.date) }));
  box.replaceChildren();
  if (!data.length) return HUB.empty(box, 'No readings in this range.');
  const W = Math.max(280, box.clientWidth), H = 230, m = { t: 10, r: 44, b: 24, l: 8 };
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `${c.name} from ${w.from} to ${w.to}`);
  const x = d3.scaleTime().domain([HUB.lparse(w.from), HUB.lparse(w.to)]).range([m.l + 10, W - m.r - 10]);
  const n = HUB.normal(k, w.to);
  let lo = d3.min(data, (d) => d.v), hi = d3.max(data, (d) => d.v);
  if (n && !c.bands) { lo = Math.min(lo, n.lo); hi = Math.max(hi, n.hi); }
  if (c.bands) { lo = 0; hi = c.bands[c.bands.length - 1][1]; }
  const pad = (hi - lo) * 0.15 || 1;
  const y = d3.scaleLinear().domain([c.bands ? lo : lo - pad, c.bands ? hi : hi + pad]).nice(4).range([H - m.b, m.t]);
  svg.append('rect').attr('class', 'plot').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('rx', 6);
  if (c.bands) {
    for (const b of c.bands) svg.append('rect').attr('class', 'band b-' + b[2]).attr('x', m.l).attr('width', W - m.l - m.r).attr('y', y(b[1])).attr('height', Math.max(0, y(b[0]) - y(b[1])));
  } else if (n) {
    svg.append('rect').attr('class', 'band b-ok').attr('x', m.l).attr('width', W - m.l - m.r).attr('y', y(n.hi)).attr('height', Math.max(0, y(n.lo) - y(n.hi)));
    svg.append('text').attr('class', 'bandlbl').attr('x', W - m.r - 6).attr('text-anchor', 'end').attr('y', y(n.lo) - 6).text('Normal');
  }
  svg.append('g').attr('class', 'yax').attr('transform', `translate(${W - m.r},0)`).call(d3.axisRight(y).ticks(4).tickSize(0).tickPadding(6)).call((g) => g.select('.domain').remove());
  const xt = HUB.view.range <= 7 && !c.weekly ? d3.timeDay.every(1) : null;
  svg.append('g').attr('class', 'xax').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(xt || Math.max(2, Math.floor(W / 90))).tickSize(0).tickPadding(8).tickFormat(d3.timeFormat(HUB.view.range <= 7 && !c.weekly ? '%a' : '%b %-d'))).call((g) => g.select('.domain').remove());
  svg.append('path').datum(data).attr('class', 'ln').attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.v)));
  svg.selectAll('circle.p').data(data).join('circle').attr('class', (d, i) => 'p' + (i === data.length - 1 ? ' last' : '')).attr('r', data.length > 40 ? 2.5 : 4.5).attr('cx', (d) => x(d.t)).attr('cy', (d) => y(d.v));
  const tip = HUB.tip(box);
  svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
    .on('pointermove', (ev) => {
      const [px] = d3.pointer(ev);
      const t = x.invert(px);
      const d = data[d3.leastIndex(data, (e) => Math.abs(e.t - t))];
      tip.hidden = false;
      tip.textContent = `${d3.timeFormat('%b %-d')(d.t)} · ${(+d.v).toFixed(c.d)} ${c.unit}`;
      HUB.place(tip, box, (x(d.t) / W) * box.clientWidth, 0);
    })
    .on('pointerleave', () => { tip.hidden = true; });
});
dash.draw('dInsight', (el) => {
  const k = HUB.view.metric, c = HUB.M[k];
  if (dash.data(c.src).status === 'loading') return;
  const w = HUB.window();
  const vals = HUB.series(k).filter((r) => r.date >= w.from && r.date <= w.to).map((r) => r.v);
  const n = HUB.normal(k, w.from);
  if (!vals.length) { el.textContent = 'No readings in this range yet.'; return; }
  const avg = d3.mean(vals);
  const f = (v) => (c.hm ? HUB.hm(v) : `${v.toFixed(c.d)}${c.unit ? ' ' + c.unit : ''}`);
  let t = `Your average over this range was ${f(avg)}`;
  if (n) {
    const pct = n.mean ? Math.round(((avg - n.mean) / n.mean) * 100) : 0;
    t += Math.abs(pct) < 3 ? `, right on your normal of ${f(n.mean)}.` : `, ${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} your normal of ${f(n.mean)} before it.`;
  } else t += '.';
  el.textContent = t;
});
dash.draw('dAbout', () => {
  for (const p of document.querySelectorAll('[data-about]')) p.hidden = p.dataset.about !== HUB.view.metric;
  for (const p of document.querySelectorAll('.only-stress')) p.hidden = HUB.view.metric !== 'stress';
});

// ── Workouts tab cards ──────────────────────────────────────────────
dash.draw('histCard', (box) => {
  if (HUB.failed(box, 'whoop_workouts', 'Whoop workouts')) return;
  const wk = HUB.rows('whoop_workouts');
  const t = HUB.today(), a = HUB.shift(t, -29), b = HUB.shift(t, -59);
  const cur = d3.sum(wk.filter((w) => w.date >= a), (w) => w.minutes) / 60;
  const prev = d3.sum(wk.filter((w) => w.date >= b && w.date < a), (w) => w.minutes) / 60;
  box.replaceChildren();
  const left = HUB.el('div');
  left.append(HUB.el('span', 'lbl', 'Past 30d'));
  const big = HUB.el('span', 'big'); big.append(HUB.valNode(cur.toFixed(1), 'h'));
  left.append(big);
  if (prev) { const d = cur - prev; left.append(HUB.el('span', 'st ' + (d >= 0 ? 'ok' : 'bad'), `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)} h vs last 30d`)); }
  // cumulative hours this month vs last 30 days
  const days = d3.timeDays(HUB.lparse(a), d3.timeDay.offset(HUB.lparse(t), 1)).map(HUB.lfmt);
  let s = 0;
  const pts = days.map((d, i) => { s += d3.sum(wk.filter((w) => w.date === d), (w) => w.minutes) / 60; return { i, v: s }; });
  const W = 150, H = 60;
  const x = d3.scaleLinear().domain([0, days.length - 1]).range([0, W]);
  const y = d3.scaleLinear().domain([0, Math.max(1, s)]).range([H, 4]);
  const svg = d3.select(HUB.el('div', 'spark')).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('aria-hidden', 'true');
  svg.append('path').datum(pts).attr('class', 'area').attr('d', d3.area().x((d) => x(d.i)).y0(H).y1((d) => y(d.v)));
  svg.append('path').datum(pts).attr('class', 'ln').attr('d', d3.line().x((d) => x(d.i)).y((d) => y(d.v)));
  box.append(left, svg.node().parentNode);
});

// Monthly recap calendar
for (const b of document.querySelectorAll('.mr-step')) {
  b.addEventListener('click', () => {
    const cur = HUB.view.month || HUB.today().slice(0, 7);
    const d = d3.timeMonth.offset(HUB.lparse(cur + '-01'), +b.dataset.step);
    const max = HUB.today().slice(0, 7);
    const next = HUB.lfmt(d).slice(0, 7);
    HUB.view.month = next > max ? max : next;
    dash.draw('monthCal');
  });
}
HUB.trainedDays = () => {
  const s = new Map();
  for (const w of HUB.rows('whoop_workouts')) if (w.strain >= 8) s.set(w.date, (s.get(w.date) || 0) + 1);
  for (const l of HUB.rows('daily_load')) if ((l.skills || 0) + (l.gym || 0) > 0 && !s.has(l.date)) s.set(l.date, 1);
  for (const d of HUB.rows('daily')) if (d.strain >= 10 && !s.has(d.date)) s.set(d.date, 1);
  return s;
};
dash.draw('monthCal', (box) => {
  if (HUB.loading('whoop_workouts', 'daily_load') && box.firstChild) return;
  const ym = HUB.view.month || HUB.today().slice(0, 7);
  const first = HUB.lparse(ym + '-01');
  const days = d3.timeDays(first, d3.timeMonth.offset(first, 1));
  const td = HUB.trainedDays();
  const best = HUB.rows('daily').filter((d) => d.date.startsWith(ym) && d.strain != null).sort((a, b) => b.strain - a.strain)[0];
  box.replaceChildren();
  const head = HUB.el('div', 'mr-head');
  const h = HUB.el('div');
  h.append(HUB.el('span', 'mr-title', d3.timeFormat('%b %Y')(first)));
  const cnt = days.filter((d) => td.has(HUB.lfmt(d))).length;
  const stats = HUB.el('div', 'mr-stats');
  const s1 = HUB.el('div'); s1.append(HUB.el('span', 'lbl', 'Training days'), HUB.el('span', 'mid', String(cnt)));
  const s2 = HUB.el('div'); s2.append(HUB.el('span', 'lbl', 'Hardest day'), HUB.el('span', 'mid', best ? `${d3.timeFormat('%b %-d')(HUB.lparse(best.date))} · ${best.strain.toFixed(1)}` : '--'));
  stats.append(s1, s2);
  head.append(h);
  const grid = HUB.el('div', 'mr-grid');
  for (const n of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) grid.appendChild(HUB.el('span', 'wd', n));
  const lead = (first.getDay() + 6) % 7;
  for (let i = 0; i < lead; i++) grid.appendChild(HUB.el('span'));
  for (const d of days) {
    const k = HUB.lfmt(d);
    const c = HUB.el('span', 'dd' + (td.has(k) ? ' on' : '') + (best && best.date === k ? ' best' : '') + (k > HUB.today() ? ' fut' : ''), String(d.getDate()));
    grid.appendChild(c);
  }
  box.append(head, stats, grid);
});

// Recovery vs exertion: days the strain landed inside the target band
dash.draw('rvxCard', (box) => {
  if (HUB.failed(box, 'coach', 'Strain target')) return;
  const from = HUB.shift(HUB.today(), -29);
  const rows = HUB.rows('coach').filter((r) => r.date >= from && r.strain != null).slice().reverse();
  box.replaceChildren();
  const inR = rows.filter((r) => r.strain >= r.low && r.strain <= r.high + 0.5).length;
  const over = rows.filter((r) => r.strain > r.high + 0.5).length;
  const left = HUB.el('div');
  const big = HUB.el('span', 'big'); big.append(HUB.valNode(String(inR), 'd'));
  left.append(big, HUB.el('span', 'lbl', 'in range, last 30d'), HUB.el('span', 'st ' + (over > inR ? 'bad' : 'mut'), `${over} d above target`));
  const W = 150, H = 60;
  const x = d3.scaleBand().domain(rows.map((r) => r.date)).range([0, W]).padding(0.25);
  const y = d3.scaleLinear().domain([0, 21]).range([H, 2]);
  const svg = d3.select(HUB.el('div', 'spark')).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('aria-hidden', 'true');
  svg.selectAll('rect.t').data(rows).join('rect').attr('class', 't').attr('x', (r) => x(r.date)).attr('width', x.bandwidth()).attr('y', (r) => y(r.high)).attr('height', (r) => y(r.low) - y(r.high));
  svg.selectAll('rect.s').data(rows).join('rect').attr('class', (r) => 's ' + (r.strain > r.high + 0.5 ? 'over' : 'inr')).attr('x', (r) => x(r.date) + x.bandwidth() * 0.3).attr('width', x.bandwidth() * 0.4).attr('y', (r) => y(r.strain)).attr('height', (r) => H - y(r.strain));
  box.append(left, svg.node().parentNode);
});

// Heart-rate zones over 30 days and training focus
HUB.zoneTotals = (days) => {
  const from = HUB.shift(HUB.today(), -(days - 1));
  const z = [0, 0, 0, 0, 0, 0];
  for (const w of HUB.rows('whoop_workouts')) if (w.date >= from && w.zones) w.zones.forEach((m, i) => { z[i] += m; });
  return z;
};
dash.draw('zoneCard', (box) => {
  if (HUB.failed(box, 'whoop_workouts', 'Whoop workouts')) return;
  const z = HUB.zoneTotals(30);
  const tot = d3.sum(z.slice(1));
  box.replaceChildren();
  if (!tot) return HUB.empty(box, 'No heart-rate zone data yet.');
  const cols = ['#5aa0ff', '#34d27b', '#f5c242', '#ff8a3d', '#ff3b55'];
  for (let i = 5; i >= 1; i--) {
    const r = HUB.el('div', 'zrow');
    const pct = Math.round((z[i] / tot) * 100);
    const tr = HUB.el('span', 'ztrack'); const f = HUB.el('span', 'zfill'); f.style.width = pct + '%'; f.style.background = cols[i - 1]; tr.appendChild(f);
    r.append(HUB.el('span', 'zn', 'Zone ' + i), tr, HUB.el('span', 'zv', `${pct}% · ${Math.round(z[i] / 60 * 10) / 10} h`));
    box.appendChild(r);
  }
});
dash.draw('focusCard', (box) => {
  if (HUB.failed(box, 'whoop_workouts', 'Whoop workouts')) return;
  const z = HUB.zoneTotals(30);
  const parts = [['Aerobic', z[1] + z[2] + z[3], 'ok'], ['High aerobic', z[4], 'c1'], ['Anaerobic', z[5], 'c2']];
  const tot = d3.sum(parts, (p) => p[1]);
  box.replaceChildren();
  if (!tot) return HUB.empty(box, 'No heart-rate zone data yet.');
  const bar = HUB.el('div', 'fbar');
  for (const p of parts) { const s = HUB.el('span', 'z-' + p[2]); s.style.flexGrow = String(p[1] || 0.0001); bar.appendChild(s); }
  const leg = HUB.el('div', 'fleg');
  for (const p of parts) { const d = HUB.el('div'); d.append(HUB.el('span', 'mid ' + p[2], Math.round((p[1] / tot) * 100) + '%'), HUB.el('span', 'lbl', `${p[0]} · ${(p[1] / 60).toFixed(1)}h`)); leg.appendChild(d); }
  const top = parts.slice().sort((a, b) => b[1] - a[1])[0];
  box.append(bar, leg, HUB.el('span', 'st mut', (top[1] / tot > 0.75 ? 'Mostly ' : 'Leaning ') + top[0].toLowerCase()));
});

// Body Energy detail chart
dash.draw('energyChart', (box) => {
  if (HUB.loading('recovery', 'sleep', 'whoop_workouts') && box.firstChild) return;
  const pts = HUB.energyCurve(HUB.day);
  box.replaceChildren();
  if (!pts || pts.length < 2) return HUB.empty(box, 'No Whoop recovery and sleep for this day yet.');
  const W = Math.max(280, box.clientWidth), H = 220, m = { t: 10, r: 36, b: 24, l: 8 };
  const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', `Estimated body energy from ${pts[0].v} at wake to ${pts[pts.length - 1].v}`);
  const x = d3.scaleTime().domain(d3.extent(pts, (d) => d.t)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
  for (const [a, b, c] of [[0, 33, 'bad'], [34, 66, 'warn'], [67, 100, 'ok']]) svg.append('rect').attr('class', 'band b-' + c).attr('x', m.l).attr('width', W - m.l - m.r).attr('y', y(b)).attr('height', y(a) - y(b));
  svg.append('g').attr('class', 'yax').attr('transform', `translate(${W - m.r},0)`).call(d3.axisRight(y).ticks(4).tickSize(0).tickPadding(6)).call((g) => g.select('.domain').remove());
  svg.append('g').attr('class', 'xax').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickSize(0).tickPadding(8).tickFormat(d3.timeFormat('%H:%M'))).call((g) => g.select('.domain').remove());
  svg.append('path').datum(pts).attr('class', 'area e').attr('d', d3.area().x((d) => x(d.t)).y0(H - m.b).y1((d) => y(d.v)));
  svg.append('path').datum(pts).attr('class', 'ln').attr('d', d3.line().x((d) => x(d.t)).y((d) => y(d.v)));
  for (const w of HUB.rows('whoop_workouts').filter((w) => w.date === HUB.day)) {
    const a = x(new Date(w.start)), b = x(new Date(w.end));
    if (b < m.l || a > W - m.r) continue;
    svg.append('rect').attr('class', 'wk').attr('x', Math.max(m.l, a)).attr('width', Math.max(2, Math.min(W - m.r, b) - Math.max(m.l, a))).attr('y', H - m.b - 6).attr('height', 6);
  }
});

// ── Stress (estimate) ───────────────────────────────────────────────
// Whoop's Stress Monitor isn't in its API, so this scores each day 0–100
// from how far overnight HRV, resting HR and breathing rate sit from your
// own 30-day normal, plus how much harder recent training is than usual.
dash.calc('stress', {
  title: 'Stress (estimate)',
  description: 'Daily 0–100 stress estimate. Each input is compared with the 30 days before: HRV below normal (weight 0.4), resting HR above (0.3), breathing rate above (0.15), and training form below 0 (0.15, form % ÷ −20). Score = 35 + 13 × weighted sum, clamped 0–100. Bands: 0–25 low, 26–50 medium, 51–75 high, 76–100 very high. Includes each part\'s contribution. Oldest first.',
  inputs: ['daily', 'pmc'],
  fn: (daily, pmc) => {
    const rows = (daily || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const form = new Map((pmc || []).map((p) => [p.date, p.formPct]));
    const out = [];
    rows.forEach((r, i) => {
      if (r.hrv == null || r.rhr == null) return;
      const past = rows.slice(Math.max(0, i - 30), i);
      const z = (k, sign) => {
        const v = past.map((p) => p[k]).filter((x) => x != null);
        if (r[k] == null || v.length < 5) return 0;
        const sd = d3.deviation(v) || 1;
        return Math.max(-3, Math.min(3, (sign * (r[k] - d3.mean(v))) / sd));
      };
      const parts = { hrv: 0.4 * z('hrv', -1), rhr: 0.3 * z('rhr', 1), resp: 0.15 * z('resp', 1), load: 0.15 * Math.max(-3, Math.min(3, -(form.get(r.date) ?? 0) / 20)) };
      if (past.filter((p) => p.hrv != null).length < 5) return;
      const sum = parts.hrv + parts.rhr + parts.resp + parts.load;
      const r1 = (v) => Math.round(v * 13);
      out.push({ date: r.date, stress: Math.max(0, Math.min(100, Math.round(35 + 13 * sum))), fromHrv: r1(parts.hrv), fromRhr: r1(parts.rhr), fromResp: r1(parts.resp), fromLoad: r1(parts.load) });
    });
    return out;
  }
});
HUB.M.stress = { name: 'Stress', src: 'stress', f: 'stress', unit: '', d: 0, better: -1, bands: [[0, 25, 'c0', 'Low'], [26, 50, 'ok', 'Medium'], [51, 75, 'warn', 'High'], [76, 100, 'bad', 'Very high']] };
HUB.DAY_DRAWS.push('stressCard');
dash.draw('stressCard', (box) => {
  if (dash.data('stress').status === 'loading' && box.firstChild) return;
  const r = HUB.rows('stress').find((d) => d.date === HUB.day);
  box.replaceChildren();
  const bar = HUB.el('div', 'rbar3 s4');
  for (const z of ['c0', 'ok', 'warn', 'bad']) bar.appendChild(HUB.el('span', 'z-' + z));
  if (r) { const m = HUB.el('i', 'mark'); m.style.left = r.stress + '%'; bar.appendChild(m); }
  const row = HUB.el('div', 'cv');
  const st = HUB.status('stress', r ? r.stress : null, HUB.day);
  row.append(HUB.el('span', 'big', r ? String(r.stress) : '--'), HUB.el('span', 'st ' + st.cls, r ? st.text : 'No data'));
  box.append(bar, row);
});
dash.draw('stressWhy', (el) => {
  if (dash.data('stress').status === 'loading') return;
  const r = HUB.rows('stress').find((d) => d.date === HUB.view.end) || HUB.rows('stress').filter((d) => d.date <= HUB.view.end).pop();
  el.replaceChildren();
  if (!r) return;
  const parts = [['HRV vs normal', r.fromHrv], ['Resting HR vs normal', r.fromRhr], ['Breathing rate vs normal', r.fromResp], ['Recent training load', r.fromLoad]];
  el.append(HUB.el('li', null, `Starting point: 35 · ${d3.timeFormat('%b %-d')(HUB.lparse(r.date))}`));
  for (const [n, v] of parts) { const li = HUB.el('li'); li.append(HUB.el('span', null, n), HUB.el('span', v > 2 ? 'bad' : v < -2 ? 'c0' : 'mut', (v > 0 ? '+' : '') + v)); el.appendChild(li); }
  const t = HUB.el('li'); t.append(HUB.el('span', null, 'Stress'), HUB.el('span', null, String(r.stress))); el.appendChild(t);
});

// ── data.js ──
dash.loader('recovery', {
  description: 'Whoop daily recovery, HRV, resting heart rate, blood oxygen and skin temperature, newest first.',
  fn: ({ answer }) => {
    if (!answer || answer.connected === false) throw new Error('Whoop is not linked in Trampoline Note.');
    return (answer.recovery || []).filter((r) => r.recoveryScore != null)
      .map((r) => ({ date: r.date, recovery: r.recoveryScore, rhr: r.restingHeartRate, hrv: Math.round(r.hrvMs), spo2: r.spo2Pct == null ? null : Math.round(r.spo2Pct * 10) / 10, skin: r.skinTempC == null ? null : Math.round(r.skinTempC * 100) / 100 }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }
});

dash.loader('sleep', {
  description: 'Whoop sleep per night, newest first: the longest sleep of each day as the main sleep with its light, deep, REM and awake hours, respiratory rate and Whoop\'s own sleep need; naps (plus any second sleep) added up separately.',
  fn: ({ answer }) => {
    if (!answer || answer.connected === false) throw new Error('Whoop is not linked in Trampoline Note.');
    const by = new Map();
    for (const s of answer.sleep || []) {
      if (s.asleepHours == null) continue;
      const g = by.get(s.date) || by.set(s.date, { date: s.date, main: null, naps: 0 }).get(s.date);
      if (!s.nap && (!g.main || s.asleepHours > g.main.asleepHours)) { if (g.main) g.naps += g.main.asleepHours; g.main = s; }
      else g.naps += s.asleepHours;
    }
    const r2 = (v) => Math.round(v * 100) / 100;
    return [...by.values()].filter((g) => g.main)
      .map((g) => {
        const m = g.main, h = (v) => (v == null ? null : r2(v));
        return {
          date: g.date, hours: r2(m.asleepHours), performance: m.performancePct, start: m.start, end: m.end, naps: r2(g.naps),
          light: h(m.lightHours), deep: h(m.deepHours), rem: h(m.remHours), awake: h(m.awakeHours),
          resp: m.respiratoryRate == null ? null : Math.round(m.respiratoryRate * 10) / 10,
          efficiency: m.efficiencyPct == null ? null : Math.round(m.efficiencyPct), cycles: m.sleepCycles ?? null, disturbances: m.disturbances ?? null,
          needWhoop: m.sleepNeed ? r2(m.sleepNeed.totalHours) : null
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }
});

dash.loader('strain', {
  description: 'Whoop day strain (0–21) with average and max heart rate, one row per day (the highest if a day has two cycles), newest first.',
  fn: ({ answer }) => {
    if (!answer || answer.connected === false) throw new Error('Whoop is not linked in Trampoline Note.');
    const by = new Map();
    for (const c of answer.cycles || []) {
      if (c.strain == null) continue;
      const cur = by.get(c.date);
      if (!cur || c.strain > cur.strain) by.set(c.date, { date: c.date, strain: Math.round(c.strain * 10) / 10, avgHr: c.avgHeartRate, maxHr: c.maxHeartRate });
    }
    return [...by.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }
});

dash.loader('whoop_workouts', {
  description: 'Whoop workouts with sport, duration, strain, average heart rate and minutes in heart-rate zones 0–5, dated by the day they started in this device\'s time zone, newest first.',
  fn: ({ answer }) => {
    if (!answer || answer.connected === false) throw new Error('Whoop is not linked in Trampoline Note.');
    const day = (iso) => { const t = new Date(iso); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
    return (answer.workouts || []).filter((w) => w.start)
      .map((w) => ({ id: w.id, date: day(w.start), start: w.start, end: w.end, sport: w.sport || 'activity', minutes: w.durationMin, strain: Math.round((w.strain || 0) * 10) / 10, avgHr: w.avgHeartRate, hard: Array.isArray(w.zoneMinutes) ? Math.round(w.zoneMinutes[3] + w.zoneMinutes[4] + w.zoneMinutes[5]) : null, zones: Array.isArray(w.zoneMinutes) ? w.zoneMinutes : null }))
      .sort((a, b) => (a.start < b.start ? 1 : -1));
  }
});

dash.loader('weight', {
  description: 'Withings weigh-ins, one per day (the latest that day), newest first.',
  fn: ({ answer }) => {
    const byDay = new Map();
    for (const m of (answer && answer.measurements) || []) {
      if (typeof m.weight_kg !== 'number') continue;
      const day = String(m.date).slice(0, 10);
      if (!byDay.has(day) || byDay.get(day).at < m.date) byDay.set(day, { at: m.date, weight: Math.round(m.weight_kg * 10) / 10 });
    }
    return [...byDay].map(([date, v]) => ({ date, weight: v.weight })).sort((a, b) => (a.date < b.date ? 1 : -1));
  }
});

dash.loader('gym', {
  description: 'Hevy workouts with exercise and set counts and total volume (kg × reps), newest first.',
  fn: ({ answer }) => (((answer && answer.workouts) || []).map((w) => {
    const sets = (w.exercises || []).flatMap((e) => e.sets || []);
    return {
      id: w.id,
      date: HUB.lfmt(new Date(w.start_time)),
      start: w.start_time,
      title: w.title,
      exercises: (w.exercises || []).length,
      sets: sets.length,
      volume: Math.round(sets.reduce((a, s) => a + (s.weight_kg || 0) * (s.reps || 0), 0))
    };
  }))
});

dash.loader('scores', {
  description: 'Trampoline Note routine scores, newest first.',
  fn: ({ answer }) => (((answer && answer.scores) || []).map((s) => ({
    id: s.id,
    date: s.date,
    type: s.type,
    event: s.competition ? s.competition + (s.round ? ' (' + s.round + ')' : '') : s.type === 'competition' ? 'Competition' : 'Practice',
    routine: s.routine || '',
    execution: s.execution,
    difficulty: s.difficulty,
    tof: s.timeOfFlight,
    total: s.total,
    synchro: !!s.synchro
  })))
});

// Turns Trampoline Note training notes into estimated muscle load.
HUB.trampRows = function trampRows(notes, lib, cutoff) {
  const norm = (s) => String(s || '').toLowerCase().replace(/bar([tps])\b/g, 'br$1').replace(/\s+/g, ' ').trim();
  const parts = new Map();
  for (const s of (lib && lib.skills) || []) if (s.parts && s.parts.length) parts.set(norm(s.name), s.parts);
  for (const r of (lib && lib.routines) || []) parts.set(norm(r.name), r.lineup || []);
  const PER_SET = 25; // skill contacts that count as one gym set
  const W = { calves: 1, quadriceps: 0.8, glutes: 0.6 };
  const classify = (label) => {
    const name = label.replace(/\s*\(.*$/, '').trim();
    const code = (label.match(/\(([^)]*)\)/) || [])[1] || '';
    const flat = /^(jump|bounce|seat|stm|back|to feet|bd|h to seat|half to feet|tj|pj|sj|shape to|warm up)/i.test(name);
    const twistJump = /^(1\/1|1\/2|rudi swivel)/i.test(name);
    const dbl = /^(db|ho|hh|ro|rbo|dbo|double|h 1 3\/4|1 3\/4|f 1 3\/4)/i.test(name) || /^8\d\d/.test(code);
    const twist = /^(br|r\b|ro|rb|f\b|ho|hh|h\b|hb|1\/1|1\/2|rudi|corkscrew|barrel|full|fibo|fcs|cruise)/i.test(name);
    const straight = /\//.test(code) || /S$/.test(name);
    const m = {};
    const add = (k, v) => { m[k] = (m[k] || 0) + v; };
    for (const [k, v] of Object.entries(W)) add(k, v);
    if (flat) { if (/^(tj|pj|sj)/i.test(name)) add('abdominals', 0.3); }
    else if (twistJump) add('abdominals', 0.3);
    else {
      add('abdominals', 0.6); add('shoulders', 0.2); add('lower_back', straight ? 0.4 : 0.2);
      if (twist) add('abdominals', 0.3);
    }
    const f = dbl ? 1.5 : 1;
    for (const k in m) m[k] *= f;
    return m;
  };
  const expand = (item) => {
    let s = String(item).trim(), mult = 1;
    const x = s.match(/\s*×\s*(\d+)\s*$/);
    if (x) { mult = +x[1]; s = s.slice(0, x.index).trim(); }
    let list = null;
    const kind = (s.match(/^(routine|connection):\s*/i) || [])[1];
    if (kind) {
      s = s.replace(/^(routine|connection):\s*/i, '');
      const br = s.match(/\[(.*)\]\s*$/);
      if (br) list = br[1].split(/,\s*/).filter(Boolean);
      else list = parts.get(norm(s)) || Array(10).fill('BT (o)');
    } else if (/^(jump|bounce|warm up)/i.test(s)) list = Array(10).fill('Jump');
    else list = [s];
    const out = [];
    for (let i = 0; i < mult; i++) out.push(...list);
    return out;
  };
  const rows = [];
  for (const n of notes || []) {
    const start = n.date + 'T' + (n.start || '12:00');
    if (cutoff && Date.parse(n.date) < cutoff) continue;
    const load = {};
    let skills = 0;
    for (const row of n.rows || []) {
      const items = (row.items || []).flatMap(expand);
      if (!items.length) continue;
      items.unshift('Jump', 'Jump'); // a few build-up jumps before each turn
      for (const it of items) {
        if (it !== 'Jump') skills += 1;
        for (const [k, v] of Object.entries(classify(it))) load[k] = (load[k] || 0) + v;
      }
    }
    let first = true;
    for (const [muscle, v] of Object.entries(load)) {
      rows.push({ date: n.date, start, workout: 'Trampoline', exercise: 'Trampoline session', muscle, sets: Math.round((v / PER_SET) * 10) / 10, volume: 0, source: 'trampoline', skills: first ? skills : 0 });
      first = false;
    }
  }
  return rows;
};
dash.loader('tramp_load', {
  description: 'Trampoline sessions from your Trampoline Note training notes in the last 90 days. Each skill is counted (routines and connections split into their skills) and turned into an estimated number of sets per muscle: 25 skills make one set.',
  fn: async ({ answer, call }) => {
    const lib = await call('get_skill_library', {});
    return HUB.trampRows((answer && answer.notes) || [], lib, Date.now() - 92 * 864e5);
  }
});

dash.loader('muscle_sets', {
  description: 'Hevy workouts from the last 90 days, one row per exercise with its working sets and volume, tagged with the exercise\'s main muscle from your Hevy exercise library.',
  fn: async ({ answer, call }) => {
    const cutoff = Date.now() - 92 * 864e5;
    const workouts = [...((answer && answer.workouts) || [])];
    let page = 1;
    const pages = (answer && answer.page_count) || 1;
    while (page < pages && page < 15) {
      const last = workouts[workouts.length - 1];
      if (last && Date.parse(last.start_time) < cutoff) break;
      page += 1;
      const next = await call('hevy_get_workouts', { page, pageSize: 10 });
      workouts.push(...((next && next.workouts) || []));
    }
    const recent = workouts.filter((w) => Date.parse(w.start_time) >= cutoff);
    const titles = [...new Set(recent.flatMap((w) => (w.exercises || []).map((e) => e.title)))];
    const muscle = new Map();
    for (let i = 0; i < titles.length; i += 40) {
      const res = await call('hevy_get_exercise_templates', { names: titles.slice(i, i + 40) });
      for (const m of (res && res.results) || []) if (m.primary_muscle_group) muscle.set(m.name, m.primary_muscle_group);
    }
    const rows = [];
    for (const w of recent) for (const e of w.exercises || []) {
      const sets = (e.sets || []).filter((s) => s.type !== 'warmup');
      if (!sets.length) continue;
      rows.push({
        date: HUB.lfmt(new Date(w.start_time)),
        start: w.start_time,
        workout: w.title,
        exercise: e.title,
        muscle: muscle.get(e.title) || 'other',
        sets: sets.length,
        volume: Math.round(sets.reduce((a, s) => a + (s.weight_kg || 0) * (s.reps || 0), 0))
      });
    }
    return rows;
  }
});

}
