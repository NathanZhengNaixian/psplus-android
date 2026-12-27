// ==UserScript==
// @name         PractiScore Plus
// @namespace    https://github.com/naixian/ps-plus
// @license      GPL-3.0-or-later
// @version      0.4.6
// @description  Makes PractiScore result and squadding pages easier to read. Results: data bars, match type detection, Division and Class chips, % range slider, rank chart, instant Stage heat map, personal trend, what your mistakes cost and What if. Squadding and registration: Division and Class of every shooter, squad suggestions, friends, open-slot watch. Dashboard: your Division, squad, results and calendar. No third-party requests.
// @match        https://practiscore.com/results/*
// @match        https://www.practiscore.com/results/*
// @match        https://practiscore.com/*/squadding
// @match        https://www.practiscore.com/*/squadding
// @match        https://practiscore.com/*/shooter/*
// @match        https://www.practiscore.com/*/shooter/*
// @match        https://practiscore.com/dashboard*
// @match        https://www.practiscore.com/dashboard*
// @run-at       document-idle
// @noframes
// @grant        none
// @downloadURL https://update.greasyfork.org/scripts/598787/PractiScore%20Plus.user.js
// @updateURL https://update.greasyfork.org/scripts/598787/PractiScore%20Plus.meta.js
// ==/UserScript==

(() => {

'use strict';


// ---------- Core: storage, escaping, class order, colors, shared panel CSS ----------
function makeStore(area) {
  return {
    get(key, fallback = null) {
      try {
        const raw = area().getItem('psplus_' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { area().setItem('psplus_' + key, JSON.stringify(value)); } catch (e) { /* private mode or full */ }
    },
  };
}
const store = makeStore(() => localStorage);
const session = makeStore(() => sessionStorage);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

function debounce(fn, ms) {
  let timer = 0;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

// Match name shared by the squadding page and the results page (carries the start Stage over)
const matchNameKey = (title) => String(title || '')
  .replace(/\s*\|\s*PractiScore.*$/i, '').replace(/\s+squadding\s*$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

// "I am": name fragments in any order ("zheng nathan"), several names with commas, or a member number
function meMatcher(query) {
  const names = String(query || '').toLowerCase().split(/[,，]/).map((q) => q.trim()).filter(Boolean);
  const test = (name, mem) => {
    const n = name.toLowerCase();
    return names.some((q) => q === String(mem || '').toLowerCase() || q.split(/\s+/).every((w) => n.includes(w)));
  };
  test.exact = (name) => names.includes(name.toLowerCase());
  return test;
}

// Built-in Class order, strongest first. Used when the match does not state its own order.
const CLASS_ORDER = ['GM', 'G', 'M', 'A', 'B', 'C', 'D', 'U', 'DM', 'MA', 'EX', 'SS', 'MM', 'NV', 'NOV', 'UN', 'X'];
const CLASS_TIPS = {
  GM: 'Grandmaster', G: 'Grandmaster', M: 'Master', U: 'Unclassified',
  DM: 'Distinguished Master', MA: 'Master', EX: 'Expert', SS: 'Sharpshooter', MM: 'Marksman', NV: 'Novice', NOV: 'Novice', UN: 'Unclassified',
};
const CLASS_LEVEL = { GM: 7, G: 7, DM: 7, M: 6, MA: 6, A: 5, EX: 5, B: 4, SS: 4, C: 3, MM: 3, D: 2, NV: 2, NOV: 2 };
const normClass = (c) => String(c || '').trim().toUpperCase();
function classRank(c) {
  const k = normClass(c);
  if (!k || k === '—') return 999;
  const i = CLASS_ORDER.indexOf(k);
  return i === -1 ? 500 : i;
}
const isClassToken = (s) => CLASS_ORDER.includes(normClass(s));
const classLevel = (c) => CLASS_LEVEL[normClass(c)];

const DIV_ABBR = {
  'limited optics': 'LO', 'carry optics': 'CO', production: 'PROD', limited: 'LIM', 'limited 10': 'L10',
  open: 'OPEN', pcc: 'PCC', 'pistol caliber carbine': 'PCC', 'single stack': 'SS', revolver: 'REV', 'production optics': 'PO',
  standard: 'STD', classic: 'CLS', modified: 'MOD', 'standard manual': 'SM', 'open semi-auto': 'OSA',
};
// Is it the same Division? Known names in any spelling (CO = Carry Optics); others only by the full name, never by initials
const divKey = (name) => { const d = String(name || '').trim(); return DIV_ABBR[d.toLowerCase()] || d.toUpperCase(); };
function divAbbr(name) {
  const d = String(name || '').trim();
  return DIV_ABBR[d.toLowerCase()] || (d.length <= 5 ? d.toUpperCase() : d.split(/\s+/).map((w) => w[0]).join('').toUpperCase());
}

// White text on any of these is at least 4.5:1
const DIV_COLORS = ['#2563eb', '#15803d', '#b45309', '#9333ea', '#dc2626', '#0e7490', '#be185d', '#4d7c0f', '#4b5563', '#6d28d9'];
const CLASS_COLORS = {
  GM: '#7c2d12', G: '#7c2d12', DM: '#7c2d12', M: '#c2410c', MA: '#c2410c', A: '#2563eb', EX: '#2563eb', B: '#0891b2', SS: '#0891b2',
  C: '#16a34a', MM: '#16a34a', D: '#84cc16', NV: '#84cc16', NOV: '#84cc16', U: '#9ca3af', UN: '#9ca3af', X: '#6b7280',
};
const classColor = (c) => CLASS_COLORS[normClass(c)] || '#cbd5e1';

// Both panels live in a Shadow DOM, so the site's CSS cannot reach them
const UI_BASE_CSS = `
:host{all:initial;display:block;margin:10px 0;clear:both;color-scheme:light;
  --ink:#1f2937;--muted:#4b5563;--line:#d6dbe3;--ctl:#858e9c;--brand:#1d4ed8;--tint:#e8effe;--bar:#93c5fd;--track:#eef2f7;
  --soft:#f8fafc;--hit:#fef9c3;--up:#15803d;--down:#b91c1c;
  --tap:26px}
*{box-sizing:border-box}
[hidden]{display:none !important}
.panel{container-type:inline-size;width:100%;font:13px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:6px;padding:10px 12px;text-align:left}
:focus-visible{outline:2px solid var(--brand);outline-offset:2px}

/* controls */
.btn,.chip{font:inherit;min-height:var(--tap);border:1px solid var(--ctl);background:var(--soft);border-radius:999px;padding:1px 10px;cursor:pointer;color:var(--ink);white-space:nowrap}
input,select{font:inherit;color:var(--ink);background:#fff;min-height:var(--tap);border:1px solid var(--ctl);border-radius:4px;padding:2px 6px}
input[type=text]{width:150px}
input[type=checkbox]{min-height:0;width:15px;height:15px;margin:0;accent-color:var(--brand)}
input.bad{border-color:var(--down)}
label{display:inline-flex;gap:5px;align-items:center;min-height:var(--tap);cursor:pointer}
@media (hover:hover){.btn:not(.on):hover,.chip:not(.on):hover{border-color:var(--brand);color:var(--brand)}}
.bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.brand{font-weight:700;color:var(--brand)}
.type{font-size:11px;color:var(--brand);background:var(--tint);border-radius:999px;padding:0 8px}
.type:empty{display:none}
.end{margin-left:auto;display:flex;gap:6px}
.chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#picks{gap:8px 16px}
.chips>span:not(.chips){color:var(--muted);margin-right:2px}
.chip.on,.btn.on{background:var(--brand);border-color:var(--brand);color:#fff}

.note{color:var(--muted);margin:4px 0}
@media (pointer:coarse){
  :host{--tap:34px}
  input[type=text],input[type=number],select{font-size:16px}
  input[type=checkbox]{width:18px;height:18px}
}
`;

// ---------- Match model: everything is computed from the data the page already holds ----------
// results[0] = Match, results[1..N] = the Stages that are not deleted. No DOM and no network here.
const LOWER_WINS = { timeplus: true, idpa: true, sc: true, scsa: true, uspsa_p: false, timeplus_p: false };

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function parseCats(v) {
  let list = v;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return [];
    try { list = JSON.parse(s); } catch (e) { list = s.replace(/[[\]"]/g, '').split(','); }
  }
  return Array.isArray(list) ? list.map((x) => String(x).trim()).filter(Boolean) : [];
}

function buildModel(matchDef, scores, results) {
  try {
    if (!matchDef || !Array.isArray(results) || !Array.isArray(results[0]) || !Array.isArray(matchDef.match_shooters)) return null;
    const type = String(matchDef.match_type || '');
    const shooters = new Map();
    matchDef.match_shooters.forEach((s) => {
      if (!s || s.sh_uid == null) return;
      const alias = matchDef.match_subtype === 'sass' && s.sh_al;
      shooters.set(String(s.sh_uid), {
        id: String(s.sh_uid),
        name: String(alias || `${s.sh_fn || ''} ${s.sh_ln || ''}`).replace(/\s+/g, ' ').trim(),
        mem: String(s.sh_id || '').trim(),
        div: String(s.sh_dvp || ''),
        cls: String(s.sh_grd || ''),
        cats: parseCats(s.sh_ctgs),
        pf: String(s.sh_pf || '').toUpperCase(),
        squad: s.sh_sqd == null ? '' : String(s.sh_sqd),
        dq: !!s.sh_dq,
      });
    });

    const stages = [];
    let level = 0;
    (matchDef.match_stages || []).forEach((st) => {
      if (!st || st.stage_deleted) return; // deleted Stages have no entry in results
      level += 1;
      if (!Array.isArray(results[level])) return;
      stages.push({
        level,
        n: st.stage_number || level,
        name: String(st.stage_name || ''),
        code: st.stage_classifier ? String(st.stage_classifiercode || '') : '',
        uuid: st.stage_uuid,
        chrono: /chrono/i.test(st.stage_scoretype || ''),
      });
    });

    const lower = type in LOWER_WINS ? LOWER_WINS[type] : inferLower(results[0]);
    const rows = [];
    [{ level: 0 }].concat(stages).forEach((st) => {
      rows[st.level] = readLevel(results[st.level], shooters, lower, st);
    });
    if (!rows[0].size) return null;
    const model = { type, sub: String(matchDef.match_subtype || ''), lower, stages, shooters, rows, additive: false, cache: new Map() };
    model.additive = isAdditive(model);
    return model;
  } catch (e) { return null; } // an unknown data shape must never break the page
}

// ---------- Divisions the user does not want to see ----------
// The page's results as if nobody had shot those Divisions. Only the numbers of the whole field change: on every
// Stage the best shooter left gets the full Stage points and everybody else moves up in proportion; what the match
// result has besides the Stages (penalties) stays. Numbers inside a Division are untouched.
// Only for hit factor matches; null when there is nothing to change.
function withoutDivisions(matchDef, results, gone) {
  if (!gone.size || !matchDef || matchDef.match_type !== 'uspsa_p') return null;
  const people = new Map(matchDef.match_shooters.filter(Boolean).map((s) => [String(s.sh_uid), s]));
  const kept = (r) => { const s = r && people.get(String(r.shooterId)); return !!s && !gone.has(String(s.sh_dvp || '')); };
  const counts = (r) => !people.get(String(r.shooterId)).sh_dq;
  const top = (list) => list.filter(counts).reduce((m, r) => Math.max(m, toNum(r.resultCombined)), 0);
  const more = new Map(); // shooter id -> points won on all Stages
  const level = (list, value) => { // new result, % and place of everybody left
    const now = list.map((r) => ({ r, old: toNum(r.rankCombined), v: value(r) }));
    const field = now.filter((x) => counts(x.r));
    const best = field.reduce((m, x) => Math.max(m, x.v), 0);
    const ahead = (a, b) => a.v > b.v + 1e-6 || (Math.abs(a.v - b.v) <= 1e-6 && a.old < b.old); // a tie stays a tie
    return now.map((x) => ({
      ...x.r,
      resultCombined: x.v.toFixed(4),
      percentCombined: (best > 0 ? (x.v / best) * 100 : 0).toFixed(2),
      rankCombined: counts(x.r) && x.old ? 1 + field.filter((y) => y.old && ahead(y, x)).length : x.r.rankCombined,
    })).sort((a, b) => toNum(a.rankCombined) - toNum(b.rankCombined));
  };
  const stages = results.slice(1).map((all) => {
    if (!Array.isArray(all)) return all; // a Stage without results
    const list = all.filter(kept);
    const [was, now] = [top(all.filter((r) => r && people.has(String(r.shooterId)))), top(list)];
    const scale = now > 0 ? was / now : 1;
    return level(list, (r) => {
      const old = toNum(r.resultCombined);
      const id = String(r.shooterId);
      more.set(id, (more.get(id) || 0) + old * (scale - 1));
      return old * scale;
    });
  });
  // An official total of 0 stays 0: how far below 0 the penalties went is not known
  const total = (r) => { const old = toNum(r.resultCombined); return old > 0 ? Math.max(0, old + (more.get(String(r.shooterId)) || 0)) : 0; };
  return [level(results[0].filter(kept), total), ...stages];
}

// Unknown sports: does the winner have the smaller result?
function inferLower(rows) {
  const ranked = (rows || []).filter((r) => r && toNum(r.rankCombined) > 0 && toNum(r.resultCombined) > 0)
    .sort((a, b) => toNum(a.rankCombined) - toNum(b.rankCombined));
  const best = ranked.length ? toNum(ranked[0].resultCombined) : 0;
  return ranked.filter((r) => toNum(r.resultCombined) > best).length * 2 > ranked.length - 1; // most, not all: someone may have missed a Stage
}

const given = (v) => (v == null || v === '' ? NaN : toNum(v)); // NaN = the site gave no value

function readLevel(list, shooters, lower, stage) {
  const out = new Map();
  (list || []).forEach((r) => {
    const id = r && String(r.shooterId);
    const s = shooters.get(id);
    if (!s) return;
    const d = r.details || {};
    const hits = {
      A: toNum(d.A), B: toNum(d.B), C: toNum(d.C), D: toNum(d.D), M: toNum(d.M), NS: toNum(d.NS), NPM: toNum(d.NPM), Proc: toNum(d.P != null ? d.P : d.Proc),
    };
    const resAll = toNum(r.resultCombined != null ? r.resultCombined : r.result);
    const resDiv = toNum(r.result != null ? r.result : r.resultCombined);
    const hf = toNum(d.HF);
    const time = toNum(d.Time != null ? d.Time : d.TotalTime);
    const shot = !stage.chrono && (time > 0 || hf > 0 || resAll > 0 || Object.values(hits).some((n) => n > 0));
    out.set(id, {
      id,
      pctDiv: given(r.percent),
      pctAll: given(r.percentCombined),
      resDiv,
      resAll,
      rankDiv: s.dq ? null : toNum(r.rank) || null,
      rankAll: s.dq ? null : toNum(r.rankCombined) || null,
      hf,
      time,
      pts: rawPoints(s, hits, hf, time),
      hits,
      extra: penaltyText(d),
      shot,
    });
  });
  fillPercents(out, shooters, lower);
  shooters.forEach((s) => { // the site lists DQs that are missing from the results
    if (s.dq && !out.has(s.id)) {
      out.set(s.id, {
        id: s.id, pctDiv: 0, pctAll: 0, resDiv: 0, resAll: 0, rankDiv: null, rankAll: null, hf: 0, time: 0, pts: 0,
        hits: { A: 0, B: 0, C: 0, D: 0, M: 0, NS: 0, NPM: 0, Proc: 0 }, extra: '', shot: false,
      });
    }
  });
  return out;
}

// Time sports: "PD 12 · Pen 5.00", or on a Time Plus Stage every penalty by name
function penaltyText(d) {
  return Object.keys(d).filter((k) => !/^(Total)?Time$|^Final$|^HF$|^S\d+$/i.test(k) && toNum(d[k]) > 0)
    .slice(0, 4).map((k) => `${k} ${d[k]}`).join(' · ');
}

// Value of every hit, before penalties
function hitPoints(s, h) {
  const major = s.pf === 'MAJOR';
  return 5 * h.A + (major ? 4 : 3) * (h.B + h.C) + (major ? 2 : 1) * h.D;
}
function rawPoints(s, h, hf, time) {
  if (hf > 0 && time > 0) return Math.round(hf * time); // also right when extra penalties apply
  return Math.max(0, hitPoints(s, h) - 10 * (h.M + h.NS + h.Proc));
}

// Derive % only where the site did not give one
function fillPercents(map, shooters, lower) {
  const rows = [...map.values()];
  if (!rows.some((r) => Number.isNaN(r.pctDiv) || Number.isNaN(r.pctAll))) return;
  const best = {};
  const better = (key, v) => {
    if (v > 0 && (!(key in best) || (lower ? v < best[key] : v > best[key]))) best[key] = v;
  };
  rows.forEach((r) => {
    const s = shooters.get(r.id);
    if (s.dq) return;
    better('all', r.resAll);
    better('div:' + s.div, r.resDiv);
  });
  const pct = (v, b) => (v > 0 && b > 0 ? (lower ? b / v : v / b) * 100 : 0);
  rows.forEach((r) => {
    if (Number.isNaN(r.pctAll)) r.pctAll = pct(r.resAll, best.all);
    if (Number.isNaN(r.pctDiv)) r.pctDiv = pct(r.resDiv, best['div:' + shooters.get(r.id).div]);
  });
}

function isAdditive(model) {
  let ok = 0;
  let all = 0;
  model.rows[0].forEach((r) => {
    if (!r.shot || model.shooters.get(r.id).dq) return;
    const sum = model.stages.reduce((t, st) => t + ((model.rows[st.level].get(r.id) || {}).resAll || 0), 0);
    all += 1;
    if (Math.abs(sum - r.resAll) <= 0.02 * (model.stages.length + 1)) ok += 1;
  });
  return all > 0 && ok / all >= 0.5;
}

// div '' = the whole field
const pctOf = (row, div) => (div ? row.pctDiv : row.pctAll);
const resOf = (row, div) => (div ? row.resDiv : row.resAll);
const rankOf = (row, div) => (div ? row.rankDiv : row.rankAll);

function inScope(s, scope) {
  const { div = '', cls = '', cat = '' } = scope || {};
  return (!div || s.div === div) && (!cls || s.cls === cls) && (!cat || s.cats.includes(cat));
}

function cached(model, key, make) {
  if (!model.cache.has(key)) model.cache.set(key, make());
  return model.cache.get(key);
}

// Best values of one Division (or the whole field) on one Stage
function stageBest(model, level, div) {
  return cached(model, `best|${level}|${div}`, () => {
    const best = { hf: 0, time: 0, pct: 0 };
    model.rows[level].forEach((r) => {
      const s = model.shooters.get(r.id);
      if (!r.shot || s.dq || (div && s.div !== div)) return;
      best.hf = Math.max(best.hf, r.hf);
      best.pct = Math.max(best.pct, r.pctAll);
      if (r.resAll > 0 && (!best.time || r.resAll < best.time)) best.time = r.resAll;
    });
    return best;
  });
}

function stagePct(model, id, level, div) {
  const r = model.rows[level] && model.rows[level].get(id);
  if (!r || !r.shot) return null;
  if (!div || model.shooters.get(id).div === div) return pctOf(r, div);
  // Someone from another Division: scale against this Division's best, so it can pass 100
  const best = stageBest(model, level, div);
  if (best.hf > 0) return (r.hf / best.hf) * 100;
  if (model.lower) return best.time > 0 && r.resAll > 0 ? (best.time / r.resAll) * 100 : null;
  return best.pct > 0 ? (r.pctAll / best.pct) * 100 : null;
}

function averages(model, ids, div) {
  return model.stages.map((st) => {
    let sum = 0;
    let n = 0;
    ids.forEach((id) => {
      const s = model.shooters.get(id);
      const v = s && !s.dq ? stagePct(model, id, st.level, div) : null;
      if (v !== null) { sum += v; n += 1; }
    });
    return n ? sum / n : null;
  });
}

// ---------- Real shooting order, from the time stamps of the scores ----------
function timeline(model, scores) {
  return cached(model, 'timeline', () => {
    const levelOf = new Map(model.stages.filter((st) => !st.chrono).map((st) => [st.uuid, st.level]));
    const byShooter = new Map();
    ((scores && scores.match_scores) || []).forEach((st) => {
      const level = levelOf.get(st.stage_uuid);
      if (level === undefined) return;
      (st.stage_stagescores || []).forEach((x) => {
        const id = String(x.shtr);
        if (!x.mod || !model.shooters.has(id)) return;
        if (!byShooter.has(id)) byShooter.set(id, []);
        const list = byShooter.get(id);
        if (!list.some((y) => y[1] === level)) list.push([String(x.mod), level]); // a double entry counts once
      });
    });
    const squads = new Map();
    model.shooters.forEach((s) => {
      const list = byShooter.get(s.id);
      if (!list || !s.squad) return;
      if (!squads.has(s.squad)) squads.set(s.squad, { size: 0, full: [] });
      const q = squads.get(s.squad);
      q.size += 1;
      if (list.length === levelOf.size) q.full.push(list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]));
    });
    return squads;
  });
}

function mostCommon(list) {
  const count = new Map();
  let top = null;
  list.forEach((k) => {
    count.set(k, (count.get(k) || 0) + 1);
    if (top === null || count.get(k) > count.get(top)) top = k;
  });
  return { key: top, n: top === null ? 0 : count.get(top) };
}

// A late score edit moves one shooter's time stamp, so the squad decides by majority
function squadOrder(model, scores, squad) {
  const q = timeline(model, scores).get(String(squad));
  if (!q || !q.full.length || (q.full.length < 3 && q.full.length < q.size)) return null;
  const first = mostCommon(q.full.map((o) => o[0]));
  if (first.n * 2 <= q.full.length) return null;
  return mostCommon(q.full.filter((o) => o[0] === first.key).map((o) => o.join(','))).key.split(',').map(Number);
}

function shotOrder(model, order, startLevel) {
  const list = model.stages;
  if (order && order.length && (startLevel == null || order[0] === startLevel)) {
    const seq = order.map((l) => list.find((st) => st.level === l)).filter(Boolean);
    return seq.concat(list.filter((st) => !seq.includes(st)));
  }
  const i = startLevel == null ? 0 : list.findIndex((st) => st.level === startLevel);
  return i > 0 ? list.slice(i).concat(list.slice(0, i)) : list.slice();
}

// ---------- What if ----------
function whatIfMode(model) {
  if (model.official) return whatIfMode(model.official); // Divisions left out: the match is still scored the same way
  // Results can be posted during the match: skip Stages nobody has shot yet
  const scored = model.stages.filter((st) => !st.chrono && [...model.rows[st.level].values()].some((r) => r.shot));
  const every = (test) => scored.length > 0 && scored.every((st) => [...model.rows[st.level].values()].some(test));
  if (model.lower) return every((r) => r.resAll > 0) ? 'time' : null;
  return every((r) => r.hf > 0 && r.resAll > 0) ? 'hf' : null;
}

// Starts from the official match result and adds the change of every edited Stage. Without edits the
// ranks are therefore the official ones, and match-level penalties are kept.
function whatIf(model, id, edits, scope) {
  const mode = whatIfMode(model);
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  if (!mode || !me || me.dq || !model.rows[0].has(id) || (div && me.div !== div)) return null;

  // Scoring group: the whole Division or the whole field. A Class filter only decides who is listed.
  const group = [];
  model.rows[0].forEach((r) => {
    const s = model.shooters.get(r.id);
    if (s.dq || (div && s.div !== div)) return;
    group.push({ id: r.id, name: s.name, div: s.div, old: resOf(r, div), delta: 0, pct0: pctOf(r, div), rank0: rankOf(r, div) || Infinity, last: false });
  });
  const byRank = (a, b) => a.rank0 - b.rank0 || (model.lower ? a.old - b.old : b.old - a.old);
  group.sort(byRank);
  if (model.lower) { // someone below a larger total has not finished the match: keep them last
    let max = 0;
    group.forEach((x) => { if (x.old < max - 0.005 || !(x.old > 0)) x.last = true; else max = Math.max(max, x.old); });
  }
  group.forEach((x, i) => { x.i = i; });
  const byId = new Map(group.map((x) => [x.id, x]));

  const stage = {};
  model.stages.forEach((st) => {
    const e = edits && edits[st.level];
    if (!e || st.chrono) return;
    const had = model.rows[st.level].get(id);
    const mine = had && had.shot ? had : null; // a Stage that was not shot can be filled in too
    const rows = group.map((x) => model.rows[st.level].get(x.id)).filter((r) => r && r.shot);
    const val = mode === 'hf' ? (r) => r.hf : (r) => r.resAll;
    const others = rows.filter((r) => r.id !== id);
    const top = (list) => list.reduce((b, v) => (v > 0 && (!b || (model.lower ? v < b : v > b)) ? v : b), 0);
    let now;
    if (mode === 'hf') {
      if (!(e.pts >= 0) || !(e.time > 0) || !Number.isFinite(e.pts / e.time) || e.time === Infinity) return;
      now = Math.round((e.pts / e.time) * 1e4) / 1e4; // official hit factors have 4 decimals
    } else {
      if (!(e.final > 0) || e.final === Infinity) return;
      now = e.final;
    }
    const oldBest = top(rows.map(val));
    const newBest = top(others.map(val).concat(now));
    if (mode === 'hf') {
      const full = model.official ? [...model.official.rows[st.level].values()].filter((r) => !model.official.shooters.get(r.id).dq) : [];
      const max = Math.max(0, ...rows.map((r) => resOf(r, div)), ...full.map((r) => r.resAll)); // the Stage winner earns the Stage's full points
      byId.get(id).delta += (newBest > 0 ? (now / newBest) * max : 0) - (mine ? resOf(mine, div) : 0);
      if (oldBest > 0 && newBest > 0 && newBest !== oldBest) {
        others.forEach((r) => { byId.get(r.id).delta += resOf(r, div) * (oldBest / newBest - 1); });
      }
    } else {
      byId.get(id).delta += now - (mine ? mine.resAll : 0);
    }
    const pct = (v, b) => (v > 0 && b > 0 ? (model.lower ? b / v : v / b) * 100 : 0);
    const listed = others.filter((r) => inScope(model.shooters.get(r.id), scope));
    const rank = (v) => 1 + listed.filter((r) => val(r) > 0 && (model.lower ? val(r) < v : val(r) > v)).length;
    stage[st.level] = {
      before: mine ? { pct: pct(val(mine), oldBest), rank: rank(val(mine)) } : null,
      after: { pct: pct(now, newBest), rank: rank(now) },
      n: listed.length + 1,
    };
  });

  const edited = Object.keys(stage).length > 0;
  const self = byId.get(id);
  if (self.last && edited) { // every Stage has a time now: ranked with the finishers
    self.last = !model.stages.every((st) => st.chrono || stage[st.level] || (model.rows[st.level].get(id) || {}).shot);
  }
  group.forEach((x) => { x.total = Math.max(0, x.old + x.delta); });
  const after = edited
    ? group.slice().sort((a, b) => (a.last - b.last) || (model.lower ? a.total - b.total : b.total - a.total) || a.i - b.i)
    : group;
  const best = after.length ? after[0].total : 0;
  const pctNow = (x) => {
    if (!edited) return x.pct0;
    if (!(x.total > 0) || !(best > 0) || x.last) return 0;
    return (model.lower ? best / x.total : x.total / best) * 100;
  };
  const listed = (x) => x.id === id || inScope(model.shooters.get(x.id), scope);
  // Equal results share a rank, like on the site
  const ranks = (arr, same) => {
    const out = new Map();
    arr.forEach((x, i) => out.set(x.id, i && same(x, arr[i - 1]) ? out.get(arr[i - 1].id) : i + 1));
    return out;
  };
  const was = ranks(group.filter(listed), (x, y) => x.rank0 === y.rank0 && x.old === y.old);
  const shown = after.filter(listed);
  const now = edited ? ranks(shown, (x, y) => x.last === y.last && Math.abs(x.total - y.total) < 1e-9) : was;
  const list = shown.map((x) => ({ id: x.id, name: x.name, div: x.div, rank: now.get(x.id), was: was.get(x.id), total: x.total, pct: pctNow(x) }));
  const mineNow = list.find((x) => x.id === id);
  return {
    before: { rank: was.get(id), pct: self.pct0, total: self.old },
    after: { rank: mineNow.rank, pct: mineNow.pct, total: mineNow.total },
    n: list.length,
    list,
    stage,
  };
}

// ---------- What the mistakes cost ----------
// Scores the match again without them: every miss an A, no no-shoots, no procedurals, same times.
// Points and place come from whatIf(), all Stages at once (adding up places per Stage would be wrong).
// Returns null when the hits do not explain the official points (other penalties, odd scoring).
function mistakeCost(model, id, scope) {
  const mode = whatIfMode(model);
  const s = model.shooters.get(id);
  if (!mode || !s) return null;
  const rows = model.stages.map((st) => [st.level, model.rows[st.level].get(id)]).filter(([, r]) => r && r.shot);
  const clean = {}; // no misses, no-shoots, procedurals; or no added time
  if (mode === 'time') {
    if (!/^(timeplus|idpa)$/.test(model.type)) return null;
    let seconds = 0;
    for (const [level, r] of rows) {
      if (!(r.time > 0)) return null;
      const added = r.resAll - r.time;
      if (added > 0.005) { clean[level] = { final: r.time }; seconds += added; }
    }
    const m = model.rows[0].get(id);
    if (!m || !(m.time > 0) || Math.abs(m.resAll - m.time - seconds) > 0.05) return null; // the Stages must explain the match
    const w = whatIf(model, id, clean, scope);
    return w && { mode, seconds, before: w.before, after: w.after };
  }
  const allA = {}; // C and D count as A, mistakes stay
  const count = { M: 0, NS: 0, Proc: 0 };
  for (const [level, r] of rows) {
    const h = r.hits;
    const wrong = h.M + h.NS + h.Proc;
    const net = hitPoints(s, h) - 10 * wrong;
    if (Math.abs(Math.max(0, net) - r.pts) > 1.01 || !(r.time > 0)) return null;
    const perfect = 5 * (h.A + h.B + h.C + h.D);
    if (wrong) clean[level] = { pts: hitPoints(s, h) + 5 * h.M, time: r.time };
    if (perfect > hitPoints(s, h)) allA[level] = { pts: Math.max(0, perfect - 10 * wrong), time: r.time };
    Object.keys(count).forEach((k) => { count[k] += h[k]; });
  }
  const w = whatIf(model, id, clean, scope);
  const c = whatIf(model, id, allA, scope);
  return w && { mode, count, points: w.after.total - w.before.total, hits: c.after.total - c.before.total, before: w.before, after: w.after };
}

// ---------- Match story ----------
// Place after every Stage, in the given order, with everybody compared on the same Stages.
// null = this shooter has no result there (time sports: from there on).
function rankStory(model, id, scope, stages) {
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  if (!me || me.dq || (div && me.div !== div)) return stages.map(() => null);
  const people = [...model.rows[0].keys()].filter((x) => { const s = model.shooters.get(x); return !s.dq && (x === id || inScope(s, scope)); });
  const total = new Map(people.map((x) => [x, 0]));
  const places = stages.map((st) => {
    people.forEach((x) => {
      const r = model.rows[st.level].get(x);
      total.set(x, total.get(x) + (r && r.shot ? resOf(r, div) : model.lower ? Infinity : 0));
    });
    const mine = total.get(id);
    const r = model.rows[st.level].get(id);
    if (!Number.isFinite(mine) || !r || !r.shot) return null;
    return 1 + people.filter((x) => (model.lower ? total.get(x) < mine - 1e-6 : total.get(x) > mine + 1e-6)).length;
  });
  return places;
}

// ---------- Time or points? ----------
// Splits the gap to the shooters right above into time and hits (points shot, with misses and penalties).
// Hit factor = points / time, so neither part stands alone: each is the mean of changing it first and changing
// it last. The two parts then add up to the official gap. Positive = they are better there.
// A Stage where nobody has a time (Fixed Time) can only differ in hits, so all of its official gap goes there.
// People without a result on every Stage, or whose gap the Stages do not explain, are left out.
// Returns null when there is nothing to say, { why, stages } when it cannot be split.
function timeOrPoints(model, id, scope, count = 5) {
  const div = (scope && scope.div) || '';
  const me = model.shooters.get(id);
  const match = model.rows[0].get(id);
  if (!/^(uspsa_p|timeplus|idpa)$/.test(model.type)) return null; // Steel Challenge is time only
  if (!me || me.dq || !match || !rankOf(match, div) || (div && me.div !== div)) return null;
  const above = [...model.rows[0].values()]
    .filter((r) => { const s = model.shooters.get(r.id); return !s.dq && inScope(s, scope) && rankOf(r, div) && rankOf(r, div) < rankOf(match, div); })
    .sort((a, b) => rankOf(b, div) - rankOf(a, div));
  if (!above.length) return null;

  const mode = model.lower ? 'time' : 'hf';
  const some = (st, test) => [...model.rows[st.level].values()].some(test);
  const shot = model.stages.filter((st) => !st.chrono && some(st, (r) => r.shot));
  const untimed = mode === 'hf' ? shot.filter((st) => !some(st, (r) => r.time > 0)) : [];
  const odd = shot.filter((st) => !untimed.includes(st) && !some(st, mode === 'hf' ? (r) => r.hf > 0 && r.time > 0 : (r) => r.time > 0));
  if (odd.length || !shot.length) return { why: 'scoring', stages: odd };
  const missed = shot.filter((st) => { const r = model.rows[st.level].get(id); return !r || !r.shot || !(r.time > 0 || untimed.includes(st)); });
  if (missed.length) return { why: 'missed', stages: missed };
  const stages = shot.map((st) => {
    const top = Math.max(0, ...[...model.rows[st.level].values()].filter((r) => !div || model.shooters.get(r.id).div === div).map((r) => resOf(r, div)));
    const { hf } = stageBest(model, st.level, div);
    return { level: st.level, untimed: untimed.includes(st), perHf: hf > 0 ? top / hf : 0 }; // match points for one hit factor
  });
  const split = (r) => {
    const gap = model.lower ? resOf(match, div) - resOf(r, div) : resOf(r, div) - resOf(match, div);
    let time = 0;
    let hits = 0;
    for (const { level, perHf, untimed: noTime } of stages) {
      const a = model.rows[level].get(id);
      const b = model.rows[level].get(r.id);
      if (!b || !b.shot || !(b.time > 0 || noTime)) return null;
      if (noTime) {
        hits += resOf(b, div) - resOf(a, div);
      } else if (mode === 'time') {
        time += a.time - b.time;
        hits += (a.resAll - a.time) - (b.resAll - b.time);
      } else {
        const [p, q] = [a.hf * a.time, b.hf * b.time]; // points, not rounded
        time += perHf * ((p + q) / 2) * (1 / b.time - 1 / a.time);
        hits += perHf * (q - p) * ((1 / a.time + 1 / b.time) / 2);
      }
    }
    if (Math.abs(time + hits - gap) > 0.02 * (stages.length + 1)) return null;
    return { id: r.id, rank: rankOf(r, div), gap, time, hits };
  };
  const list = above.map(split).filter(Boolean).slice(0, count).reverse();
  if (!list.length) return { why: 'above', stages: [] };
  const mean = (k) => list.reduce((n, x) => n + x[k], 0) / list.length;
  return { mode, list, untimed, gap: mean('gap'), time: mean('time'), hits: mean('hits') };
}

// ---------- My results: your own results, saved in this browser ----------
// Results pages cannot be read in the background, so a match is saved when you open it.
// Only entries under the name of your PractiScore account are saved (the Dashboard tells us that name);
// "I am" is not used, because it may hold a friend's name. Nobody else's result is ever stored.
const personKey = (name) => String(name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' '); // any word order
const ACCOUNT = 'account'; // name of the signed-in PractiScore account
const historyKey = () => 'history:' + personKey(store.get(ACCOUNT, '')); // one list per account
// { on, also: other names you register with, matches: { match id: { name, date, type, entries: [...] } } }
function loadHistory() {
  const h = store.get(historyKey(), null);
  const ok = h && typeof h === 'object' && h.matches && typeof h.matches === 'object' && !Array.isArray(h.matches);
  return ok ? { on: h.on !== false, also: String(h.also || ''), matches: h.matches } : { on: true, also: '', matches: {} };
}
const saveHistory = (h) => store.set(historyKey(), h);
const resultsId = (path) => ((String(path).match(/^\/results\/(?:[^/]+\/)?([0-9a-f]{8}-[0-9a-f-]{27})/i) || [])[1] || '').toLowerCase();

// Your entries in one match; several when you shot several Divisions
function myEntries(model, names, members) {
  const keys = new Set(names.map(personKey).filter((k) => k.includes(' '))); // first and last name, so no guessing
  const group = (list, s, div) => list.filter((x) => !x.dq && (!div || x.div === s.div)).length;
  const people = [...model.rows[0].keys()].map((id) => model.shooters.get(id));
  return people.filter((s) => keys.has(personKey(s.name)) || (s.mem && members.has(s.mem.toLowerCase())))
    .map((s) => {
      const r = model.rows[0].get(s.id);
      const sum = { A: 0, C: 0, D: 0, M: 0, NS: 0, Proc: 0 };
      const stages = [];
      model.stages.forEach((st) => {
        const x = model.rows[st.level].get(s.id);
        if (!x || !x.shot) return;
        Object.keys(sum).forEach((k) => { sum[k] += x.hits[k]; });
        stages.push({ n: st.n, name: st.name, code: st.code, pct: x.pctDiv, hf: x.hf, result: x.resAll });
      });
      return {
        div: s.div, cls: s.cls, mem: s.mem, dq: s.dq, rank: r.rankDiv, of: group(people, s, true), pct: r.pctDiv,
        rankAll: r.rankAll, ofAll: group(people, s, false), pctAll: r.pctAll, result: r.resAll, hits: sum, stages,
      };
    })
    .filter((e) => e.dq || e.stages.length);
}

function saveMyResults(model, def) {
  const name = String(store.get(ACCOUNT, '') || '');
  const h = loadHistory();
  const id = resultsId(location.pathname);
  if (!h.on || !name || !id || !model.stages.length) return;
  const members = new Set(Object.values(h.matches).flatMap((m) => (m.entries || []).map((e) => String(e.mem || '').toLowerCase())).filter((x) => /\d{3}/.test(x)));
  const entries = myEntries(model, [name, ...h.also.split(/[,，]/)], members);
  if (!entries.length) return;
  const match = { name: String(def.match_name || ''), date: String(def.match_date || '').slice(0, 10), type: model.type, entries };
  if (JSON.stringify(h.matches[id]) === JSON.stringify(match)) return;
  h.matches[id] = match;
  saveHistory(h);
}

function historyCsv(h) {
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`; // a match name must not become a formula
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['Date', 'Match', 'Type', 'Division', 'Class', 'Division rank', 'Division shooters', 'Division %', 'Overall rank', 'Overall shooters', 'Overall %', 'Result', 'A', 'C', 'D', 'M', 'NS', 'Proc', 'DQ'];
  const rows = historyList(h).flatMap(([, m]) => m.entries.map((e) => [m.date, m.name, m.type, e.div, e.cls, e.rank, e.of, e.pct, e.rankAll, e.ofAll, e.pctAll, e.result,
    ...['A', 'C', 'D', 'M', 'NS', 'Proc'].map((k) => (e.hits || {})[k]), e.dq ? 'yes' : '']));
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
const historyList = (h) => Object.entries(h.matches).filter(([, m]) => m && Array.isArray(m.entries)).sort((a, b) => String(b[1].date).localeCompare(String(a[1].date)));

const downloadText = (name, type, text) => downloadBlob(name, new Blob([text], { type }));
function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- Calendar: your squad times as events ----------
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// "Match starts: Saturday, January 02, 2027 @ 8:30 AM" -> Date (local time)
function matchTime(text, label) {
  const m = String(text).match(new RegExp(`${label}:\\s*\\w+,\\s*(\\w+)\\s+(\\d{1,2}),\\s*(\\d{4})(?:\\s*@\\s*(\\d{1,2}):(\\d{2})\\s*([AP])M)?`, 'i'));
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (month === -1) return null;
  const hour = m[4] ? (Number(m[4]) % 12) + (m[6].toUpperCase() === 'P' ? 12 : 0) : 0;
  return new Date(Number(m[3]), month, Number(m[2]), hour, m[4] ? Number(m[5]) : 0);
}

// When does this entry shoot? The squad name may hold a weekday and a time ("Sunday 1:00").
// Without AM / PM the match hours decide, else 7:00-11:59 is morning.
// Returns { start: Date, end: Date, allDay }
function entryTime({ squad = '', starts, ends, day }) {
  const first = starts || (/^\d{4}-\d{2}-\d{2}$/.test(day || '') ? new Date(...day.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) : null);
  if (!first) return null;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const date = addDays(first, 0);
  const last = ends ? addDays(ends, 0) : addDays(first, 6);
  let on = date;
  const named = squad.toLowerCase().match(/\b(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|nes|ur)?(?:day)?\b/);
  if (named) {
    const want = DAYS.findIndex((d) => d.startsWith(named[1]));
    for (let d = date; d <= last; d = addDays(d, 1)) if (d.getDay() === want) { on = d; break; }
  }
  const t = squad.match(/\b(\d{1,2}):(\d{2})\s*(?:([ap])\.?m\b)?/i) || squad.match(/\b(\d{1,2})()\s*([ap])\.?m\b/i);
  if (t && Number(t[1]) <= 23 && Number(t[2] || 0) < 60) {
    let hour = Number(t[1]);
    if (t[3]) hour = (hour % 12) + (t[3].toLowerCase() === 'p' ? 12 : 0);
    else if (hour >= 1 && hour <= 12) {
      const [am, pm] = [hour % 12, (hour % 12) + 12];
      const open = starts && ends && ends.getHours() > starts.getHours();
      const fits = (h) => h >= starts.getHours() - 1 && h <= ends.getHours() + 1;
      if (open && fits(am) !== fits(pm)) hour = fits(am) ? am : pm;
      else hour = am >= 7 ? am : pm;
    }
    const start = new Date(on.getFullYear(), on.getMonth(), on.getDate(), hour, Number(t[2] || 0));
    return { start, end: new Date(start.getTime() + 2 * 3600e3), allDay: false }; // length unknown: two hours
  }
  const oneDay = starts && ends && ends > starts && ends.toDateString() === starts.toDateString();
  if (oneDay && !named) return { start: starts, end: ends, allDay: false };
  return { start: on, end: addDays(on, 1), allDay: true };
}

const pad2 = (n) => String(n).padStart(2, '0');
const calDay = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
const calStamp = (d, allDay) => calDay(d) + (allDay ? '' : `T${pad2(d.getHours())}${pad2(d.getMinutes())}00`); // local wall time, no zone

function icsFile(events) {
  const text = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const fold = (line) => { // at most 75 bytes per line, never inside a character
    const out = [];
    let part = '';
    let size = 0;
    for (const ch of line) {
      const n = new TextEncoder().encode(ch).length;
      if (size + n > 74) { out.push(part); part = ' '; size = 1; }
      part += ch;
      size += n;
    }
    return out.concat(part).join('\r\n');
  };
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PractiScore Plus//EN', 'CALSCALE:GREGORIAN'];
  events.forEach((e) => {
    const kind = e.allDay ? ';VALUE=DATE' : '';
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@practiscore-plus`, `DTSTAMP:${now}`, `LAST-MODIFIED:${now}`, `SEQUENCE:${e.seq || 0}`, `DTSTART${kind}:${calStamp(e.start, e.allDay)}`, `DTEND${kind}:${calStamp(e.end, e.allDay)}`,
      `SUMMARY:${text(e.title)}`, `DESCRIPTION:${text(e.details)}`);
    if (e.place) lines.push(`LOCATION:${text(e.place)}`);
    lines.push('END:VEVENT');
  });
  return lines.concat('END:VCALENDAR', '').map(fold).join('\r\n');
}

// Same entry, same id, so a second import updates the event. The registration address is private, so only a hash of it is used.
function shortHash(s) {
  let h = 5381;
  let k = 52711;
  for (const ch of s) { const c = ch.codePointAt(0); h = Math.imul(h, 33) ^ c; k = Math.imul(k, 31) ^ c; }
  return (h >>> 0).toString(36) + (k >>> 0).toString(36);
}

// ---------- Which entries are in the calendar already ----------
// A calendar cannot be asked, so remember what went into the last file, per account, in this browser:
// { entry id: { print, seq, title, start } }. "print" changes when the time, squad or Division changes.
const calendarKey = () => 'calendar:' + personKey(store.get(ACCOUNT, ''));
function loadCalendar() {
  const c = store.get(calendarKey(), null);
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
}
const eventPrint = (e) => shortHash([calStamp(e.start, e.allDay), calStamp(e.end, e.allDay), e.title, e.details].join('|'));

// -> { fresh, changed, known: events; gone: remembered future entries that are no longer listed }
function compareCalendar(events, saved, listed, now = Date.now()) {
  const out = { fresh: [], changed: [], known: [], gone: [] };
  events.forEach((e) => {
    const old = saved[e.uid];
    (!old ? out.fresh : old.print === eventPrint(e) ? out.known : out.changed).push(e);
  });
  out.gone = Object.entries(saved).filter(([uid, x]) => !listed.has(uid) && x && Date.parse(x.start) > now).map(([uid, x]) => ({ uid, ...x }));
  return out;
}

// ---------- Result card: one match of one shooter as a picture ----------
// Everything on it is from the page. The picture is drawn here and goes only where the user puts it.
function cardData(model, def, id) {
  const s = model.shooters.get(id);
  const m = model.rows[0] && model.rows[0].get(id);
  if (!s || s.dq || !m || !model.stages.length || !rankOf(m, s.div) || !(pctOf(m, s.div) > 0)) return null;
  const field = [...model.rows[0].values()].filter((r) => !model.shooters.get(r.id).dq);
  const own = field.filter((r) => inScope(model.shooters.get(r.id), { div: s.div }));
  const peers = own.filter((r) => model.shooters.get(r.id).cls === s.cls);
  const rank = rankOf(m, s.div);
  const places = [{ rank, of: own.length, label: s.div || 'overall' }];
  if (s.cls && peers.length < own.length) places.push({ rank: 1 + peers.filter((r) => rankOf(r, s.div) && rankOf(r, s.div) < rank).length, of: peers.length, label: `Class ${s.cls}` });
  if (own.length < field.length && m.rankAll) places.push({ rank: m.rankAll, of: field.length, label: 'overall' });
  const hits = { A: 0, B: 0, C: 0, D: 0, M: 0, NS: 0, NPM: 0, Proc: 0 };
  const stages = model.stages.filter((st) => !st.chrono && [...model.rows[st.level].values()].some((r) => r.shot)).map((st) => {
    const r = model.rows[st.level].get(id);
    if (r) Object.keys(hits).forEach((k) => { hits[k] += r.hits[k]; });
    return { label: `S${st.n}`, pct: stagePct(model, id, st.level, s.div) };
  });
  const facts = Object.keys(hits).filter((k) => hits[k] > 0).map((k) => `${k} ${hits[k]}`);
  if (model.lower) facts.push(`${resOf(m, s.div).toFixed(2)} s`, ...(m.extra ? [m.extra] : []));
  else if (m.time > 0) facts.push(`${m.time.toFixed(2)} s`);
  return {
    match: String((def && def.match_name) || '').replace(/\s+/g, ' ').trim(), date: String((def && def.match_date) || '').slice(0, 10),
    name: s.name, group: [s.div, s.cls && `Class ${s.cls}`].filter(Boolean).join(' · '), pct: pctOf(m, s.div), places, stages, facts: facts.join('  ·  '),
  };
}

const cardText = (c) => `${c.name}, ${c.match}: ${c.pct.toFixed(2)}%, ${c.places.map((p) => `${ordinal(p.rank)} of ${p.of} ${p.label}`).join(', ')}`;
const cardFile = (c) => `${[c.date, c.match, c.name].filter(Boolean).join(' ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)}.png`;

function drawCard(canvas, c) {
  const W = 640;
  const PAD = 28;
  const IN = W - 2 * PAD;
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 400) => { ctx.font = `${weight} ${size}px -apple-system,"Segoe UI",Roboto,sans-serif`; };
  const cut = (text, width) => { // too long: end with …
    if (ctx.measureText(text).width <= width) return text;
    let t = [...text];
    while (t.length && ctx.measureText(`${t.join('')}…`).width > width) t = t.slice(0, -1);
    return `${t.join('').trimEnd()}…`;
  };
  font(18, 600);
  const lines = []; // match name on at most two lines
  c.match.split(' ').forEach((w) => {
    const last = lines[lines.length - 1];
    if (last !== undefined && (lines.length === 2 || ctx.measureText(`${last} ${w}`).width <= IN)) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  });

  const top = 40 + lines.length * 24;
  const H = top + 390;
  canvas.width = W * 2; // sharp on every screen
  canvas.height = H * 2;
  ctx.scale(2, 2);
  const put = (text, x, y, color, align = 'left') => { ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(text, x, y); };
  const [INK, MUTED, BRAND] = ['#1f2937', '#4b5563', '#1d4ed8'];
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = BRAND;
  ctx.fillRect(0, 0, W, 6);

  font(18, 600);
  lines.forEach((t, i) => put(cut(t, IN), PAD, 44 + i * 24, INK));
  font(13);
  put(c.date, PAD, top + 6, MUTED);
  font(26, 700);
  put(cut(c.name, IN), PAD, top + 50, INK);
  font(14);
  put(cut(c.group, IN), PAD, top + 72, MUTED);

  const stats = [[`${c.pct.toFixed(2)}%`, `of ${c.places[0].label} winner`]].concat(c.places.map((p) => [ordinal(p.rank), `of ${p.of} ${p.label}`]));
  const col = IN / stats.length;
  stats.forEach(([big, small], i) => {
    font(30, 700);
    put(big, PAD + i * col, top + 124, i ? INK : BRAND);
    font(12);
    put(cut(small, col - 10), PAD + i * col, top + 143, MUTED);
  });

  // Stage %: one bar per Stage. Tight: whole numbers, then no numbers and fewer labels
  const base = top + 300;
  const tall = 110;
  const step = Math.min(100, IN / c.stages.length);
  const bar = Math.max(3, step - Math.min(10, step * 0.25));
  const every = Math.ceil(26 / step);
  c.stages.forEach((st, i) => {
    const x = PAD + i * step;
    const mid = x + bar / 2;
    ctx.fillStyle = '#eef2f7';
    ctx.fillRect(x, base - tall, bar, tall);
    const h = (tall * Math.min(100, st.pct || 0)) / 100;
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(x, base - h, bar, h);
    ctx.fillStyle = BRAND;
    if (h > 2) ctx.fillRect(x, base - h, bar, 2);
    font(step >= 36 ? 12 : 11, 600);
    if (step >= 22) put(st.pct === null ? '—' : st.pct.toFixed(step >= 36 ? 1 : 0), mid, base - tall - 6, INK, 'center');
    font(11);
    if (i % every === 0) put(st.label, mid, base + 16, MUTED, 'center');
  });

  font(13, 600);
  put(cut(c.facts, IN), PAD, base + 48, INK);
  font(11);
  put('Stage bars: % of the Stage winner', PAD, H - 18, MUTED);
  put('PractiScore Plus', W - PAD, H - 18, MUTED, 'right');
}

// ---------- Results panel CSS ----------
const RESULTS_CSS = `
/* % range: margin keeps the handles off "%" and the value */
.range{display:flex;align-items:center;gap:4px}
.range .trk{position:relative;width:180px;height:26px;margin:0 10px;touch-action:pan-y;cursor:pointer}
.range .trk::before,.range .fill{content:"";position:absolute;top:11px;height:4px;border-radius:2px}
.range .trk::before{left:0;right:0;background:var(--ctl)}
.range .fill{background:var(--brand)}
.range .th{position:absolute;top:4px;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:#fff;border:2px solid var(--brand);cursor:grab}
.range .th::after{content:"";position:absolute;inset:-6px}
.range .th:focus-visible{outline-offset:1px;z-index:3}
.range.top .lo{z-index:2}
.range .val{min-width:78px;color:var(--muted);font-variant-numeric:tabular-nums}
.range.on .val{color:var(--brand);font-weight:600}

/* tabs + scope */
.tabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0 8px;border-top:1px solid var(--line);padding-top:8px}
.tabs [role=tablist]{display:flex;gap:6px}
.tabs .btn{border-radius:4px}
.scope{margin-left:auto;color:var(--ink);font-size:12px;font-weight:600}
.scope small{font-size:12px;font-weight:400;color:var(--muted)}
.ctl{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:4px 0;color:var(--muted)}
.ctl select{max-width:240px}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin:2px 0 6px;color:var(--muted);font-size:12px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.legend svg{width:24px;height:8px;margin-right:5px;vertical-align:1px}

/* Rank + hits */
.row{display:grid;grid-template-columns:28px 210px minmax(140px,1fr) minmax(180px,1fr);gap:2px 8px;align-items:center;padding:2px 4px;border-radius:4px}
.row.nohits{grid-template-columns:28px 210px minmax(140px,1fr) 150px}
.row.me{background:var(--hit);box-shadow:inset 3px 0 var(--brand)}
.row .r{color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}
.row .n{display:flex;align-items:baseline;gap:6px;min-width:0}
.row .nn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .n small{flex:none;font-size:11px;color:var(--muted)}
.pb{position:relative;display:block;height:18px;background:var(--track);border-radius:3px;overflow:hidden}
.pb u{position:absolute;inset:0 auto 0 0;background:var(--bar);box-shadow:inset 0 -2px var(--brand)}
.pb b{position:relative;display:block;line-height:16px;white-space:nowrap;padding-left:6px;font-weight:600;color:var(--ink);font-variant-numeric:tabular-nums}
.hb{display:flex;gap:1px;height:10px;border-radius:3px;overflow:hidden}
.hb i{display:block;height:100%;min-width:2px}
.hs{color:var(--muted);font-size:11px}
#more{margin-top:6px}
.slim{display:none}

/* Stage heat map: the box scrolls both ways, header / names / average stay put */
.scroll{overflow-x:auto}
.hscroll{overflow:auto;max-height:min(70vh,620px);width:fit-content;max-width:100%;border:1px solid var(--line);border-radius:4px}
table.heat{border-collapse:separate;border-spacing:0;font-size:12px;font-variant-numeric:tabular-nums}
.heat th,.heat td{padding:3px 6px;border:0 solid #e5e7eb;border-width:0 1px 1px 0;text-align:right;white-space:nowrap}
.heat thead th{position:sticky;top:0;z-index:2;background:#f3f4f6;font-weight:600;text-align:center}
.heat .nm{position:sticky;left:0;z-index:1;padding-block:0;background:#fff;text-align:left;font-weight:400;border-right-color:var(--ctl)}
.heat thead .nm,.heat tfoot .nm{z-index:3;background:#f3f4f6;font-weight:600}
.heat tfoot th,.heat tfoot td{position:sticky;bottom:0;z-index:2;background:#f3f4f6;font-weight:600;border-top-width:1px}
.heat tr.me .nm{background:var(--hit);font-weight:600;box-shadow:inset 3px 0 var(--brand)}
.heat .mk{display:inline-block;width:11px;font-style:normal;font-size:9px;text-align:right}
.nmb{display:block;width:100%;min-height:24px;padding:0;border:0;border-radius:2px;font:inherit;color:inherit;cursor:pointer;background:none;text-align:left;overflow:hidden;text-overflow:ellipsis}
@media (hover:hover){.nmb:hover{text-decoration:underline}}
.nmb:focus-visible{outline-offset:-2px}

/* Personal trend: the svg is drawn at its real width, never scaled */
.chart svg{display:block;max-width:100%}
.chart text{font-size:11px;fill:var(--muted)}
.chart text.v{font-weight:600;fill:var(--ink);paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}

.chart text.p{font-weight:600;fill:var(--ink)}
.say{margin:3px 0;color:var(--ink)}

/* Result card: shown at half its real size */
.card{margin:8px 0}
.card canvas{display:block;width:100%;max-width:480px;border:1px solid var(--line);border-radius:4px}

/* What if */
.wi-grid{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;align-items:center;margin:6px 0}
.wi-grid input{width:84px}
.wi-grid .lab{color:var(--muted)}
.wi-big{font-size:15px;margin:8px 0 4px}
.wi-big b{font-size:17px}
.wi-up{color:var(--up);font-weight:700}
.wi-down{color:var(--down);font-weight:700}
table.wi-t{border-collapse:collapse;font-size:12px;margin-top:6px;font-variant-numeric:tabular-nums}
.wi-t th,.wi-t td{padding:3px 10px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap}
.wi-t .l{text-align:left}
.wi-t td.l{max-width:220px;overflow:hidden;text-overflow:ellipsis}
.wi-t tr.me td{background:var(--hit);font-weight:600}
.wi-t tr.passed td{color:var(--muted)}

#out .chip:disabled{opacity:.5;cursor:not-allowed}
/* the filters start a row of their own, also on very wide screens */
.br{flex:0 0 100%;height:0;margin-top:-8px}
#gone{flex:0 0 auto;max-width:100%}
.dd::after{content:"\\25BE";margin-left:5px}
.dd[aria-expanded=true]::after{content:"\\25B4"}
.dd[aria-expanded=true]:not(.on){border-color:var(--brand);color:var(--brand)}
#gone .chip,.drawer .chip{white-space:normal;max-width:100%;overflow-wrap:anywhere;text-align:left}
.drawer{min-width:0;flex:1 1 100%;background:var(--tint);border-radius:6px;padding:6px 8px}

/* touch: bigger targets; 16px in fields stops iOS zooming in on focus */
@media (pointer:coarse){
  .chips{gap:6px}
  .range .trk{height:36px}
  .range .trk::before,.range .fill{top:16px}
  .range .th{top:7px;width:22px;height:22px;margin-left:-11px}
  .range .th::after{inset:-11px}
  .nmb{min-height:32px}
}

/* narrow panel (phones, small windows) */
@container (max-width:640px){
  .bar{gap:6px 14px}
  .bar>.iam{flex:1 1 150px;min-width:0}
  .bar>.iam input{flex:1;width:auto;min-width:0}
  .range,#picks{flex:1 1 100%;min-width:0}
  .range .trk{flex:1;width:auto}
  .range .val{min-width:74px}
  #picks{order:1;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:6px}
  .end{order:2}
  .br{display:none}
  #gone,.drawer{order:1}
  .row .n small{display:none}
  .wi-grid input{width:76px}
  .row .slim{display:inline}
  #picks .chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;min-width:0;margin:0 -12px 0 -3px;padding:3px 12px 3px 3px}
  #picks .chips>*{flex:none}
  .tabs [role=tablist]{width:100%;gap:4px}
  .tabs [role=tab]{flex:1 1 auto;padding:2px 6px;white-space:normal;line-height:1.2}
  .scope{margin-left:0}
  .row,.row.nohits{grid-template-columns:22px minmax(0,1fr) minmax(0,1fr);gap:3px 8px;padding:4px 4px 5px}
  .row>:nth-child(4){grid-column:2/-1}
  .heat .nm{max-width:128px}
  .ctl select{max-width:200px}
  .wi-t{width:100%}
  .wi-t th,.wi-t td{padding:3px 5px}
  .wi-t td.l{max-width:108px}
}
@media (forced-colors:active){.pb u,.hb i,.legend i,.heat td,.chip.on,.btn.on{forced-color-adjust:none}}
`;

// ---------- Results pages ----------
function resultsModule() {
  const HIT_COLS = [ // tell apart with red-green color blindness too
    ['A', '#16a34a'], ['C', '#6ee7b7'], ['D', '#fbbf24'], ['M', '#b91c1c'],
    ['NS', '#c084fc'], ['NPM', '#6b7280'], ['Proc', '#1d4ed8'],
  ];
  const TABS = [['rank', 'Rank + hits'], ['heat', 'Stage heat map'], ['trend', 'Personal trend'], ['whatif', 'What if']];
  const TOP = 40;
  const ME_OUT = '__me__'; // "Me" while the current filter does not include you

  const state = {
    me: String(store.get('me', '') || ''),
    bars: store.get('bars', true),
    hideEmpty: store.get('hideEmpty', true),
    tab: store.get('tab', 'rank'),
    hideCharts: store.get('hideCharts', false),
    min: 0, max: 100, // % range
    showAll: false,
    trend: null, // shooter id picked in Personal trend
    card: false, // result card open
    start: null, // Stage level picked as the start; null = automatic
    everyDiv: false, // the hidden Divisions are back for now
    wi: { who: null, level: null, edits: {} }, // edits[shooter id][Stage level]
  };
  if (!TABS.some(([k]) => k === state.tab)) state.tab = 'rank';

  const $ = (q) => document.querySelector(q);
  const jq = () => window.jQuery;

  // ---------- Page data ----------
  let model = null;
  let fromTable = null; // the table a fallback model was read from
  let source = {}; // which page data the model was built from
  /* eslint-disable no-undef */
  function readGlobals() { // the page may declare these with var or let, so use the bare names
    try {
      if (typeof matchDef === 'undefined' || typeof results === 'undefined') return null;
      const size = results ? results.length : 0;
      if (model && !fromTable && source.results === results && source.size === size) return hideDivisions() || model; // same data
      // Read again from the same list: what was read before is the official data, the list itself may be without some Divisions
      const old = source.results === results ? source.levels : [];
      if (source.results !== results) gone = new Set();
      source = { results, size, levels: results.map((l, i) => old[i] || (Array.isArray(l) ? l.slice() : l)) };
      official = buildModel(matchDef, typeof scores === 'undefined' ? null : scores, source.levels);
      if (official) try { saveMyResults(official, matchDef); } catch (e) { /* saving is optional */ }
      return hideDivisions(true) || official;
    } catch (e) { return null; }
  }

  // Divisions the user never wants to see (hideDivs) do not count: the site's own table and
  // everything here are then made from the same new numbers. Saved results and the result card stay official.
  // A Division stays while it is selected, and when you shot it yourself in this match.
  let official = null; // the model with the site's own numbers
  let gone = new Set(); // Divisions left out now, by the match's own names
  let stale = false; // the site's table still shows the numbers from before
  const hideDivs = () => { const names = store.get('hideDivs', []); return Array.isArray(names) ? names : []; };
  function matchDivs() { // [{ div, off: the user wants it gone, mine: you shot it }] of this match; empty = nothing can be left out
    if (!official || official.type !== 'uspsa_p') return [];
    const keys = new Set(hideDivs().map(divKey));
    const people = [...official.rows[0].keys()].map((id) => official.shooters.get(id));
    const mine = new Set(myself(people).map((s) => s.div));
    return [...new Set(people.map((s) => s.div))].filter(Boolean).map((div) => ({ div, off: keys.has(divKey(div)), mine: mine.has(div) }));
  }
  // Your own entries. "I am" may hold friends after a comma, or a first name that fits several people: then nobody
  // is surely you, unless one of them has exactly that name. Some clubs number the entries of one person ("Kim3 Vale").
  function myself(people) {
    const first = state.me.split(/[,，]/)[0];
    const plain = (n) => n.toLowerCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
    const test = meMatcher(first);
    const hits = people.filter((s) => test(s.name, s.mem));
    return new Set(hits.map((s) => plain(s.name))).size > 1 ? hits.filter((s) => plain(s.name) === plain(first)) : hits;
  }
  function unwanted() {
    const all = matchDivs();
    const list = all.filter((d) => d.off && !d.mine).map((d) => d.div);
    return list.length === all.length ? [] : list;
  }
  function pickDiv(div) { // a click in the chooser; the choice is kept for every match
    const names = hideDivs();
    const rest = names.filter((n) => divKey(n) !== divKey(div));
    const add = rest.length === names.length;
    store.set('hideDivs', add ? [...names, div] : rest);
    state.everyDiv = false;
    if (add && optionKey('#divisionLevel') === div) change('#divisionLevel', 0); // cannot be the only one shown and left out
    renderChips();
    requestSync();
  }
  function hideDivisions(again) { // the new model, or null when nothing changes
    const selected = optionKey('#divisionLevel');
    const next = new Set(state.everyDiv ? [] : unwanted().filter((d) => d !== selected));
    if ([...next].join('|') === [...gone].join('|') && !(again && next.size)) return null;
    const levels = withoutDivisions(matchDef, source.levels, next) || source.levels;
    const def = { ...matchDef, match_shooters: matchDef.match_shooters.filter((s) => s && !next.has(String(s.sh_dvp || ''))) };
    const fresh = next.size ? buildModel(def, null, levels) : official;
    if (!fresh) return null;
    if (fresh !== official) fresh.official = official;
    levels.forEach((l, i) => { if (Array.isArray(l) && Array.isArray(results[i])) results[i].splice(0, results[i].length, ...l); });
    gone = next;
    stale = true;
    return fresh;
  }
  const pageScores = () => { try { return typeof scores === 'undefined' ? null : scores; } catch (e) { return null; } };
  const pageDef = () => { try { return typeof matchDef === 'undefined' ? null : matchDef; } catch (e) { return null; } };
  /* eslint-enable no-undef */

  const optionKey = (sel) => {
    const s = $(sel);
    const o = s && s.selectedIndex > 0 ? s.options[s.selectedIndex] : null;
    return o ? o.getAttribute('key') || o.text.trim() : '';
  };
  const readScope = () => ({ div: optionKey('#divisionLevel'), cls: optionKey('#classLevel'), cat: optionKey('#categoryLevel') });
  const readLevelNo = () => { const s = $('#resultLevel'); return s ? Number(s.value) || 0 : 0; };

  const linkOf = (tr) => tr.querySelector('a.shooterLink[shooterid]');
  const idOf = (tr) => { const a = linkOf(tr); return a ? a.getAttribute('shooterid') : ''; };

  // Fallback when the page data is missing or has a new shape: use the visible table only.
  // Rank, chips, bars and the slider keep working; the Stage tabs explain why they cannot.
  function modelFromTable(t, level, scope) {
    const heads = [...t.tHead.rows[0].cells].map((c) => c.textContent.trim());
    const col = (h) => heads.indexOf(h);
    const shooters = new Map();
    const rows = new Map();
    const hasPct = col('%') !== -1;
    const lower = !hasPct;
    const resCol = hasPct ? Math.max(col('Pts'), col('Stg Pts')) : col('Final') !== -1 ? col('Final') : col('Time');
    api.rows().nodes().toArray().forEach((tr, i) => { // all rows, also those the slider hides
      if (tr.cells.length !== heads.length) return;
      const get = (h) => (col(h) === -1 ? '' : tr.cells[col(h)].textContent.trim());
      const m = tr.cells[0].textContent.trim().match(/^(\d+|DQ)-([\s\S]*)$/);
      const id = idOf(tr) || `row${i}`;
      tr.dataset.pspId = id;
      const res = resCol === -1 ? 0 : toNum(tr.cells[resCol].textContent);
      const pct = hasPct ? toNum(get('%')) : NaN;
      const rank = m && m[1] !== 'DQ' ? Number(m[1]) : null;
      shooters.set(id, {
        id, name: (m ? m[2] : tr.cells[0].textContent).trim(), mem: get('Mem #') || get('USPSA#'), div: get('Div') || scope.div, cls: get('Class'),
        cats: get('Cats').split(',').map((x) => x.trim()), pf: get('PF').toUpperCase(), squad: '', dq: !!m && m[1] === 'DQ',
      });
      rows.set(id, {
        id, pctDiv: pct, pctAll: pct, resDiv: res, resAll: res, rankDiv: rank, rankAll: rank, hf: toNum(get('HF')), time: toNum(get('Time')), pts: 0,
        hits: Object.fromEntries(HIT_COLS.map(([k]) => [k, toNum(get(k) || (k === 'Proc' ? get('P') : ''))])), extra: '', shot: true,
      });
    });
    fillPercents(rows, new Map([...shooters].map(([k, s]) => [k, { ...s, div: '' }])), lower);
    const all = [];
    all[level] = rows;
    return { type: '', sub: '', lower, stages: [], shooters, rows: all, additive: false, cache: new Map() };
  }

  // ---------- "I am" ----------
  let isMe = meMatcher(state.me);
  const meTest = (s) => isMe(s.name, s.mem);

  // ---------- Current view ----------
  let view = null; // { table, level, scope, ids, all, rows }
  let api = null; // DataTables API of the current table

  function readView() {
    const table = $('#mainResultsTable');
    const $j = jq();
    if (!table || !table.tHead || !table.tBodies[0] || !$j || !$j.fn.dataTable || !$j.fn.dataTable.isDataTable(table)) return null;
    api = $j(table).DataTable();
    const level = readLevelNo();
    const scope = readScope();
    const real = readGlobals();
    if (real) { model = real; fromTable = null; } else if (fromTable !== table) { model = modelFromTable(table, level, scope); fromTable = table; }
    if (!model.rows[level]) return null;
    const nodes = api.rows({ search: 'applied' }).nodes().toArray();
    const shown = nodes.map((tr) => ({ tr, id: tr.dataset.pspId || idOf(tr) })).filter((x) => model.rows[level].has(x.id));
    return { table, level, scope, shown, ids: shown.map((x) => x.id) };
  }

  const rowAt = (id) => model.rows[view.level].get(id);
  const nameOf = (id) => model.shooters.get(id).name;
  const pctNow = (id) => pctOf(rowAt(id), view.scope.div);
  const narrowed = () => state.min > 0 || state.max < 100 || !!(api && api.search());
  const classLabel = (c) => `Class ${c}`;
  const groupName = () => (narrowed() ? 'shooters shown'
    : [view.scope.div, view.scope.cls && classLabel(view.scope.cls), view.scope.cat].filter(Boolean).join(' · ') || 'all shooters');
  function scopeHtml() { // what 100% means, and who is listed
    const { div, cls, cat } = view.scope;
    const only = [cls && classLabel(cls), cat].filter(Boolean).join(' · ');
    const stage = (view.level > 0 && state.tab !== 'whatif') || state.tab === 'heat' || state.tab === 'trend' ? ' Stage' : '';
    const without = !div && gone.size ? ` <small>· without ${esc([...gone].join(', '))}</small>` : '';
    return `100% = ${esc(div || 'overall')}${stage} winner${without}${only ? ` <small>· showing ${esc(only)} only</small>` : ''}`;
  }

  // ---------- % range + exact filters, through the table's own search ----------
  // The site filters Class by substring ("M" also shows "GM"); this keeps exact matches only.
  const rowIds = new WeakMap(); // table -> [shooter id by row index]
  let hooked = false;
  function hookSearch() {
    const $j = jq();
    if (hooked || !$j || !$j.fn.dataTable) return;
    hooked = true;
    $j.fn.dataTable.ext.search.push((settings, data, index) => {
      if (!model || !settings.nTable || settings.nTable.id !== 'mainResultsTable') return true;
      let ids = rowIds.get(settings.nTable);
      if (!ids) rowIds.set(settings.nTable, ids = []);
      if (ids[index] === undefined) { const tr = settings.aoData[index].nTr; ids[index] = tr ? tr.dataset.pspId || idOf(tr) : ''; }
      const s = model.shooters.get(ids[index]);
      if (!s) return !(official && official.shooters.has(ids[index])); // left out with its Division; unknown rows are never hidden
      const cls = optionKey('#classLevel');
      const cat = optionKey('#categoryLevel');
      if ((cls && s.cls !== cls) || (cat && !s.cats.includes(cat))) return false;
      if (state.min <= 0 && state.max >= 100) return true;
      const row = model.rows[readLevelNo()] && model.rows[readLevelNo()].get(s.id);
      if (!row) return true;
      const p = pctOf(row, optionKey('#divisionLevel'));
      return p >= state.min - 0.005 && p <= state.max + 0.005;
    });
  }
  const redraw = () => { if (api) try { api.draw(); } catch (e) { /* table was replaced */ } };

  // Site bug: after switching Division with a Class picked, its table holds that Class only,
  // so another Class (or none) shows nobody else. Ask the site to build the table again.
  const absent = new Set(); // shooters the site leaves out for good
  let repairing = false;
  function repairTable() {
    if (fromTable) return false;
    const have = new Set(api.rows().nodes().toArray().map(idOf));
    const missing = [...model.rows[view.level].keys()].filter((id) => !have.has(id) && !absent.has(id) && inScope(model.shooters.get(id), view.scope));
    if (!missing.length || repairing) {
      missing.forEach((id) => absent.add(id)); // a new table did not help
      repairing = false;
      return false;
    }
    repairing = true;
    newTable();
    return true;
  }
  function newTable() {
    const typed = api ? api.search() : '';
    if (typeof window.updateTable === 'function') window.updateTable(); else change('#divisionLevel');
    const $j = jq();
    if (!typed || !$j.fn.dataTable.isDataTable('#mainResultsTable')) return;
    const now = $j('#mainResultsTable').DataTable();
    if (!now.search()) now.search(typed).draw(); // the new table starts with an empty search box
  }
  const change = (sel, index) => {
    const s = $(sel);
    if (!s) return;
    if (index !== undefined) s.selectedIndex = index;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // ---------- Table decoration ----------
  const PAGE_CSS = `
tr.psp-me>td{background-color:#fef9c3!important}
`;
  function pageStyle(id, css) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    if (el.textContent === css) return false;
    el.textContent = css;
    return true;
  }

  function decorate() {
    const heads = [...view.table.tHead.rows[0].cells].map((c) => c.textContent.trim());
    const metric = ['%', 'Final', 'Time'].map((h) => heads.indexOf(h)).find((i) => i !== -1);
    const psbl = heads.indexOf('% psbl');
    // One custom property per row plus one rule per column: showing or hiding the bars touches no cell
    const bar = (i, prop, alpha) => (i === undefined || i < 0 ? '' :
      `.psp-bars #mainResultsTable>tbody>tr>td:nth-child(${i + 1}){background-image:linear-gradient(90deg,rgba(37,99,235,${alpha}) var(${prop},0%),transparent var(${prop},0%))}\n`);
    pageStyle('psplus-css', PAGE_CSS + bar(metric, '--psp', '.30') + bar(psbl, '--psq', '.14'));
    ($('#mainResultsDiv') || view.table.parentNode).classList.toggle('psp-bars', !!state.bars);

    view.shown.forEach(({ tr, id }) => {
      const mark = view.scope.div + '|' + view.level;
      if (tr.pspMark !== mark) { // the site reuses no rows between tables, so this runs once per row
        tr.pspMark = mark;
        tr.style.setProperty('--psp', `${Math.min(100, pctNow(id)).toFixed(2)}%`);
        if (psbl !== -1) tr.style.setProperty('--psq', `${Math.min(100, toNum(tr.cells[psbl].textContent)).toFixed(2)}%`);
      }
      const me = meTest(model.shooters.get(id));
      if (tr.classList.contains('psp-me') !== me) tr.classList.toggle('psp-me', me);
    });
    const wrap = view.table.closest('.dataTables_wrapper'); // the fixed first column is a copy of the rows
    if (wrap) {
      wrap.querySelectorAll('.DTFC_Cloned tbody tr').forEach((tr) => {
        const s = model.shooters.get(tr.dataset.pspId || idOf(tr));
        tr.classList.toggle('psp-me', !!s && meTest(s));
      });
    }

    let css = '';
    if (state.hideEmpty && view.shown.length) {
      const data = api.rows({ search: 'applied' }).data().toArray();
      heads.forEach((h, i) => {
        if (i === 0 || data.some((r) => String(r[i] == null ? '' : r[i]).trim() !== '')) return;
        css += ['#mainResultsTable', '#mainResultsDiv .dataTables_scrollHead table:not(.DTFC_Cloned)']
          .map((t) => `${t} tr>:nth-child(${i + 1})`).join(',') + '{display:none!important}\n';
      });
    }
    if (pageStyle('psplus-hide', css)) setTimeout(() => window.dispatchEvent(new Event('resize')), 60); // let DataTables re-measure
  }

  // ---------- Panel ----------
  let host = null;
  let ui = null;
  const el = (id) => ui.getElementById(id);

  function buildPanel() {
    if (!host) {
      host = document.createElement('div');
      host.id = 'psplus';
      host.className = 'notranslate';
      ui = host.attachShadow({ mode: 'open' });
      ui.innerHTML = `<style>${UI_BASE_CSS}${RESULTS_CSS}</style><section class="panel" aria-label="PractiScore Plus">
        <div class="bar">
          <span class="brand">PS+</span><span class="type" id="type"></span>
          <label class="iam">I am <input type="text" id="me" placeholder="Name or Mem #" autocomplete="off" spellcheck="false"></label>
          <label><input type="checkbox" id="bars"> Data bars</label>
          <label><input type="checkbox" id="hide"> Hide empty cols</label>
          <span class="range" id="range" role="group" aria-label="Show only this % range" title="Drag the handles to filter by %. Example: drag the right end to 85 to hide anyone above 85%.">% <span class="trk"><i class="fill"></i><b class="th lo" data-h="min" tabindex="0" role="slider" aria-label="Lowest % shown" aria-valuemin="0"></b><b class="th hi" data-h="max" tabindex="0" role="slider" aria-label="Highest % shown" aria-valuemax="100"></b></span><span class="val"></span></span>
          <span class="end"><button type="button" class="btn" id="reset" title="Reset the % range, Division, Class, Start Stage, trend pick and What if edits">Reset</button>
          <button type="button" class="btn" id="toggle" aria-controls="charts"></button></span>
          <i class="br"></i>
          <span class="chips" id="picks"><span class="chips" id="divs"><button type="button" class="chip dd" id="only" data-drawer="div" aria-controls="div" aria-expanded="false" title="Show only one Division"></button><button type="button" class="chip dd" id="leave" data-drawer="out" aria-controls="out" aria-expanded="false" title="Choose Divisions you do not want to see" hidden>Leave out</button></span><span class="chips" id="cls" role="group" aria-label="Class"></span></span>
          <span class="chips" id="gone" hidden><button type="button" class="chip" data-act="gone" title="These Divisions are hidden and do not count, so places and % of the whole field are not the official ones. Click to switch."></button></span>
          <span class="chips drawer" id="div" role="group" aria-label="Show only one Division" hidden></span>
          <span class="chips drawer" id="out" role="group" aria-label="Leave out Divisions" hidden></span>
        </div>
        <div id="charts">
          <div class="tabs"><div role="tablist" aria-label="Charts">${TABS.map(([k, t]) => `<button type="button" class="btn" role="tab" id="tab-${k}" data-tab="${k}" aria-controls="body">${t}</button>`).join('')}</div><span class="scope" id="scope"></span></div>
          <div id="body" role="tabpanel"></div>
        </div></section>`;
      el('me').value = state.me;
      el('bars').checked = !!state.bars;
      el('hide').checked = !!state.hideEmpty;
      wirePanel();
      wireSlider();
    }
    const div = $('#mainResultsDiv');
    const anchor = div || view.table.closest('.dataTables_wrapper') || view.table;
    if (host.nextSibling !== anchor) anchor.parentNode.insertBefore(host, anchor);
    // The site hides this block while it shows a single shooter
    host.style.display = div && div.style.display === 'none' ? 'none' : '';
  }

  function wirePanel() {
    el('me').addEventListener('input', debounce(() => {
      state.me = el('me').value;
      store.set('me', state.me);
      isMe = meMatcher(state.me);
      decorate();
      renderChips();
      renderTab();
      requestSync(); // your own Division is never left out
    }, 120));
    el('bars').addEventListener('change', (e) => { state.bars = e.target.checked; store.set('bars', state.bars); decorate(); });
    el('hide').addEventListener('change', (e) => { state.hideEmpty = e.target.checked; store.set('hideEmpty', state.hideEmpty); decorate(); });
    el('reset').addEventListener('click', resetAll);
    el('toggle').addEventListener('click', () => { state.hideCharts = !state.hideCharts; store.set('hideCharts', state.hideCharts); renderTab(); });
    ui.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab],[data-opt],[data-act],[data-id],[data-out],[data-drawer]');
      if (!b) return;
      if (b.dataset.tab) openTab(b.dataset.tab);
      else if (b.dataset.opt) {
        const s = $(b.dataset.sel);
        const i = Number(b.dataset.opt);
        change(b.dataset.sel, i !== 0 && s.selectedIndex === i ? 0 : i); // the active chip clears itself
        if (b.dataset.sel === '#divisionLevel') closeDrawer();
      } else if (b.dataset.act === 'more') { state.showAll = !state.showAll; renderTab(); }
      else if (b.dataset.out) pickDiv(b.dataset.out);
      else if (b.dataset.drawer) { drawer = drawer === b.dataset.drawer ? '' : b.dataset.drawer; renderChips(); requestSync(); }
      else if (b.dataset.act === 'gone') { state.everyDiv = !state.everyDiv; requestSync(); }
      else if (b.dataset.act === 'card') { state.card = !state.card; renderTab(); }
      else if (b.dataset.act === 'card-save') saveCard();
      else if (b.dataset.act === 'card-copy') copyCard();
      else if (b.dataset.act === 'clear') { delete state.wi.edits[state.wi.who]; renderTab(); }
      else if (b.dataset.id) { state.trend = b.dataset.id; openTab('trend'); if (el('who')) el('who').focus(); }
    });
    ui.querySelector('.bar').addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer) closeDrawer(); });
    ui.querySelector('.tabs').addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const i = TABS.findIndex(([k]) => k === state.tab);
      openTab(TABS[(i + step + TABS.length) % TABS.length][0]);
      el(`tab-${state.tab}`).focus();
      e.preventDefault();
    });
    el('body').addEventListener('change', (e) => {
      const { id, value } = e.target;
      if (id === 'start') state.start = Number(value);
      else if (id === 'who') state.trend = value;
      else if (id === 'wi-who') state.wi.who = value;
      else if (id === 'wi-stage') state.wi.level = Number(value);
      else return;
      renderTab();
    });
    el('body').addEventListener('input', (e) => { if (/^wi-(pts|time|final)$/.test(e.target.id)) readEdit(); });
  }
  function openTab(tab) {
    state.tab = tab;
    store.set('tab', tab);
    renderTab();
  }

  // Resets the view only: "I am", the checkboxes and Hide charts stay
  function resetAll() {
    Object.assign(state, { min: 0, max: 100, start: null, trend: null, card: false, showAll: false, everyDiv: false });
    drawer = '';
    state.wi = { who: null, level: null, edits: {} };
    showRange();
    if (api && api.search()) api.search('');
    const picked = ['#classLevel', '#categoryLevel', '#divisionLevel'].filter((q) => $(q) && $(q).selectedIndex > 0);
    if (picked.length) picked.forEach((q) => change(q, 0)); else redraw();
    lastKey = '';
    requestSync();
  }

  // ---------- % range slider ----------
  let showRange = () => {};
  function wireSlider() {
    const box = el('range');
    const trk = box.querySelector('.trk');
    const [lo, hi] = box.querySelectorAll('.th');
    showRange = () => {
      const all = state.min <= 0 && state.max >= 100;
      lo.style.left = state.min + '%';
      hi.style.left = state.max + '%';
      box.querySelector('.fill').style.cssText = `left:${state.min}%;width:${state.max - state.min}%`;
      box.querySelector('.val').textContent = all ? 'All' : `${state.min}% – ${state.max}%`;
      box.classList.toggle('on', !all);
      box.classList.toggle('top', state.min > 50); // both handles at the right end: the left one stays reachable
      [[lo, state.min, 0, state.max], [hi, state.max, state.min, 100]].forEach(([th, v, a, b]) => {
        th.setAttribute('aria-valuenow', v);
        th.setAttribute('aria-valuemin', a);
        th.setAttribute('aria-valuemax', b);
        th.setAttribute('aria-valuetext', `${v}%`);
      });
    };
    const move = (h, v) => {
      const x = Math.max(0, Math.min(100, Math.round(v)));
      state[h] = h === 'min' ? Math.min(x, state.max) : Math.max(x, state.min);
      showRange();
    };
    const at = (e) => { const r = trk.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
    let drag = null;
    trk.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      trk.setPointerCapture(e.pointerId);
      e.preventDefault();
      const v = at(e);
      if (state.min === state.max && Math.abs(v - state.min) < 8) { drag = 'either'; return; } // handles on one spot: the direction decides
      drag = Math.abs(v - state.min) < Math.abs(v - state.max) || (state.min === state.max && v < state.min) ? 'min' : 'max';
      move(drag, v);
      (drag === 'min' ? lo : hi).focus();
    });
    trk.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const v = Math.round(at(e));
      if (drag === 'either') {
        if (v === state.min || (v <= 0 && state.min === 0) || (v >= 100 && state.max === 100)) return;
        drag = v < state.min ? 'min' : 'max';
        (drag === 'min' ? lo : hi).focus();
      }
      move(drag, v);
    });
    const end = () => { if (drag) { drag = null; redraw(); } };
    trk.addEventListener('pointerup', end);
    trk.addEventListener('pointercancel', end);
    const redrawSoon = debounce(redraw, 80);
    trk.addEventListener('keydown', (e) => {
      const h = e.target.dataset.h;
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -100, End: 100 }[e.key];
      if (!h || !step) return;
      move(h, state[h] + step * (e.shiftKey ? 10 : 1));
      e.preventDefault();
      redrawSoon();
    });
    showRange();
  }

  // ---------- Match type + chips ----------
  let typeLabel = null;
  function matchType() { // small label next to the title, e.g. "USPSA 2026-10-04"
    if (typeLabel) return typeLabel;
    const texts = [...document.querySelectorAll('.panel-heading small')].map((e) => e.textContent);
    const t = texts.find((x) => /\d{4}-\d{2}-\d{2}/.test(x)) || '';
    typeLabel = t.replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
    return typeLabel;
  }

  // The match's own Class order, weakest first; some clubs store it the other way round. The site sorts its copy by name, so read the page source, once.
  let matchClasses;
  function classOrder() {
    if (matchClasses !== undefined) return matchClasses;
    matchClasses = null;
    for (const sc of document.scripts) {
      const m = sc.textContent.length > 500 && sc.textContent.match(/match_cls\\?":\s*(\[[^\]]*\])/);
      if (m) {
        try {
          matchClasses = JSON.parse(m[1].replace(/\\"/g, '"')).map(normClass);
          const levels = matchClasses.map(classLevel).filter(Boolean); // U and X say nothing about the direction
          const sorted = (up) => levels.every((l, i) => !i || (up ? l >= levels[i - 1] : l <= levels[i - 1]));
          if (!sorted(true)) { if (sorted(false)) matchClasses.reverse(); else matchClasses = null; } // no order at all: use the built-in one
        } catch (e) { /* use the built-in order */ }
        break;
      }
    }
    return matchClasses;
  }
  function classSort(name) { // strongest first, then U, X last
    const k = normClass(name);
    if (k === 'X') return 3000;
    if (k === 'U' || k === 'UN') return 2000;
    const own = classOrder();
    const i = own ? own.lastIndexOf(k) : -1;
    return i !== -1 ? own.length - i : 500 + classRank(k);
  }

  // Chooser for the Divisions to leave out. The Android app has this choice on its own page and says so with psPlusDivs.
  // It shares one place with the Division filter: only one of the two drawers is open.
  let drawer = ''; // 'div', 'out' or '' = closed
  function closeDrawer() {
    const from = drawer;
    drawer = '';
    renderChips();
    const b = ui.querySelector(`[data-drawer="${from}"]`);
    if (b) b.focus();
  }
  function renderChooser() {
    const s = $('#divisionLevel');
    const site = s ? [...s.options].map((o) => o.getAttribute('key') || o.text.trim()) : [];
    const all = window.psPlusDivs ? [] : matchDivs().sort((a, b) => site.indexOf(a.div) - site.indexOf(b.div)); // site order
    el('leave').hidden = all.length < 2;
    el('leave').setAttribute('aria-expanded', drawer === 'out');
    const box = el('out');
    box.hidden = drawer !== 'out' || all.length < 2;
    if (box.hidden) { box.innerHTML = ''; return; }
    const left = all.filter((d) => !d.off || d.mine);
    const focus = ui.activeElement && ui.activeElement.dataset.out;
    const only = optionKey('#divisionLevel');
    const info = all.every((d) => d.off) && !unwanted().length ? 'All Divisions of this match are on your list, so nothing is left out here. Switch off the ones you want to see.'
      : only ? `Now only ${esc(only)} is shown, so this starts with All Div` : 'Hidden and not counted, in every match scored by hit factor';
    box.innerHTML = '<span>Leave out</span>' + all.map((d) => {
      const why = d.mine ? 'You shot this Division, so it stays' : left.length === 1 && left[0] === d ? 'One Division has to stay' : '';
      const on = d.off && !d.mine;
      return `<button type="button" class="chip${on ? ' on' : ''}" data-out="${esc(d.div)}" aria-pressed="${on}"${why ? ` disabled title="${why}"` : ''}>${esc(d.div)}</button>`;
    }).join('') + `<small class="note">${info}</small>`;
    if (focus) { const b = [...box.querySelectorAll('.chip')].find((c) => c.dataset.out === focus); if (b) b.focus(); }
  }

  function renderChips() {
    renderChooser();
    const badge = el('type');
    if (badge.textContent !== matchType()) badge.textContent = matchType();
    const off = unwanted();
    el('gone').hidden = !off.length || !!optionKey('#divisionLevel'); // nothing to switch inside one Division
    const b = el('gone').firstElementChild;
    b.textContent = `Without ${off.join(', ')}`;
    b.classList.toggle('on', !state.everyDiv);
    b.setAttribute('aria-pressed', !state.everyDiv);
    [['div', '#divisionLevel', 'Division', 'All Div'], ['cls', '#classLevel', 'Class', 'All Class']].forEach(([id, sel, label, all]) => {
      const box = el(id);
      const s = $(sel);
      const names = s ? [...s.options].map((o) => o.text.trim()) : [];
      const left = names.map((_, i) => i).filter((i) => id !== 'div' || !i || !gone.has(s.options[i].getAttribute('key') || names[i]));
      box.hidden = left.length < 2 || (id === 'div' && drawer !== 'div');
      if (id === 'div') {
        const at = s ? s.selectedIndex : 0;
        el('only').hidden = left.length < 2;
        el('only').textContent = `Division: ${at > 0 ? names[at] : 'All'}`;
        el('only').classList.toggle('on', at > 0);
        el('only').setAttribute('aria-expanded', drawer === 'div');
      }
      const sig = left.map((i) => names[i]).join('\n');
      if (box.pspSig !== sig) {
        box.pspSig = sig;
        const order = left;
        if (id === 'cls') order.sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : classSort(names[a]) - classSort(names[b])));
        box.innerHTML = `<span>${id === 'div' ? 'Show only' : label}</span>` + order.map((i) => {
          const tip = id === 'cls' && i ? CLASS_TIPS[normClass(names[i])] : '';
          return `<button type="button" class="chip" data-sel="${sel}" data-opt="${i}"${tip ? ` title="${tip}"` : ''}>${i ? esc(names[i]) : all}</button>`;
        }).join('');
      }
      box.querySelectorAll('.chip').forEach((c) => {
        const on = Number(c.dataset.opt) === s.selectedIndex;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', on);
      });
    });
  }

  // ---------- Tabs ----------
  const RENDER = { rank: renderRank, heat: renderHeat, trend: renderTrend, whatif: renderWhatIf };
  function renderTab() {
    if (!view) return;
    el('charts').hidden = !!state.hideCharts;
    el('toggle').textContent = state.hideCharts ? 'Show charts' : 'Hide charts';
    el('toggle').setAttribute('aria-expanded', !state.hideCharts);
    if (state.hideCharts) return;
    TABS.forEach(([k]) => {
      const b = el(`tab-${k}`);
      const on = k === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
    });
    const body = el('body');
    body.setAttribute('aria-labelledby', `tab-${state.tab}`);
    const focus = ui.activeElement && body.contains(ui.activeElement) ? ui.activeElement.id : '';
    el('scope').innerHTML = scopeHtml();
    const old = body.querySelector('.hscroll');
    const at = old && old.dataset.for === state.tab ? [old.scrollLeft, old.scrollTop] : null;
    if (!view.ids.length) {
      body.innerHTML = `<p class="note">${state.min > 0 || state.max < 100 ? 'Nobody in this % range. Drag the slider to widen it.' : 'Nobody matches this filter.'}</p>`;
      return;
    }
    body.innerHTML = RENDER[state.tab]();
    const now = body.querySelector('.hscroll');
    if (now) { now.dataset.for = state.tab; if (at) now.scrollTo(at[0], at[1]); }
    if (focus && el(focus)) el(focus).focus();
    if (state.tab === 'whatif') renderWhatIfOutput();
    if (el('card')) drawCard(el('card'), card);
  }
  const note = (html) => `<p class="note">${html}</p>`;
  const fix = (v, n) => (v > 0 ? v.toFixed(n) : '—');

  // ---------- Tab 1: Rank + hits ----------
  function renderRank() {
    const div = view.scope.div;
    const cols = HIT_COLS.filter(([k]) => view.ids.some((id) => rowAt(id).hits[k] > 0));
    const line = (id) => {
      const r = rowAt(id);
      const s = model.shooters.get(id);
      const total = cols.reduce((n, [k]) => n + r.hits[k], 0);
      const hits = cols.filter(([k]) => r.hits[k] > 0);
      const p = pctNow(id);
      const text = hits.map(([k]) => k + r.hits[k]).join(' ') || r.extra;
      const label = s.dq ? 'DQ' : model.lower && resOf(r, div) > 0 ? `${resOf(r, div).toFixed(2)} s · ${p.toFixed(1)}%` : `${p.toFixed(2)}%`;
      const group = [s.div, s.cls].filter(Boolean).join(' · ');
      return `<div class="row${meTest(s) ? ' me' : ''}${cols.length ? '' : ' nohits'}" role="listitem">
        <span class="r">${s.dq ? 'DQ' : rankOf(r, div) || ''}</span>
        <span class="n" title="${esc(s.name)}"><span class="nn">${esc(s.name)}</span><small>${esc(group)}</small></span>
        <span class="pb"><u style="width:${Math.min(100, p).toFixed(2)}%"></u><b>${label}</b></span>
        <span class="h">${total ? `<span class="hb">${hits.map(([k, c]) => `<i style="flex:${r.hits[k]};background:${c}"></i>`).join('')}</span>` : ''}<span class="hs"><span class="slim">${esc(group)}${group && text ? ' · ' : ''}</span>${esc(text)}</span></span>
      </div>`;
    };
    const list = state.showAll ? view.ids : view.ids.slice(0, TOP);
    const mine = view.ids.slice(list.length).filter((id) => meTest(model.shooters.get(id))).slice(0, 3); // keep "me" in sight below the cut
    const legend = cols.length ? `<div class="legend">${cols.map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join('')}</div>` : '';
    const more = view.ids.length > TOP
      ? `<button type="button" class="btn" id="more" data-act="more">${state.showAll ? `Top ${TOP} only` : `Show all ${view.ids.length}`}</button>` : '';
    return `${legend}<div role="list">${list.map(line).join('')}${mine.length ? `<div class="gap">⋯</div>${mine.map(line).join('')}` : ''}</div>${more}`;
  }

  // ---------- Stage order ----------
  const stageLabel = (st) => `S${st.n}`;
  const stageTitle = (st) => `Stage ${st.n}: ${st.name}${st.code ? ` (${st.code})` : ''}`;
  function savedStart() { // your squad's start Stage, remembered from this match's squadding page
    const n = (store.get('squadStart', {}) || {})[matchNameKey(document.title)];
    const st = n && model.stages.find((x) => Number(x.n) === Number(n));
    return st ? st.level : null;
  }
  function meId() {
    const inView = view.ids.find((id) => meTest(model.shooters.get(id)));
    if (inView) return inView;
    let best = null;
    model.shooters.forEach((s) => {
      if (!meTest(s) || !model.rows[0] || !model.rows[0].has(s.id)) return;
      if (!best || (model.rows[0].get(s.id).rankAll || Infinity) < (model.rows[0].get(best).rankAll || Infinity)) best = s.id;
    });
    return best;
  }
  // Picked by hand > the squad's real order (score time stamps) > squadding page > Stage number
  function stagesFor(id) {
    const s = id && model.shooters.get(id);
    const order = s ? squadOrder(official || model, pageScores(), s.squad) : null;
    let start = state.start;
    let from = '';
    if (start === null && order) from = s && meTest(s) ? 'your squad’s real order' : `squad ${s.squad}’s real order`;
    if (start === null && !order && s && meTest(s)) { start = savedStart(); if (start !== null) from = 'from squadding'; }
    const list = shotOrder(model, order, start).filter((st) => !st.chrono);
    const opts = model.stages.filter((st) => !st.chrono)
      .map((st) => `<option value="${st.level}"${list[0] === st ? ' selected' : ''}>${esc(stageLabel(st))}</option>`).join('');
    return {
      list,
      picker: `<label title="Columns follow the shooting order from this Stage">Start Stage <select id="start">${opts}</select></label>${from ? ` <span class="from">(${esc(from)})</span>` : ''}`,
    };
  }
  const NO_STAGES = 'Stage data is not available on this page.';

  // ---------- Tab 2: Stage heat map ----------
  function heatColor(p) { // white at 30% and below, blue at 100%: only the lightness carries the value
    const t = Math.max(0, Math.min(1, (p - 30) / 70));
    return `rgb(${[96, 165, 250].map((c) => Math.round(255 + (c - 255) * t)).join(' ')})`;
  }
  function renderHeat() {
    if (!model.stages.length) return note(NO_STAGES);
    const div = view.scope.div;
    const { list, picker } = stagesFor(meId());
    const cells = view.ids.map((id) => {
      const s = model.shooters.get(id);
      const vals = list.map((st) => stagePct(model, id, st.level, div));
      const seen = vals.filter((v) => v !== null);
      const max = seen.length >= 3 ? Math.max(...seen) : null;
      const min = seen.length >= 3 ? Math.min(...seen) : null;
      const match = model.rows[0].get(id);
      const tds = vals.map((v, i) => {
        if (v === null) return '<td class="no">—</td>';
        const r = model.rows[list[i].level].get(id);
        const mark = v === max ? '▲' : v === min ? '▼' : '';
        const tip = r.hf > 0 ? `HF ${r.hf.toFixed(4)} · ${r.time.toFixed(2)} s` : `${(model.lower ? r.resAll : r.time).toFixed(2)} s`;
        return `<td style="background:${heatColor(v)}" title="${tip}">${v.toFixed(1)}<i class="mk">${mark}</i></td>`;
      }).join('');
      return `<tr${meTest(s) ? ' class="me"' : ''}><th scope="row" class="nm"><button type="button" class="nmb" data-id="${esc(id)}">${match && rankOf(match, div) ? `${rankOf(match, div)} ` : ''}${esc(s.name)}</button></th>${tds}<td><b>${s.dq ? 'DQ' : match ? pctOf(match, div).toFixed(1) : '—'}</b></td></tr>`;
    }).join('');
    const avg = averages(model, view.ids, div);
    const at = new Map(model.stages.map((st, i) => [st, avg[i]]));
    const foot = list.map((st) => `<td>${at.get(st) === null ? '—' : at.get(st).toFixed(1)}</td>`).join('');
    return `<div class="ctl">${picker}<span>Darker = better. ▲ best, ▼ worst Stage. <span class="hint">Click a name for the trend.</span></span></div>
      <div class="hscroll" tabindex="0" role="region" aria-label="Stage heat map"><table class="heat"><thead><tr><th scope="col" class="nm">Shooter</th>${list.map((st) => `<th scope="col" title="${esc(stageTitle(st))}">${esc(stageLabel(st))}</th>`).join('')}<th scope="col">Match</th></tr></thead>
      <tbody>${cells}</tbody><tfoot><tr><th scope="row" class="nm">Average</th>${foot}<td></td></tr></tfoot></table></div>`;
  }

  // ---------- Tab 3: Personal trend ----------
  // W = real pixel width of the container (300-760). mine / avg: (number|null)[]
  function lineChart(W, stages, name, mine, avg, places) {
    const told = places.some((p) => p !== null); // second line under the axis: place after each Stage
    const B = told ? 42 : 26;
    const H = 224 + B, L = 32, R = 6, T = 24, IN = 16; // T leaves room for a label above 100, IN keeps the first label off the axis
    const labels = stages.map(stageLabel);
    const n = labels.length;
    const step = n > 1 ? (W - L - R - 2 * IN) / (n - 1) : 0;
    const x = (i) => (n > 1 ? L + IN + i * step : (L + W - R) / 2);
    const top = Math.max(0, ...mine.concat(avg).filter((v) => v !== null));
    const hi = Math.max(100, Math.ceil(top / 10) * 10);
    const y = (v) => T + (1 - v / hi) * (H - T - B);
    let g = '';
    [0, 25, 50, 75, 100].concat(hi >= 110 ? [hi] : []).forEach((v) => {
      g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    });
    const every = Math.ceil(24 / Math.max(step, 1));
    labels.forEach((lb, i) => { if (i % every === 0) g += `<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle">${esc(lb)}</text>${places[i] === null ? '' : `<text class="p" x="${x(i)}" y="${H - 8}" text-anchor="middle">${places[i]}</text>`}`; });
    if (told) g += `<text x="0" y="${H - 8}">Place</text>`;
    const path = (vals) => vals.map((v, i) => (v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join(''); // a Stage not shot = a gap
    g += `<path d="${path(avg)}" fill="none" stroke="#6b7280" stroke-width="2" stroke-dasharray="5 4"/>`;
    g += `<path d="${path(mine)}" fill="none" stroke="#1d4ed8" stroke-width="2"/>`;
    const dec = step && step < 36 ? 0 : 1;            // tight: whole numbers
    const all = !step || step >= 22;                  // very tight: only best, worst and last
    const seen = mine.filter((v) => v !== null);
    const last = mine.length - 1 - [...mine].reverse().findIndex((v) => v !== null);
    const pick = new Set([mine.indexOf(Math.max(...seen)), mine.indexOf(Math.min(...seen)), last]);
    mine.forEach((v, i) => {
      if (v === null) return;
      const px = x(i), py = y(v), a = avg[i] === null ? null : y(avg[i]);
      const near = [mine[i - 1], mine[i + 1]].filter((q) => q !== null && q !== undefined);
      let below = near.some((q) => q > v) && near.every((q) => q >= v);         // a dip: the free side is below
      if (a !== null && Math.abs(a - py) < 20) below = a < py;          // average line is close: go to the other side
      if (py + 18 > H - B) below = false;
      if (py - 18 < 4) below = true;
      g += `<circle cx="${px}" cy="${py}" r="4" fill="#1d4ed8" stroke="#fff" stroke-width="1.5"><title>${esc(stageTitle(stages[i]))}: ${v.toFixed(1)}%${avg[i] === null ? '' : `, average ${avg[i].toFixed(1)}%`}${places[i] === null ? '' : `. Place after this Stage: ${places[i]}, everybody on the same Stages`}</title></circle>`;
      if (all || pick.has(i)) g += `<text class="v" x="${px}" y="${py + (below ? 17 : -9)}" text-anchor="middle">${v.toFixed(dec)}</text>`;
    });
    const alt = `${name}, % per Stage: ` + labels.map((lb, i) => `${lb} ${mine[i] === null ? 'not shot' : mine[i].toFixed(1)}${places[i] === null ? '' : `, place ${places[i]}`}`).join(', ');
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(alt)}">${g}</svg>`;
  }

  // Two short sentences above the chart: what the mistakes cost, and where the match turned
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function tellMatch(id, list, places) {
    const out = [];
    const c = mistakeCost(model, id, view.scope);
    if (c) {
      const place = c.after.rank === c.before.rank ? `still ${ordinal(c.before.rank)} without them` : `without them <b>${ordinal(c.after.rank)}</b>, not ${ordinal(c.before.rank)}`;
      if (c.mode === 'time') {
        const what = model.type === 'idpa' ? 'Points down and penalties' : 'Penalties';
        out.push(c.seconds > 0 ? `${what} cost <b>${c.seconds.toFixed(2)} s</b>: ${place}.` : 'No penalties.');
      } else {
        const parts = [[c.count.M, 'miss', 'misses'], [c.count.NS, 'no-shoot', 'no-shoots'], [c.count.Proc, 'procedural', 'procedurals']].filter(([n]) => n > 0).map((x) => plural(...x));
        out.push((parts.length ? `${parts.join(' + ')} cost <b>${c.points.toFixed(1)} match pts</b>: ${place}.` : 'No misses or penalties.') +
          (c.hits > 0.05 ? ` C and D hits cost ${c.hits.toFixed(1)}.` : ''));
      }
    }
    let up = null;
    let down = null;
    places.forEach((p, i) => {
      if (!i || p === null || places[i - 1] === null) return;
      const step = { st: list[i], from: places[i - 1], to: p, n: p - places[i - 1] };
      if (step.n >= 2 && (!down || step.n > down.n)) down = step;
      if (step.n <= -2 && (!up || step.n < up.n)) up = step;
    });
    const say = (x, text) => `${esc(stageLabel(x.st))} ${text}: ${ordinal(x.from)} → <b>${ordinal(x.to)}</b>.`;
    const turns = [down && say(down, 'cost the most places'), up && say(up, 'won the most places')].filter(Boolean);
    if (turns.length) out.push(turns.join(' '));
    return out.map((x) => `<p class="say">${x}</p>`).join('');
  }

  // Table under the chart: is it time or points that the shooters right above are better at?
  function tellGap(id) {
    const g = timeOrPoints(model, id, view.scope);
    if (!g) return '';
    const names = (list) => list.map((st) => esc(stageLabel(st))).join(', ');
    if (g.why) {
      const why = {
        missed: `no result with a time on ${names(g.stages)}`,
        scoring: g.stages.length ? `${names(g.stages)} cannot be split into time and hits` : 'no Stage results yet',
        above: 'the Stage results of the shooters above do not add up to their match result, or they missed a Stage',
      }[g.why];
      return `<div id="gap"><p class="say">Time or points? Not shown: ${why}.</p></div>`;
    }
    const digits = g.mode === 'time' ? 2 : 1;
    const unit = g.mode === 'time' ? 's' : 'match pts';
    const what = g.mode === 'hf' ? 'hits' : model.type === 'idpa' ? 'points down and penalties' : 'penalties';
    const tip = g.mode === 'hf' ? 'Points shot, with misses and penalties' : 'Seconds added to the time';
    const num = (v) => { const t = Math.abs(v).toFixed(digits); return `${Number(t) === 0 ? '' : v > 0 ? '+' : '−'}${t}`; };
    const cell = (v) => `<td class="${Number(v.toFixed(digits)) > 0 ? 'wi-down' : Number(v.toFixed(digits)) < 0 ? 'wi-up' : ''}">${num(v)}</td>`;
    const part = (label, v, main) => (main ? `<b>${label} ${num(v)}</b>` : `${label} ${num(v)}`);
    const n = g.list.length;
    // One shooter can turn the average around, so say for how many it holds (= the red cells)
    const better = (k) => `${g.list.filter((x) => Number(x[k].toFixed(digits)) > 0).length} of ${n}`;
    const count = n === 1 ? '' : ` ${better('time')} were faster, ${better('hits')} had ${g.mode === 'hf' ? 'better hits' : `fewer ${what}`}.`;
    const lead = n === 1 ? 'The shooter above leads by' : `The ${n} above lead by`;
    const rows = g.list.map((x) => `<tr><td>${x.rank}</td><td class="l">${esc(nameOf(x.id))}</td><td>${num(x.gap)}</td>${cell(x.time)}${cell(x.hits)}</tr>`).join('');
    return `<div id="gap"><p class="say">Time or points? ${lead} ${Math.abs(g.gap).toFixed(digits)} ${unit}${n === 1 ? '' : ' on average'}: ${part('time', g.time, g.time >= g.hits)}, ${part(what, g.hits, g.hits > g.time)}.${count}</p>
      <div class="scroll"><table class="wi-t"><thead><tr><th>#</th><th class="l">Shooter</th><th>Ahead by</th><th>Time</th><th title="${tip}">${what[0].toUpperCase() + what.slice(1)}</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${note(`Red: they are better there. Green: they are worse.${g.untimed.length ? ` No times on ${names(g.untimed)}: that gap counts as hits.` : ''}`)}</div>`;
  }

  // ---------- Result card ----------
  let card = null; // what the open card shows
  function cardHtml() {
    if (!state.card || !card) return '';
    const copy = window.ClipboardItem && navigator.clipboard && navigator.clipboard.write;
    return `<div class="card"><canvas id="card" role="img" aria-label="${esc(cardText(card))}"></canvas>
      <div class="ctl"><button type="button" class="btn" id="card-save" data-act="card-save">Download picture</button>${copy ? '<button type="button" class="btn" id="card-copy" data-act="card-copy">Copy picture</button>' : ''}<span id="card-say" aria-live="polite"></span></div></div>`;
  }
  const cardBlob = () => new Promise((ok, no) => { el('card').toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'); });
  const cardSay = (text) => { if (el('card-say')) el('card-say').textContent = text; };
  function saveCard() {
    const name = cardFile(card);
    cardBlob().then((b) => downloadBlob(name, b)).catch(() => cardSay('Could not make the picture.'));
  }
  function copyCard() { // the promise goes in unresolved: Safari wants the write inside the click
    navigator.clipboard.write([new window.ClipboardItem({ 'image/png': cardBlob() })])
      .then(() => cardSay('Copied.'), () => cardSay('Copy is blocked here. Use Download picture.'));
  }

  function renderTrend() {
    if (!model.stages.length) return note(NO_STAGES);
    const mine = meId();
    const outside = mine && !view.ids.includes(mine);
    let pick = state.trend;
    if (!(pick === ME_OUT && outside) && !view.ids.includes(pick)) pick = outside ? ME_OUT : mine || view.ids[0];
    const id = pick === ME_OUT ? mine : pick;
    const s = model.shooters.get(id);
    const { div } = view.scope;
    const { list, picker } = stagesFor(id);
    const avg = averages(model, view.ids, div);
    const at = new Map(model.stages.map((st, i) => [st, avg[i]]));
    const match = model.rows[0].get(id);
    const otherDiv = div && s.div !== div;
    const opts = (outside ? `<option value="${ME_OUT}"${pick === ME_OUT ? ' selected' : ''}>★ Me (not in current filter)</option>` : '') +
      view.ids.map((x) => `<option value="${esc(x)}"${x === pick ? ' selected' : ''}>${rankOf(rowAt(x), div) || ''} ${esc(nameOf(x))}</option>`).join('');
    const info = s.dq ? 'DQ' : otherDiv
      ? `You shot ${esc(s.div)}: this puts your ${model.lower ? 'times' : 'hit factors'} next to the ${esc(div)} Stage winners`
      : match ? `Match ${pctOf(match, div).toFixed(2)}%` : '';
    const key = (color, dash, text) => `<span><svg viewBox="0 0 24 8" aria-hidden="true"><path d="M0 4H24" stroke="${color}" stroke-width="2"${dash ? ' stroke-dasharray="5 4"' : ''}/></svg>${esc(text)}</span>`;
    const places = rankStory(model, id, view.scope, list);
    const width = Math.max(300, Math.min(760, el('body').clientWidth || 760));
    card = cardData(official || model, pageDef(), id);
    const cardButton = card ? `<button type="button" class="btn${state.card ? ' on' : ''}" id="card-open" data-act="card" aria-expanded="${state.card}" title="This result as a picture">Result card</button>` : '';
    return `<div class="ctl"><label>Shooter <select id="who">${opts}</select></label>${picker}<span>${info}</span>${cardButton}</div>${cardHtml()}
      <div class="legend">${key('#1d4ed8', false, s.name)}${key('#6b7280', true, `Average of ${groupName()}`)}</div>
      ${tellMatch(id, list, places)}
      <div class="chart scroll">${lineChart(width, list, s.name, list.map((st) => stagePct(model, id, st.level, div)), list.map((st) => at.get(st)), places)}</div>
      ${tellGap(id)}`;
  }

  // ---------- Tab 4: What if ----------
  function renderWhatIf() {
    if (!model.stages.length) return note(NO_STAGES);
    const mode = whatIfMode(model);
    if (!mode) return note('What if works for Hit Factor matches (USPSA, IPSC) and timed matches (Time Plus, IDPA, Steel Challenge). This match is scored another way.');
    const wi = state.wi;
    const { div } = view.scope;
    const people = view.ids.filter((id) => !model.shooters.get(id).dq && model.rows[0].has(id))
      .sort((a, b) => (rankOf(model.rows[0].get(a), div) || Infinity) - (rankOf(model.rows[0].get(b), div) || Infinity));
    if (!people.length) return note('Nobody with a match result here.');
    if (!people.includes(wi.who)) wi.who = people.includes(meId()) ? meId() : people[0];
    const { list: order, picker } = stagesFor(wi.who);
    const list = order.filter((st) => [...model.rows[st.level].values()].some((x) => x.shot)); // not the Stages nobody has shot yet
    if (!list.some((st) => st.level === wi.level)) wi.level = list[0].level;
    const edits = wi.edits[wi.who] || {};
    const r = model.rows[wi.level].get(wi.who);
    const e = edits[wi.level];
    const who = people.map((id) => `<option value="${esc(id)}"${id === wi.who ? ' selected' : ''}>${rankOf(model.rows[0].get(id), div) || ''} ${esc(nameOf(id))}</option>`).join('');
    const stage = list.map((st) => `<option value="${st.level}"${st.level === wi.level ? ' selected' : ''}>${esc(stageLabel(st))}${edits[st.level] ? ' *' : ''}</option>`).join('');
    let form;
    const shot = !!r && r.shot;
    if (mode === 'hf') {
      form = `<div class="wi-grid"><span class="lab">Actual</span><span>${shot ? `${r.pts} pts · ${fix(r.time, 2)} s · HF ${fix(r.hf, 4)}` : 'No result on this Stage'}</span>
        <span class="lab">What if</span><span><label><input type="number" id="wi-pts" min="0" step="1" inputmode="numeric" value="${e ? e.pts : shot ? r.pts : ''}"> pts</label>
        <label><input type="number" id="wi-time" min="0.01" step="0.01" inputmode="decimal" value="${e ? e.time : shot ? r.time : ''}"> s</label> → HF <b id="wi-hf"></b></span></div>`;
    } else {
      form = `<div class="wi-grid"><span class="lab">Actual</span><span>${shot ? `${fix(r.resAll, 2)} s` : 'No result on this Stage'}</span>
        <span class="lab">What if</span><span><label><input type="number" id="wi-final" min="0.01" step="0.01" inputmode="decimal" value="${e ? e.final : shot ? r.resAll : ''}"> s, penalties included</label></span></div>`;
    }
    return `<div class="ctl"><label>Shooter <select id="wi-who">${who}</select></label><label>Stage <select id="wi-stage">${stage}</select></label>${picker}
      <button type="button" class="btn" data-act="clear" id="wi-clear">Clear edits</button></div>${form}<div id="wi-out" aria-live="polite"></div>`;
  }

  function readEdit() {
    const wi = state.wi;
    const r = model.rows[wi.level].get(wi.who);
    const shot = !!r && r.shot;
    const edits = wi.edits[wi.who] || (wi.edits[wi.who] = {});
    const val = (id) => parseFloat(el(id).value);
    let next = null;
    let same;
    if (el('wi-final')) {
      const final = val('wi-final');
      if (final >= 0.01) next = { final };
      same = shot && Math.abs(final - r.resAll) < 0.005;
    } else {
      const pts = val('wi-pts');
      const time = val('wi-time');
      if (pts >= 0 && time >= 0.01) next = { pts, time };
      same = shot && pts === r.pts && Math.abs(time - r.time) < 0.005;
    }
    if (!next || same) delete edits[wi.level]; else edits[wi.level] = next;
    const o = el('wi-stage').selectedOptions[0];
    o.textContent = o.textContent.replace(/ \*$/, '') + (edits[wi.level] ? ' *' : '');
    renderWhatIfOutput(!next);
  }

  function renderWhatIfOutput(invalid) {
    const out = el('wi-out');
    if (!out) return;
    const wi = state.wi;
    const edits = wi.edits[wi.who] || {};
    if (el('wi-hf')) {
      const p = parseFloat(el('wi-pts').value);
      const t = parseFloat(el('wi-time').value);
      el('wi-hf').textContent = p >= 0 && t >= 0.01 ? (p / t).toFixed(4) : '—';
    }
    ['wi-pts', 'wi-time', 'wi-final'].forEach((id) => { if (el(id)) el(id).classList.toggle('bad', !(parseFloat(el(id).value) >= (id === 'wi-pts' ? 0 : 0.01))); });
    if (invalid) { out.innerHTML = note(el('wi-final') ? 'Enter a time above 0.' : 'Enter points and a time above 0.'); return; }
    const w = whatIf(model, wi.who, edits, view.scope);
    if (!w) { out.innerHTML = ''; return; }
    const { before: b, after: a } = w;
    const move = b.rank - a.rank;
    const arrow = move > 0 ? `<span class="wi-up">▲ ${move}</span>` : move < 0 ? `<span class="wi-down">▼ ${-move}</span>` : '±0';
    const sign = (v) => (v > -0.005 ? '+' : '−') + Math.abs(v).toFixed(2);
    const unit = model.lower ? ' s' : '';
    const st = w.stage[wi.level];
    const names = model.stages.filter((x) => edits[x.level]).map(stageLabel);
    const edited = names.length > 0;
    const to = (x, y) => (edited ? `${x} → <b>${y}</b>` : `<b>${x}</b>`);
    const lines = [`${model.lower ? 'Total' : 'Match pts'} ${to(b.total.toFixed(2), a.total.toFixed(2))}${edited ? ` (${sign(a.total - b.total)}${unit})` : unit}`];
    if (st) lines.push(`this Stage ${st.before ? `${st.before.pct.toFixed(1)}% → ` : ''}${st.after.pct.toFixed(1)}%, rank ${st.before ? `${st.before.rank} → ` : ''}${st.after.rank} of ${st.n}`);
    // The same edit seen from the other scopes, so nobody has to switch filters
    const me = model.shooters.get(wi.who);
    const scopes = [[`Overall${gone.size ? ` without ${[...gone].join(', ')}` : ''}`, {}], [me.div, { div: me.div }], [`${me.div} · ${classLabel(me.cls)}`, { div: me.div, cls: me.cls }]]
      .filter(([label, sc], i) => label.trim() && (i !== 2 || me.cls) && ['div', 'cls', 'cat'].some((k) => (sc[k] || '') !== view.scope[k]));
    const other = scopes.map(([label, sc]) => { const o = whatIf(model, wi.who, edits, sc); return o ? `${esc(label)}: ${to(o.before.rank, o.after.rank)} of ${o.n}` : ''; }).filter(Boolean);
    const twice = new Map();
    w.list.forEach((x) => twice.set(x.name, (twice.get(x.name) || 0) + 1));
    const i = w.list.findIndex((x) => x.id === wi.who);
    const rows = w.list.slice(Math.max(0, i - 3), i + 4).map((x) => {
      const cls = x.id === wi.who ? 'me' : x.was < b.rank && x.rank > a.rank ? 'passed' : '';
      return `<tr${cls ? ` class="${cls}"` : ''}><td>${x.rank}</td><td class="l">${esc(x.name)}${twice.get(x.name) > 1 ? ` · ${esc(x.div)}` : ''}</td><td>${x.total.toFixed(2)}${unit}</td><td>${x.pct.toFixed(2)}%</td><td>${x.was !== x.rank ? `was ${x.was}` : ''}</td></tr>`;
    }).join('');
    out.innerHTML = `<p class="wi-big">Rank ${to(b.rank, a.rank)} of ${w.n}${edited ? ` ${arrow}` : ''} · ${to(`${b.pct.toFixed(2)}%`, `${a.pct.toFixed(2)}%`)}</p>
      ${note(lines.join(' · '))}${other.length ? note(other.join(' · ')) : ''}
      ${note(edited ? `Edited: ${esc(names.join(', '))} (all edits count together)` : `Change the ${model.lower ? 'time' : 'points or time'} above to see where you would finish.`)}
      <div class="scroll"><table class="wi-t"><thead><tr><th>#</th><th class="l">Shooter</th><th>${model.lower ? 'Total' : 'Match pts'}</th><th>%</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${model.additive ? '' : note('Match totals here are not the plain sum of the Stages, so treat the rank as an estimate.')}`;
  }

  // ---------- Sync ----------
  // Every table change ends in a DataTables draw, so one listener replaces watching the whole page.
  let queued = false;
  let lastKey = '';
  function requestSync() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sync(); }); // several draws in one task become one update
  }
  function sync() {
    const v = readView();
    if (!v) return;
    view = v;
    hookSearch();
    buildPanel();
    if (stale) { stale = false; newTable(); requestSync(); return; }
    if (repairTable()) { requestSync(); return; }
    decorate();
    const key = [v.level, v.scope.div, v.scope.cls, v.scope.cat, state.min, state.max, [...gone].join(), state.everyDiv, hideDivs().join(), v.ids.join()].join('|');
    if (key === lastKey) return;
    lastKey = key;
    renderChips();
    renderTab();
  }

  let tries = 0;
  (function start() {
    hookSearch();
    const ready = readView();
    if (!ready) { if (tries++ < 150) setTimeout(start, 200); return; } // results load after the page
    jq()(document).on('draw.dt.psplus', (e) => { if (e.target.id === 'mainResultsTable') requestSync(); });
    const div = $('#mainResultsDiv');
    if (div) new MutationObserver(requestSync).observe(div, { childList: true, attributes: true, attributeFilter: ['style'] });
    window.addEventListener('storage', (e) => { if (e.key === 'psplus_hideDivs') requestSync(); }); // chosen in another tab
    sync();
    let width = 0;
    const resized = debounce(() => { if (state.tab === 'trend' && !state.hideCharts) renderTab(); }, 150);
    new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && w !== width) { width = w; resized(); } }).observe(host);
  }());
}

// ---------- Squadding page and registration page ----------
// Reads the Division / Class the site already puts next to (or in the tooltip of) every name, shows it
// as a tag, and adds a summary panel, squad suggestions, friends and open-slot watching.
// Flow: parse() -> plain state -> writes for what changed only. Radios and forms are never touched
// and nothing leaves the page.
function squadModule() {
  // Public squadding page, or your own registration page (/<match>/shooter/<id>), where you can self-squad
  const REGISTER = !/\/squadding\/?$/i.test(location.pathname);
  const SLUG = location.pathname.split('/')[1] || ''; // match slug, shared by both pages
  const HOST_ID = 'psplus-squad';
  if (document.getElementById(HOST_ID)) return;

  const NO_CLASS = '—';
  const NO_DIV = 'No division';
  const className = (c) => (c === NO_CLASS ? 'No class' : c);
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // ---------- State ----------
  const WATCH_KEY = 'sqWatch:' + SLUG; // per match, shared by both pages
  const VIEW_KEY = 'sq:' + SLUG; // per tab: the squadding page reloads itself every minute
  const ORDER_KEY = `sqKeys:${SLUG}:${REGISTER ? 'r' : 's'}`;
  const DRAFT_KEY = `sqDraft:${SLUG}:${REGISTER ? 'r' : 's'}`;
  const state = { friends: [], openOnly: false, mode: 'similar', hide: false, watch: [], div: null, cls: null };
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

  function loadPrefs() {
    state.friends = strings(store.get('sqFriends', []));
    state.openOnly = !!store.get('sqOpenOnly', false);
    state.mode = store.get('sqMode', 'similar') === 'stronger' ? 'stronger' : 'similar';
    state.hide = !!store.get('sqHide', false);
    state.watch = strings(store.get(WATCH_KEY, []));
  }
  loadPrefs();
  const view = session.get(VIEW_KEY) || {};
  state.div = view.div || null;
  state.cls = view.cls || null;
  const saveView = () => session.set(VIEW_KEY, { div: state.div, cls: state.cls });

  // ---------- Parse ----------
  const SQUAD = REGISTER ? 'label.radio' : '.squadBox';
  const TITLE_ATTRS = ['title', 'data-original-title', 'data-bs-original-title']; // Bootstrap empties title and keeps the text in the others

  // "Division / Class", "Division", or a lone Class
  function parseMeta(text) {
    const parts = text.split('/').map(squash).filter(Boolean);
    let cls = '';
    if (parts.length === 1) {
      if (isClassToken(parts[0])) cls = parts.pop();
    } else if (parts.length === 2 || isClassToken(parts[1])) {
      cls = parts[1];
      parts.length = 1;
    } else if (parts.length > 2 && isClassToken(parts[parts.length - 1])) {
      cls = parts.pop(); // the Division itself contains a slash
    }
    return { div: parts.join(' / ') || NO_DIV, cls: cls.toUpperCase() || NO_CLASS };
  }

  // "Name (Division / Class)". Both the name and the Division may contain parentheses,
  // so take the last balanced pair. `shown` is the text on the page: when it is the whole
  // title, a last "(Bob)" belongs to the name.
  function parseTitle(title, shown) {
    const t = squash(title);
    let i = t.length - 1;
    if (t[i] === ')') {
      for (let depth = 0; i >= 0; i -= 1) {
        if (t[i] === ')') depth += 1;
        else if (t[i] === '(' && (depth -= 1) === 0) break;
      }
      const meta = t.slice(i + 1, -1);
      if (i >= 0 && !(t === shown && !meta.includes('/') && !isClassToken(meta))) return { name: t.slice(0, i).trim(), ...parseMeta(meta) };
    }
    return { name: t, div: NO_DIV, cls: NO_CLASS };
  }

  const seenTitles = new WeakMap(); // name element -> its last title, in case a tooltip library takes the title away
  function titleOf(el, shown) {
    const title = TITLE_ATTRS.map((a) => el.getAttribute(a)).find(Boolean);
    if (title) { seenTitles.set(el, { title, shown }); return title; }
    const old = seenTitles.get(el);
    return old && shown && old.shown === shown ? old.title : '';
  }

  // .squadBox: a <strong> heading, then one .clearable per slot. A slot without a tooltip is open.
  function parseSquadBox(box, i) {
    const head = box.querySelector('strong');
    const slots = [...box.querySelectorAll('.clearable')].map((c) => c.querySelector(':scope > span:not(.psp-sq-tag)')).filter(Boolean);
    const people = [];
    for (const el of slots) {
      const shown = squash(el.textContent);
      const title = titleOf(el, shown);
      if (!title) continue;
      const p = parseTitle(title, shown);
      people.push({ el, name: p.name || shown, div: p.div, cls: p.cls });
    }
    return { box, label: squash(head && head.textContent) || `Squad ${i + 1}`, group: '', people, cap: slots.length, open: slots.length - people.length,
      mine: false, putLine: (line) => (head ? head.after(line) : box.prepend(line)) };
  }

  const textWithout = (node, skip) => (node.nodeType === 3 ? node.data
    : node.nodeType === 1 && !node.matches(skip) ? Array.from(node.childNodes, (n) => textWithout(n, skip)).join('') : '');

  // Registration page: a radio <label> with "N open spot(s)" and a list of "Name - Division / Class".
  // The green (alert-success) box is the squad you are in.
  function parseRadio(lab, i) {
    const box = lab.parentElement;
    const help = lab.querySelector('.help-block');
    const om = help && help.textContent.match(/(\d+)\s*open/i);
    const open = om ? +om[1] : 0;
    const col = lab.closest('.pull-left') || box.parentElement;
    const h4 = col && col.querySelector('h4');
    const people = [...lab.querySelectorAll('.squadList li')].map((li) => {
      const el = [...li.querySelectorAll('span:not(.psp-sq-tag, .psp-sq-tag *, .psp-sq-orig)')].find((s) => squash(s.textContent)) || li;
      const text = squash(textWithout(el, '.psp-sq-tag'));
      const k = text.lastIndexOf(' - ');
      return k > 0 ? { el, inline: true, name: text.slice(0, k), ...parseMeta(text.slice(k + 3)) } : { el, name: text, div: NO_DIV, cls: NO_CLASS };
    });
    return { box, label: squash(textWithout(lab, '.squadList, .help-block, .saved, .psp-sq-line')) || `Squad ${i + 1}`,
      group: squash(h4 && h4.textContent), people, cap: people.length + open, open,
      mine: box.classList.contains('alert-success'), putLine: (line) => box.prepend(line) };
  }

  const KEY_SEP = '\u001f';
  function parse() {
    const boxes = [...document.querySelectorAll(SQUAD)].filter((b) => !REGISTER || b.querySelector('.squadList'));
    if (!boxes.length) return null;
    const squads = boxes.map(REGISTER ? parseRadio : parseSquadBox);
    const friends = state.friends.map((f) => squash(f).toLowerCase()).filter(Boolean);
    const twins = new Map();
    for (const s of squads) {
      const st = s.label.match(/stage\s*[#:]?\s*(\d+)/i); // e.g. "Squad 3 - Start Stage 5"
      s.start = st ? +st[1] : null;
      twins.set(s.label, (twins.get(s.label) || []).concat(s));
      for (const p of s.people) {
        const n = p.name.toLowerCase();
        p.friend = friends.some((f) => n.includes(f));
        p.hit = (!state.div || p.div === state.div) && (!state.cls || p.cls === state.cls);
      }
    }
    // Watch / row key: the label; with its group (or position) when the page uses the same label twice
    for (const list of twins.values()) {
      const byGroup = new Set(list.map((s) => s.group).filter(Boolean)).size === list.length;
      list.forEach((s, n) => { s.key = list.length === 1 ? s.label : s.label + KEY_SEP + (byGroup ? s.group : n + 1); });
    }
    return { squads, people: squads.flatMap((s) => s.people) };
  }

  function countBy(list, prop) {
    const m = new Map();
    for (const x of list) m.set(x[prop], (m.get(x[prop]) || 0) + 1);
    return m;
  }
  const filtering = () => !!(state.div || state.cls);

  // ---------- Squad suggestions ----------
  // Target = the Division / Class picked with the chips. Only squads with open slots qualify.
  // Score: same-Division shooters count most; then Class fit ("similar" = within one level,
  // "stronger" = above the target Class). Friends add a small bonus. Top 3 per group
  // (e.g. match day and set-up day are separate choices).
  function suggest(squads) {
    const ranks = new Map();
    if (!filtering()) return ranks;
    const target = state.cls ? classLevel(state.cls) : undefined;
    const groups = new Map();
    for (const s of squads) {
      if (s.open <= 0) continue;
      const pool = state.div ? s.people.filter((p) => p.div === state.div) : s.people;
      let fit = 0;
      if (target) {
        fit = pool.filter((p) => {
          const level = classLevel(p.cls);
          return level && (state.mode === 'stronger' ? level > target : Math.abs(level - target) <= 1);
        }).length;
      } else if (state.cls) { // U, X, unknown: no level, so only the same Class fits
        fit = pool.filter((p) => p.cls === state.cls).length;
      }
      const score = (state.div ? pool.length * 2 : 0) + fit * 3 + s.people.filter((p) => p.friend).length;
      if (score > 0) groups.set(s.group, (groups.get(s.group) || []).concat({ s, score }));
    }
    for (const list of groups.values()) {
      list.sort((a, b) => b.score - a.score || b.s.open - a.s.open).slice(0, 3).forEach((x, n) => ranks.set(x.s, n + 1));
    }
    return ranks;
  }

  // ---------- Watched squads ----------
  const labelId = (label) => (label.match(/^.*?squad\s*#?\s*\d+[a-z]?\b/i) || [''])[0].toLowerCase();

  // Squads a stored entry stands for: same key; else same label (0.3.6 entries, other page);
  // else same "… Squad N" start, when only the rest of the label changed.
  function watchTargets(entry, squads) {
    const exact = squads.filter((s) => s.key === entry);
    if (exact.length) return exact;
    const [label, group] = entry.split(KEY_SEP);
    let hits = squads.filter((s) => s.label === label);
    const id = labelId(label);
    if (!hits.length && id) hits = squads.filter((s) => labelId(s.label) === id);
    const inGroup = hits.filter((s) => group && s.group === group);
    return inGroup.length ? inGroup : hits;
  }

  // A squad with a free-form name was renamed: same number of squads, a new name at the same place
  let lastKeys = strings(session.get(ORDER_KEY));
  function followRenames(squads) {
    const keys = squads.map((s) => s.key);
    if (keys.length === lastKeys.length) {
      const watch = state.watch.map((w) => {
        const at = lastKeys.indexOf(w);
        return at >= 0 && !lastKeys.includes(keys[at]) && !watchTargets(w, squads).length ? keys[at] : w;
      });
      if (watch.some((w, i) => w !== state.watch[i])) { state.watch = watch; store.set(WATCH_KEY, watch); }
    }
    if (keys.join('\n') !== lastKeys.join('\n')) { lastKeys = keys; session.set(ORDER_KEY, keys); }
  }

  function toggleWatch(key) {
    const squads = current.squads;
    const watched = new Set();
    for (const w of strings(store.get(WATCH_KEY, []))) { // read again: another tab may have changed it
      const targets = watchTargets(w, squads);
      if (targets.some((s) => s.key === key)) targets.forEach((s) => watched.add(s.key)); // may stand for several squads
      else watched.add(w);
    }
    if (!watched.delete(key)) watched.add(key);
    state.watch = [...watched];
    store.set(WATCH_KEY, state.watch);
  }

  const alertName = (s) => s.label + (s.key !== s.label && s.group ? ` (${s.group})` : '');

  // The site's own title comes back when nothing is open; it may also change under us
  let baseTitle = '';
  let ourTitle = null;
  function updateTitle(alerts) {
    if (document.title !== ourTitle) baseTitle = document.title;
    const want = alerts.length ? `● Open slot: ${alerts.map(alertName).join(', ')} – ${baseTitle}` : baseTitle;
    if (document.title !== want) document.title = want;
    ourTitle = document.title;
  }

  // Remember the start Stage of your squad ("I am" from the results pages) for the results page
  function rememberStart(d) {
    if (REGISTER) return; // that page's title is not the match name
    const isMe = meMatcher(store.get('me', ''));
    const mine = d.squads.filter((s) => s.start && s.people.some((p) => isMe(p.name)));
    const exact = mine.filter((s) => s.people.some((p) => isMe.exact(p.name)));
    const starts = new Set((exact.length ? exact : mine).map((s) => s.start));
    const key = matchNameKey(baseTitle);
    if (starts.size !== 1 || !key) return; // nobody, or namesakes on different Stages: don't guess
    const [start] = starts;
    const map = store.get('squadStart', {}) || {};
    if (map[key] !== start) store.set('squadStart', { ...map, [key]: start });
  }

  // ---------- DOM writes that do nothing when nothing changed ----------
  const lastHtml = new WeakMap();
  function setHtml(el, html) {
    if (lastHtml.get(el) === html) return;
    el.innerHTML = html;
    lastHtml.set(el, html);
  }
  function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
  function setAttr(el, name, value) { if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
  function setHidden(el, on) { if (el.hidden !== on) el.hidden = on; }
  // classList.toggle(name, force) only writes when the class really changes

  // Keeps one node per key, in order, so focus and scroll position survive an update
  function keyedList(parent, create, update) {
    let nodes = new Map();
    return (items) => {
      const next = new Map(items.map((it) => [it.key, nodes.get(it.key) || create(it)]));
      nodes.forEach((n, k) => { if (!next.has(k)) n.remove(); });
      nodes = next;
      let at = parent.firstChild;
      for (const it of items) {
        const n = nodes.get(it.key);
        update(n, it);
        if (n === at) at = at.nextSibling;
        else parent.insertBefore(n, at);
      }
    };
  }

  // ---------- Page decoration: tags, highlights, line per squad ----------
  const PAGE_CSS = `
  .psp-sq-tag{display:inline-block;margin-left:4px;padding:0 4px;border-radius:3px;font:600 10px/15px -apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;vertical-align:1px;white-space:nowrap}
  .psp-sq-tag .c{margin-left:3px;padding-left:3px;border-left:1px solid rgba(255,255,255,.5)}
  .psp-sq-orig{display:none}
  .psp-sq-dim{opacity:.28}
  .psp-sq-hit{background:#fef08a;border-radius:3px}
  .psp-sq-friend{outline:2px solid #1d4ed8;outline-offset:1px;border-radius:3px;font-weight:700}
  .psp-sq-fbox{box-shadow:0 0 0 2px #1d4ed8 inset;border-radius:4px}
  .psp-sq-pick{box-shadow:0 0 0 2px #15803d inset;border-radius:4px}
  .psp-sq-full{opacity:.35}
  .psp-sq-line{display:block;margin:2px 0 4px;font:11px/1.35 -apple-system,"Segoe UI",Roboto,sans-serif;color:#4b5563}
  .psp-sq-line b{color:#1f2937}
  .psp-sq-line .pick{color:#166534;font-weight:700}
  `;
  const MARKS = ['psp-sq-friend', 'psp-sq-hit', 'psp-sq-dim'];
  const BOX_MARKS = ['psp-sq-fbox', 'psp-sq-pick', 'psp-sq-full'];
  const MARKED = ['psp-sq-tag', 'psp-sq-line', ...MARKS, ...BOX_MARKS].map((c) => '.' + c).join();
  const tags = new WeakMap(); // name element -> our tag
  const lines = new WeakMap(); // squad box -> our line

  function pageSpan(cls) {
    const el = document.createElement('span');
    el.className = `${cls} notranslate`;
    el.setAttribute('translate', 'no');
    return el;
  }

  // The registration page prints "Name - Division / Class": keep that text, hidden, and show the tag instead
  function hideInlineMeta(el) {
    if (el.querySelector('.psp-sq-orig')) return;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let from = null;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.psp-sq-tag')) continue;
      const m = n.data.match(/^[^]*(?=\s-\s)/);
      if (m) from = [n, m[0].length];
    }
    if (!from) return;
    const range = document.createRange();
    range.setStart(...from);
    const tag = el.querySelector(':scope > .psp-sq-tag');
    if (tag) range.setEndBefore(tag); else range.setEnd(el, el.childNodes.length);
    const orig = document.createElement('span');
    orig.className = 'psp-sq-orig';
    try { range.surroundContents(orig); } catch (e) { /* text is split across elements: leave it visible */ }
  }

  function decorate(d, ranks, colors) {
    if (!document.getElementById('psp-sq-css')) {
      const st = document.createElement('style');
      st.id = 'psp-sq-css';
      st.textContent = PAGE_CSS;
      document.head.appendChild(st);
    }
    const live = new Set();
    for (const s of d.squads) {
      const rank = ranks.get(s);
      const friend = s.mine || s.people.some((p) => p.friend);
      live.add(s.box);
      s.box.classList.toggle('psp-sq-fbox', friend);
      s.box.classList.toggle('psp-sq-pick', !!rank && !friend);
      s.box.classList.toggle('psp-sq-full', state.openOnly && s.open <= 0);

      let line = lines.get(s.box);
      if (!line) lines.set(s.box, line = pageSpan('psp-sq-line'));
      const mix = [...countBy(s.people, 'div')].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(divAbbr(k))} ${n}`).join(' · ');
      setHtml(line, `<b>${s.people.length}/${s.cap}</b>${filtering() ? ` · <b>${s.people.filter((p) => p.hit).length} match</b>` : ''}` +
        `${rank ? ` · <span class="pick">Pick #${rank}</span>` : ''}<br>${mix}`);
      if (!s.box.contains(line)) s.putLine(line);
      live.add(line);

      for (const p of s.people) {
        const dim = filtering() && !p.hit;
        live.add(p.el);
        p.el.classList.toggle('psp-sq-friend', p.friend);
        p.el.classList.toggle('psp-sq-hit', filtering() && p.hit);
        p.el.classList.toggle('psp-sq-dim', dim);
        if (p.inline) hideInlineMeta(p.el);
        let tag = tags.get(p.el);
        if (!tag) tags.set(p.el, tag = pageSpan('psp-sq-tag'));
        const color = colors.get(p.div);
        if (tag.dataset.color !== color) { tag.dataset.color = color; tag.style.background = color; }
        setAttr(tag, 'title', `${p.div} / ${p.cls === NO_CLASS ? 'no class' : p.cls}`);
        setHtml(tag, esc(divAbbr(p.div)) + (p.cls === NO_CLASS ? '' : `<span class="c">${esc(p.cls)}</span>`));
        const inside = p.el.localName === 'li'; // no element around the name: the tag goes into the list item
        tag.classList.toggle('psp-sq-dim', dim && !inside);
        if (inside ? tag.parentNode !== p.el : !p.el.parentNode.contains(tag)) (inside ? p.el.append(tag) : p.el.after(tag));
        live.add(tag);
      }
    }
    // Leftovers: people who left, squads that went away, markup the site saved and put back
    for (const el of document.querySelectorAll(MARKED)) {
      if (live.has(el)) continue;
      if (el.matches('.psp-sq-tag, .psp-sq-line')) el.remove();
      else el.classList.remove(...MARKS, ...BOX_MARKS);
    }
  }

  // ---------- Panel ----------
  const PANEL_CSS = `
  .sum{color:#4b5563}
  .sum b,.focus b{color:#111827}
  #friends{width:240px;max-width:100%}
  .reset{margin-left:auto}
  .alert{margin-top:8px;padding:6px 10px;border-radius:4px;background:#dcfce7;color:#14532d;font-weight:600}
  .row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:8px}
  .lab{color:var(--muted);margin-right:2px;min-width:52px}
  .row>div{display:contents}
  .chip{display:inline-flex;align-items:center;gap:5px}
  .chip i{display:inline-block;width:9px;height:9px;border-radius:2px}
  .chip.on i{box-shadow:0 0 0 1px #fff}
  .chip small{color:var(--muted)}
  .chip.on small{color:#dbeafe}
  .seg .btn.on{background:#15803d;border-color:#15803d;color:#fff}
  .focus{margin-top:8px;color:#374151}
  .scroll{overflow-x:auto;margin-top:10px}
  h4{margin:0 0 4px;font-size:12px;color:#374151}
  table{border-collapse:collapse;font-size:12px;width:100%}
  th{padding:3px 6px}
  td{padding:1px 6px}
  th,td{border-bottom:1px solid #eef1f5;text-align:center;white-space:nowrap}
  th{color:var(--muted);font-weight:600}
  .l{text-align:left}
  td.l{cursor:pointer}
  .jump,.eye{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;text-align:left}
  .jump:hover{text-decoration:underline}
  tr.sq:hover td{background:var(--soft)}
  tr.sq.fr td{background:#eff6ff}
  tr.sq.pk td{background:#f0fdf4}
  .pk-badge{color:#15803d;font-weight:700}
  .grp{color:var(--muted);font-size:11px}
  .eye{padding:0 4px;font-size:13px;line-height:24px;opacity:.55;filter:grayscale(1)}
  .eye.on{opacity:1;filter:none}
  table:not(.flt) .m{display:none}
  .stack{display:flex;height:10px;border-radius:2px;overflow:hidden;min-width:110px;background:#f1f5f9}
  .stack i{display:block;height:100%}
  @media (pointer:coarse){.eye,.jump{min-width:32px;min-height:32px}}
  `;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.className = 'notranslate';
  host.setAttribute('translate', 'no');
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `<style>${UI_BASE_CSS}${PANEL_CSS}</style><div class="panel wrap">
    <div class="bar">
      <span class="brand">PS+ ${REGISTER ? 'Squads' : 'Squadding'}</span>
      <span class="sum" id="sum"></span>
      <label title="Names or name fragments, comma separated. Include yourself.">Friends <input type="text" id="friends" placeholder="e.g. Zheng, Smith" autocomplete="off" spellcheck="false"></label>
      <label><input type="checkbox" id="openonly"> Only squads with open slots</label>
      <button type="button" class="btn reset" id="reset" title="Clear the Division / Class highlight">Reset</button>
      <button type="button" class="btn toggle" id="toggle" aria-controls="body"></button>
    </div>
    <div id="alert" role="status"></div>
    <div id="body">
      <div class="row" role="group" aria-label="Division"><span class="lab">Division</span><div id="divs"></div></div>
      <div class="row" role="group" aria-label="Class"><span class="lab">Class</span><div id="clss"></div></div>
      <div class="focus" id="focus"><b id="target"></b>: <span id="hits"></span> shooters in this match. Suggest squads with
        <span class="seg" role="group" aria-label="Suggest squads with"><button type="button" class="btn" data-mode="similar">similar class</button>
        <button type="button" class="btn" data-mode="stronger">stronger shooters</button></span>
        <span id="nofit"> · no squad with open slots fits</span></div>
      <div class="note" id="hint">Pick a Division and / or Class below to see the competition and get squad suggestions.</div>
      <div class="scroll"><h4 id="cap">Squads</h4>
        <table id="table" aria-labelledby="cap"><thead><tr><th aria-label="Watch"></th><th class="l">Squad</th><th>Filled</th><th>Division mix</th><th>Class mix</th><th class="m">Match</th></tr></thead><tbody id="rows"></tbody></table></div>
      <div class="note">Tags after names = Division | Class. ★ = you / a friend. #1–#3 = suggested squads (green, per group). 👁 = watch a full squad; the tab title and this panel tell you when a slot opens (keep this tab open). Data comes from this page.</div>
    </div></div>`;
  const $ = (id) => ui.getElementById(id);
  const [sumEl, friendsEl, openEl, toggleEl, alertEl, bodyEl, focusEl, hintEl, targetEl, hitsEl, noFitEl, tableEl] =
    ['sum', 'friends', 'openonly', 'toggle', 'alert', 'body', 'focus', 'hint', 'target', 'hits', 'nofit', 'table'].map($);
  const modeEls = [...ui.querySelectorAll('[data-mode]')];

  const press = (el, on) => { el.classList.toggle('on', on); setAttr(el, 'aria-pressed', String(on)); };

  const chipList = (id, kind) => keyedList($(id), (c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.k = kind;
    b.dataset.v = c.key;
    return b;
  }, (b, c) => {
    setHtml(b, `<i style="background:${c.color}"></i>${esc(c.text)} <small>${c.n}</small>`);
    press(b, state[kind] === c.key);
  });
  const updateDivs = chipList('divs', 'div');
  const updateClasses = chipList('clss', 'cls');

  const updateRows = keyedList($('rows'), (r) => {
    const tr = document.createElement('tr');
    tr.className = 'sq';
    tr.dataset.key = r.key;
    tr.innerHTML = '<td><button type="button" class="eye">👁</button></td><td class="l"><button type="button" class="jump"></button></td>' +
      '<td></td><td><div class="stack" role="img"></div></td><td><div class="stack" role="img"></div></td><td class="m"><b></b></td>';
    return tr;
  }, (tr, { s, rank, watched, divs, classes }) => {
    const [eyeTd, nameTd, fillTd, divTd, clsTd, hitTd] = tr.cells;
    const eye = eyeTd.firstChild;
    const jump = nameTd.firstChild;
    const friends = s.people.filter((p) => p.friend).map((p) => p.name);
    tr.classList.toggle('fr', s.mine || !!friends.length);
    tr.classList.toggle('pk', !!rank && !s.mine && !friends.length);
    press(eye, watched);
    setAttr(eye, 'aria-label', `Watch ${alertName(s)}`);
    setAttr(eye, 'title', watched ? 'Stop watching' : 'Watch: alert when a slot opens (keep this tab open)');
    setAttr(jump, 'title', friends.join(', ') || 'Click to jump to this squad');
    setHtml(jump, `${esc(s.label)}${s.group ? ` <small class="grp">${esc(s.group)}</small>` : ''}${s.mine ? ' ★ you' : friends.length ? ' ★' : ''}` +
      `${rank ? ` <span class="pk-badge">#${rank}</span>` : ''}`);
    setText(fillTd, `${s.people.length}/${s.cap}`);
    stack(divTd.firstChild, countBy(s.people, 'div'), divs);
    stack(clsTd.firstChild, countBy(s.people, 'cls'), classes);
    setText(hitTd.firstChild, String((filtering() && s.people.filter((p) => p.hit).length) || ''));
  });

  function stack(el, counts, chips) {
    const parts = chips.filter((c) => counts.get(c.key));
    const total = parts.reduce((n, c) => n + counts.get(c.key), 0);
    setAttr(el, 'aria-label', parts.map((c) => `${c.text} ${counts.get(c.key)}`).join(', ') || 'Empty');
    setHtml(el, parts.map((c) => `<i style="width:${(counts.get(c.key) / total) * 100}%;background:${c.color}" title="${esc(c.key)}: ${counts.get(c.key)}"></i>`).join(''));
  }

  // Division: most shooters first; Class: strongest first. A picked value stays visible when nobody is left in it.
  function chipData(people) {
    const count = (prop) => {
      const m = countBy(people, prop);
      if (state[prop] && !m.has(state[prop])) m.set(state[prop], 0);
      return [...m];
    };
    return {
      divs: count('div').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([key, n], i) => ({ key, n, text: key, color: DIV_COLORS[i % DIV_COLORS.length] })),
      classes: count('cls').sort((a, b) => classRank(a[0]) - classRank(b[0]) || a[0].localeCompare(b[0]))
        .map(([key, n]) => ({ key, n, text: className(key), color: classColor(key) })),
    };
  }

  function renderPanel(d, ranks, alerts, watched, { divs, classes }) {
    const friends = d.people.filter((p) => p.friend).length;
    const open = d.squads.reduce((n, s) => n + s.open, 0);
    setHtml(sumEl, `<b>${d.people.length}</b> shooters · <b>${open}</b> open · <b>${d.squads.length}</b> squads` +
      (friends ? ` · <b>${friends}</b> friend${friends > 1 ? 's' : ''}` : ''));
    setHtml(alertEl, alerts.length
      ? `<div class="alert">● Open slot in watched squad: ${alerts.map((s) => `${esc(alertName(s))} (${s.open})`).join(', ')}</div>` : '');
    if (openEl.checked !== state.openOnly) openEl.checked = state.openOnly;
    setText(toggleEl, state.hide ? 'Show details' : 'Hide details');
    setAttr(toggleEl, 'aria-expanded', String(!state.hide));
    setHidden(bodyEl, state.hide);
    if (state.hide) return;

    updateDivs(divs);
    updateClasses(classes);
    setHidden(focusEl, !filtering());
    setHidden(hintEl, filtering());
    if (filtering()) {
      setText(targetEl, [state.div, state.cls && className(state.cls)].filter(Boolean).join(' / '));
      setText(hitsEl, String(d.people.filter((p) => p.hit).length));
      setHidden(noFitEl, ranks.size > 0);
      modeEls.forEach((b) => press(b, b.dataset.mode === state.mode));
    }
    tableEl.classList.toggle('flt', filtering());
    updateRows(d.squads.filter((s) => !state.openOnly || s.open > 0)
      .map((s) => ({ key: s.key, s, rank: ranks.get(s), watched: watched.has(s), divs, classes })));
  }

  // ---------- Input ----------
  const caret = () => (ui.activeElement === friendsEl ? [friendsEl.selectionStart, friendsEl.selectionEnd] : null);
  function restoreCaret(sel) {
    friendsEl.focus({ preventScroll: true });
    friendsEl.setSelectionRange(...sel);
  }

  function applyFriends() {
    const friends = friendsEl.value.split(/[,，]/).map(squash).filter(Boolean);
    if (friends.join() === state.friends.join()) return;
    state.friends = friends;
    store.set('sqFriends', friends);
    render();
  }
  const showFriends = () => { friendsEl.value = state.friends.join(', '); };
  showFriends();

  const setPref = (prop, key, value) => { state[prop] = value; store.set(key, value); };

  let typing = false;
  friendsEl.addEventListener('focus', () => { typing = true; });
  friendsEl.addEventListener('blur', () => setTimeout(() => { typing = ui.activeElement === friendsEl || (typing && !host.isConnected); })); // not when the site removed us
  friendsEl.addEventListener('input', debounce(applyFriends, 150));
  ui.addEventListener('change', (e) => {
    if (e.target === friendsEl) applyFriends();
    if (e.target === openEl) { setPref('openOnly', 'sqOpenOnly', openEl.checked); render(); }
  });
  ui.addEventListener('click', (e) => {
    const row = e.target.closest('tr.sq');
    const b = e.target.closest('button');
    if (row && e.target.closest('td.l')) {
      const s = current.squads.find((q) => q.key === row.dataset.key);
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (s) s.box.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    if (!b) return;
    if (row) toggleWatch(row.dataset.key);
    else if (b.dataset.k) { state[b.dataset.k] = state[b.dataset.k] === b.dataset.v ? null : b.dataset.v; saveView(); }
    else if (b.dataset.mode) setPref('mode', 'sqMode', b.dataset.mode);
    else if (b === toggleEl) setPref('hide', 'sqHide', !state.hide);
    else { state.div = null; state.cls = null; saveView(); } // Reset
    render();
  });

  // ---------- Render ----------
  let current = null; // last parsed page
  let observer = null;

  function render() {
    const d = parse();
    if (!d) return; // squads not there (yet): keep what is shown
    current = d;
    followRenames(d.squads);
    const watched = new Set(state.watch.flatMap((w) => watchTargets(w, d.squads)));
    const alerts = d.squads.filter((s) => watched.has(s) && s.open > 0);
    const ranks = suggest(d.squads);
    const chips = chipData(d.people);
    updateTitle(alerts);
    rememberStart(d);
    if (!host.isConnected) {
      const first = d.squads[0].box;
      (first.closest(REGISTER ? 'form' : '.squadding') || first).before(host);
      if (typing && document.activeElement === document.body) restoreCaret([friendsEl.selectionStart, friendsEl.selectionEnd]); // the site replaced the part we sit in
    }
    const focused = ui.activeElement;
    renderPanel(d, ranks, alerts, watched, chips);
    if (focused && focused !== ui.activeElement && focused.isConnected) focused.focus({ preventScroll: true }); // moved in its list
    decorate(d, ranks, new Map(chips.divs.map((c) => [c.key, c.color])));
    observer.takeRecords(); // our own writes
  }

  // ---------- Follow the page ----------
  const FLOATING = '.tooltip, .popover, .ui-tooltip'; // come and go on hover
  const nearSquad = (el) => !!(el.closest(SQUAD) || el.querySelector(`:scope > ${SQUAD}`));
  function relevant(rec) {
    const at = rec.target.nodeType === 1 ? rec.target : rec.target.parentElement;
    if (!at || at.closest(FLOATING)) return false;
    if (rec.type === 'childList') {
      const nodes = [...rec.addedNodes, ...rec.removedNodes];
      const els = nodes.filter((n) => n.nodeType === 1);
      if (els.length === nodes.length && els.every((n) => n.matches(FLOATING))) return false;
      if (els.some((n) => n === host || n.contains(host) || n.matches(SQUAD) || n.querySelector(SQUAD))) return true;
    }
    return nearSquad(at);
  }

  // Render at once (before the browser paints, and also in a background tab), then at most every 150 ms
  let pause = 0;
  let again = false;
  function refresh() {
    if (pause) { again = true; return; }
    pause = setTimeout(() => { pause = 0; if (again) { again = false; refresh(); } }, 150);
    render();
  }
  observer = new MutationObserver((list) => { if (list.some(relevant)) refresh(); });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...TITLE_ATTRS, 'class'] });

  function reloadPrefs() {
    loadPrefs();
    if (ui.activeElement !== friendsEl) showFriends();
    render();
  }
  window.addEventListener('storage', (e) => { // the match open in another tab
    if (e.storageArea === localStorage && (e.key === null || /^psplus_(sq(?!uad)|me$)/.test(e.key))) reloadPrefs();
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) reloadPrefs(); });

  // The page reloads itself every minute: keep the text and caret of the field being typed in
  window.addEventListener('pagehide', () => {
    applyFriends();
    const sel = caret();
    session.set(DRAFT_KEY, sel && { text: friendsEl.value, sel });
  });

  render();
  const draft = session.get(DRAFT_KEY);
  const nav = performance.getEntriesByType('navigation')[0];
  if (draft && host.isConnected && nav && nav.type === 'reload' && document.activeElement === document.body) {
    friendsEl.value = draft.text;
    restoreCaret(draft.sel);
  }
}

// ---------- Dashboard ----------
// Upcoming Events: your Division, Class and squad on every row, and the squad times as one calendar file.
// Several entries in one match look the same in the list, so read each registration page (your own, same
// site, read-only). Those pages hold personal data: only the Division, Class, squad and match time are
// used. What went into the calendar file is remembered in this browser, so nothing is added twice.
// Recent Events: your saved results on every row, and the list of all saved results.
function dashboardModule() {
  const account = document.title.match(/^\s*([^|]+?)\s*\|\s*Dashboard\s*\|\s*PractiScore\s*$/i); // "Ann Example | Dashboard | PractiScore"
  if (account && store.get(ACCOUNT, '') !== account[1]) store.set(ACCOUNT, account[1]);
  const panelOf = (title) => [...document.querySelectorAll('.panel')]
    .find((p) => { const h = p.querySelector('.panel-heading'); return h && title.test(h.textContent) && p.querySelector('table'); });

  const style = document.createElement('style');
  style.textContent = '.psp-ev-tag,.psp-ev-squad,.psp-ev-cal{position:relative}.psp-ev-tag{display:inline-block;margin-left:8px;padding:0 6px;border-radius:3px;font:600 11px/18px -apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;vertical-align:1px;white-space:nowrap}' +
    '.psp-ev-tag .c{margin-left:5px;padding-left:5px;border-left:1px solid rgba(255,255,255,.5)}' +
    '.psp-ev-squad{margin-left:8px;font-size:12px;color:#4b5563;white-space:nowrap}' +
    '.psp-ev-cal{margin-left:8px;font-size:12px;font-weight:600;color:#15803d}.psp-ev-msg:not(:empty){margin:8px;font-size:12px;color:#4b5563}' +
    '.psp-ev-res{position:relative;display:inline-grid;grid-template-columns:auto auto;gap:3px 8px;margin-left:8px;vertical-align:middle;align-items:center;font-size:12px;color:#4b5563;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.psp-ev-res .psp-ev-tag{margin-left:0;justify-self:start}';
  document.head.appendChild(style);

  const upcoming = panelOf(/^\s*Upcoming Events/i);
  const recent = panelOf(/^\s*Recent Events/i);
  if (upcoming) upcomingEvents(upcoming);
  if (recent) recentEvents(recent);
}

const eventColors = new Map(); // same Division, same color everywhere on the Dashboard
function eventTag(div, cls) {
  if (!eventColors.has(div)) eventColors.set(div, DIV_COLORS[eventColors.size % DIV_COLORS.length]);
  const tag = document.createElement('span');
  tag.className = 'psp-ev-tag notranslate';
  tag.setAttribute('translate', 'no');
  tag.style.background = eventColors.get(div);
  tag.innerHTML = [div && esc(div), cls && (div ? `<span class="c">${esc(cls)}</span>` : esc(cls))].filter(Boolean).join('');
  return tag;
}

function upcomingEvents(panel) {
  const table = panel.querySelector('table');
  const isEntry = (a) => a.origin === location.origin && /^\/[^/]+\/shooter\/[^/]+\/?$/.test(a.pathname);
  const links = [...table.querySelectorAll('td a[href]')].filter(isEntry);
  if (!links.length) return;

  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  // "Squad Sunday 11:30 11" reads better as "Sunday 11:30 · Squad 11"; other names stay as they are
  const squadText = (s) => s.replace(/^Squad\s+(.*\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?)\s+(\d+)$/i, '$1 · Squad $2');
  async function readEntry(url) {
    const res = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html'); // inert: runs no scripts, loads no images
    const field = (name) => {
      const dt = [...doc.querySelectorAll('dt')].find((x) => squash(x.textContent).replace(/:$/, '').toLowerCase() === name);
      const dd = dt && dt.nextElementSibling;
      return dd && dd.localName === 'dd' ? squash(dd.textContent) : '';
    };
    const choice = doc.querySelector('label.radio input[name="squad"]');
    const own = doc.querySelector('.alert-success > label.radio');
    if (own) own.querySelectorAll('.help-block, .saved, .squadList').forEach((n) => n.remove());
    const text = squash(doc.body.textContent);
    const place = (text.match(/\bLocation:(.{0,160}?)Match starts:/i) || [])[1];
    return { div: field('division'), cls: field('class'), squad: own ? squadText(squash(own.textContent)) : choice ? 'No squad yet' : '',
      starts: matchTime(text, 'Match starts'), ends: matchTime(text, 'Match ends'), place: squash(place) };
  }

  const shown = []; // [link, tag, squad text, calendar mark]
  function show(link, { div, cls, squad }) {
    let tag = null;
    let text = null;
    if (div || cls) {
      tag = eventTag(div, cls);
    }
    if (squad) {
      text = document.createElement('span');
      text.className = 'psp-ev-squad';
      text.textContent = squad;
    }
    link.after(...[tag, text].filter(Boolean));
    shown.push([link, tag, text, null]);
  }

  // Tag, squad and calendar mark line up in columns, in the middle of the space after the names. They are
  // only shifted (position: relative), so the site's column widths stay as they are. Where the cell is
  // too narrow for that, they just follow the name.
  const GAP = 8; // also the padding of the site's cells
  function align() {
    shown.forEach((row) => row.slice(1).forEach((el) => { if (el) el.style.left = ''; }));
    const box = shown.map((row) => row.map((el) => el && el.getBoundingClientRect()));
    const widths = [1, 2, 3].map((i) => Math.max(0, ...box.map((x) => (x[i] ? x[i].width : 0))));
    const from = Math.max(...box.map((x) => x[0].right));
    const to = Math.min(...shown.map(([a]) => a.closest('td').getBoundingClientRect().right)) - GAP;
    const free = to - from - widths.reduce((n, w) => n + (w ? w + GAP : 0), -GAP);
    if (free < 2 * GAP) return;
    let at = from + free / 2;
    widths.forEach((w, i) => {
      if (!w) return;
      shown.forEach((row, n) => { if (row[i + 1]) row[i + 1].style.left = `${at - box[n][i + 1].left}px`; });
      at += w + GAP;
    });
  }

  Promise.all(links.map((a) => readEntry(a.href).catch(() => null))).then((entries) => { // one failed page does not stop the others
    entries.forEach((entry, i) => show(links[i], entry || {}));
    addCalendar(entries);
    align();
    window.addEventListener('resize', debounce(align, 100));
  });

  // ---------- One button for all entries ----------
  function addCalendar(entries) {
    const events = links.map((link, i) => {
      const e = entries[i];
      if (!e) return null; // its page could not be read: say nothing about it this time
      const row = link.closest('tr');
      const day = row && ([...row.cells].map((c) => squash(c.textContent)).find((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) || '');
      const time = entryTime({ squad: e.squad || '', starts: e.starts, ends: e.ends, day });
      if (!time) return null;
      const name = squash(link.textContent);
      return { ...time, uid: shortHash(link.pathname), title: e.div ? `${name} – ${e.div}` : name, place: e.place,
        details: [[e.div, e.cls].filter(Boolean).join(' / '), e.squad, `${location.origin}/${link.pathname.split('/')[1]}/register`].filter(Boolean).join('\n'), link };
    }).filter(Boolean);
    if (!events.length) return;
    const listed = new Set(links.map((a) => shortHash(a.pathname)));

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-default btn-xs pull-right psp-ev-ics';
    (panel.querySelector('.panel-heading h4') || panel.querySelector('.panel-heading')).append(button);
    const line = document.createElement('div');
    line.className = 'psp-ev-msg notranslate';
    line.setAttribute('role', 'status');
    table.after(line);
    let undo = null; // what was remembered before the last click

    function draw() {
      const c = compareCalendar(events, loadCalendar(), listed);
      const todo = c.fresh.length + c.changed.length;
      button.textContent = !todo ? '✓ All in calendar'
        : c.fresh.length === events.length ? `Add all to calendar (${todo})`
          : [c.fresh.length && `Add ${c.fresh.length} new`, c.changed.length && `Update ${c.changed.length} changed`].filter(Boolean).join(' + ') + ' in calendar';
      button.title = todo ? 'One file with every entry that is not in your calendar yet. A squad time counts as two hours.' : 'Every entry was added. Click for more.';
      events.forEach((e) => {
        const row = shown.find(([l]) => l === e.link);
        if (row[3]) row[3].remove();
        row[3] = null;
        const state = c.known.includes(e) ? ['✓', 'In your calendar'] : c.changed.includes(e) ? ['changed', 'Different from what is in your calendar. Click the button to update it.'] : null;
        if (!state) return;
        const mark = document.createElement('span');
        mark.className = 'psp-ev-cal';
        [mark.textContent, mark.title] = state;
        (row[2] || row[1] || e.link).after(mark);
        row[3] = mark;
      });
      align();
      return c;
    }
    function say(text, ...actions) {
      line.replaceChildren(...(text ? [text] : []), ...actions.flatMap(([label, act]) => {
        const el = document.createElement(typeof act === 'string' ? 'a' : 'button');
        el.textContent = label;
        if (typeof act === 'string') Object.assign(el, { href: act, target: '_blank', rel: 'noopener noreferrer' });
        else { el.type = 'button'; el.className = 'btn btn-default btn-xs'; el.addEventListener('click', act); }
        return [' ', el];
      }));
    }
    const goneText = (gone) => (gone.length ? ` No longer in your list, delete by hand: ${gone.map((x) => `${x.title} (${String(x.start).slice(0, 10)})`).join(', ')}.` : '');
    const forgetGone = (gone) => (gone.length ? [['Done', () => { const all = loadCalendar(); gone.forEach((x) => delete all[x.uid]); store.set(calendarKey(), all); draw(); say(''); }]] : []);

    function download(list) {
      const all = loadCalendar();
      undo = JSON.parse(JSON.stringify(all));
      const file = list.map((e) => ({ ...e, seq: all[e.uid] ? (all[e.uid].seq || 0) + 1 : 0 }));
      downloadText('practiscore-matches.ics', 'text/calendar;charset=utf-8', icsFile(file));
      Object.keys(all).forEach((uid) => { if (!(Date.parse(all[uid].start) > Date.now() - 30 * 864e5)) delete all[uid]; }); // matches of long ago
      file.forEach((e) => { all[e.uid] = { print: eventPrint(e), seq: e.seq, title: e.title, start: `${calDay(e.start).replace(/(\d{4})(\d\d)/, '$1-$2-')}T00:00` }; });
      store.set(calendarKey(), all);
      draw();
      say(`${list.length} ${list.length === 1 ? 'event' : 'events'} in practiscore-matches.ics. Open the file to add ${list.length === 1 ? 'it' : 'them all'}. Google Calendar:`,
        ['choose the file on its import page', 'https://calendar.google.com/calendar/r/settings/export'], ['Not added? Undo', () => { store.set(calendarKey(), undo); draw(); say(''); }]);
    }
    button.addEventListener('click', () => {
      const c = compareCalendar(events, loadCalendar(), listed);
      const todo = [...c.fresh, ...c.changed];
      if (todo.length) { download(todo); return; }
      say(`All ${events.length} are in your calendar.${goneText(c.gone)}`, ...forgetGone(c.gone), ['Download again', () => download(events)]);
    });
    window.addEventListener('storage', (e) => { if (e.key === 'psplus_' + calendarKey()) draw(); }); // clicked in another tab
    const first = draw();
    if (first.gone.length) say(goneText(first.gone).trim(), ...forgetGone(first.gone));
  }
}

// ---------- Recent Events: saved results ----------
function recentEvents(panel) {
  const links = [...panel.querySelectorAll('td a[href]')].filter((a) => a.origin === location.origin && resultsId(a.pathname));
  const score = (e) => (e.dq ? 'DQ' : `${e.rank || '—'} of ${e.of} · ${Number(e.pct || 0).toFixed(1)}%`);

  // One line per Division, in the same place on every row
  function drawRows(h) {
    panel.querySelectorAll('.psp-ev-res').forEach((n) => n.remove());
    const blocks = links.map((link) => {
      const m = h.matches[resultsId(link.pathname)];
      if (!m || !Array.isArray(m.entries) || !m.entries.length) return null;
      const box = document.createElement('span');
      box.className = 'psp-ev-res notranslate';
      m.entries.forEach((e) => {
        const text = document.createElement('span');
        text.textContent = score(e);
        text.title = e.dq ? '' : `Overall ${e.rankAll || '—'} of ${e.ofAll}, ${Number(e.pctAll || 0).toFixed(1)}%`;
        box.append(eventTag(e.div, e.cls), text);
      });
      link.after(box);
      return [link, box];
    }).filter(Boolean);
    if (!blocks.length) return;
    const tags = blocks.flatMap(([, box]) => [...box.querySelectorAll('.psp-ev-tag')]);
    blocks.forEach(([, box]) => { box.style.left = ''; box.style.gridTemplateColumns = ''; });
    const wide = Math.ceil(Math.max(...tags.map((t) => t.getBoundingClientRect().width)));
    blocks.forEach(([, box]) => { box.style.gridTemplateColumns = `${wide}px auto`; });
    const rect = (el) => el.getBoundingClientRect();
    const from = Math.max(...blocks.map(([a]) => rect(a).right));
    const to = Math.min(...blocks.map(([a]) => rect(a.closest('td')).right)) - 8;
    const free = to - from - Math.max(...blocks.map(([, box]) => rect(box).width));
    if (free < 16) return; // narrow: right after the name
    const at = blocks.map(([, box]) => rect(box).left);
    blocks.forEach(([, box], i) => { box.style.left = `${from + free / 2 - at[i]}px`; });
  }

  // ---------- The list below the table ----------
  const host = document.createElement('div');
  host.id = 'psplus-history';
  host.className = 'notranslate';
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `<style>${UI_BASE_CSS}
    .panel{padding:0}summary{cursor:pointer;padding:8px 12px;font-weight:600}.in{padding:0 12px 10px}
    .scroll{overflow-x:auto;max-height:420px;overflow-y:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums}
    th,td{padding:3px 10px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap}th{color:var(--muted);font-weight:600;position:sticky;top:0;background:#fff}
    .l{text-align:left}td a{color:var(--brand);text-decoration:none}td a:hover{text-decoration:underline}
    .x{border:0;background:none;color:var(--muted);cursor:pointer;padding:0 6px;min-height:24px}.x:hover{color:var(--down)}
    .acts{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:8px}.danger{color:var(--down)}
    .legend{display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--muted);font-size:12px}.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}
    svg text{font-size:11px;fill:var(--muted)}</style>
    <details class="panel"><summary id="sum"></summary><div class="in"><div id="chart"></div><div id="list"></div>
      <div class="acts"><label><input type="checkbox" id="on"> Save my results</label>
        <label title="Other names you register with, comma separated. Then open those matches again.">Also me <input type="text" id="also" placeholder="e.g. Nate Example" autocomplete="off" spellcheck="false"></label>
        <button type="button" class="btn" id="csv">Export CSV</button><button type="button" class="btn" id="backup">Backup</button>
        <button type="button" class="btn" id="restore">Restore</button><button type="button" class="btn" id="wipe">Delete all</button><span id="msg" role="status"></span></div>
      <p class="note">Open a match once and your own result is saved here. It stays in this browser and is never sent anywhere. % is against the Division winner of that day.</p>
      <input type="file" id="file" accept=".json,application/json" hidden></div></details>`;
  const $ = (id) => ui.getElementById(id);
  (panel.querySelector('.panel-body') || panel).append(host);

  function chart(list) { // Division % over time, one line per Division
    const lines = new Map();
    list.slice().reverse().forEach(([, m]) => m.entries.forEach((e) => {
      const t = Date.parse(m.date);
      if (e.dq || !(e.pct > 0) || Number.isNaN(t)) return;
      if (!lines.has(e.div)) lines.set(e.div, []);
      lines.get(e.div).push({ t, v: Number(e.pct), tip: `${m.date} ${m.name}: ${e.div} ${score(e)}` });
    }));
    const all = [...lines.values()].flat();
    if (new Set(all.map((p) => p.t)).size < 2) return '';
    const W = 640, H = 170, L = 30, R = 10, T = 10, B = 22;
    const [a, b] = [Math.min(...all.map((p) => p.t)), Math.max(...all.map((p) => p.t))];
    const x = (t) => L + 8 + ((t - a) / (b - a)) * (W - L - R - 16);
    const y = (v) => T + (1 - Math.min(100, v) / 100) * (H - T - B);
    const day = (t) => new Date(t).toISOString().slice(0, 10);
    const grid = [0, 50, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    const color = (div) => { eventTag(div, ''); return eventColors.get(div); };
    const draw = [...lines].map(([div, ps]) => `<polyline points="${ps.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="${color(div)}" stroke-width="2"/>` +
      ps.map((p) => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color(div)}" stroke="#fff"><title>${esc(p.tip)}</title></circle>`).join('')).join('');
    return `<div class="legend">${[...lines.keys()].map((d) => `<span><i style="background:${color(d)}"></i>${esc(d || 'No division')}</span>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px" role="img" aria-label="Division % per match over time">${grid}<text x="${L}" y="${H - 6}">${day(a)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${day(b)}</text>${draw}</svg>`;
  }

  let sure = false;
  function draw() {
    const h = loadHistory();
    const list = historyList(h);
    drawRows(h);
    $('sum').textContent = list.length ? `My results · ${list.length} saved` : 'My results · open a match once and it is saved here';
    $('on').checked = h.on;
    if (ui.activeElement !== $('also')) $('also').value = h.also;
    ['csv', 'backup', 'wipe'].forEach((id) => { $(id).disabled = !list.length; });
    $('wipe').textContent = sure ? 'Really delete all?' : 'Delete all';
    $('wipe').classList.toggle('danger', sure);
    $('chart').innerHTML = chart(list);
    $('list').innerHTML = list.length ? `<div class="scroll"><table><thead><tr><th class="l">Date</th><th class="l">Match</th><th class="l">Division</th><th>Place</th><th>%</th><th>Overall</th><th></th></tr></thead><tbody>${
      list.map(([id, m]) => m.entries.map((e, i) => `<tr><td class="l">${i ? '' : esc(m.date)}</td><td class="l">${i ? '' : `<a href="/results/new/${esc(id)}">${esc(m.name)}</a>`}</td><td class="l">${esc([e.div, e.cls].filter(Boolean).join(' · '))}</td>` +
        `<td>${e.dq ? 'DQ' : `${esc(e.rank || '—')} of ${esc(e.of)}`}</td><td>${e.dq ? '' : Number(e.pct || 0).toFixed(1)}</td><td>${e.dq ? '' : `${esc(e.rankAll || '—')} of ${esc(e.ofAll)}`}</td>` +
        `<td>${i ? '' : `<button type="button" class="x" data-del="${esc(id)}" title="Remove this match from the list" aria-label="Remove ${esc(m.name)}">✕</button>`}</td></tr>`).join('')).join('')}</tbody></table></div>` : '';
  }
  const change = (edit) => { const h = loadHistory(); edit(h); saveHistory(h); draw(); };
  const say = (text) => { $('msg').textContent = text; };

  $('on').addEventListener('change', (e) => change((h) => { h.on = e.target.checked; }));
  $('also').addEventListener('change', (e) => change((h) => { h.also = e.target.value.trim(); }));
  $('csv').addEventListener('click', () => downloadText('my-practiscore-results.csv', 'text/csv;charset=utf-8', '\ufeff' + historyCsv(loadHistory())));
  $('backup').addEventListener('click', () => downloadText('practiscore-plus-backup.json', 'application/json', JSON.stringify({ app: 'practiscore-plus', matches: loadHistory().matches }, null, 1)));
  $('restore').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const good = Object.entries((data && data.app === 'practiscore-plus' && data.matches) || {}).filter(([id, m]) => /^[0-9a-f-]{36}$/.test(id) && m && Array.isArray(m.entries));
      if (!good.length) throw new Error('empty');
      change((h) => { good.forEach(([id, m]) => { if (!h.matches[id]) h.matches[id] = m; }); }); // what is saved here wins
      say(`${good.length} matches read.`);
    } catch (e) { say('This is not a PractiScore Plus backup.'); }
  });
  $('wipe').addEventListener('click', () => {
    if (!sure) { sure = true; draw(); setTimeout(() => { sure = false; draw(); }, 5000); return; }
    sure = false;
    change((h) => { h.matches = {}; });
    say('Deleted.');
  });
  $('list').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) change((h) => { delete h.matches[b.dataset.del]; }); });
  window.addEventListener('storage', (e) => { if (e.key === 'psplus_' + historyKey()) draw(); }); // a match opened in another tab
  window.addEventListener('pageshow', (e) => { if (e.persisted) draw(); });
  window.addEventListener('resize', debounce(() => drawRows(loadHistory()), 100));
  draw();
}

// ---------- Entry: one script, one module per kind of page ----------
if (window.top === window.self && !window.__psPlus) {
  window.__psPlus = true;
  if (/^\/results\//i.test(location.pathname)) resultsModule();
  else if (/^\/dashboard(\/home)?\/?$/i.test(location.pathname)) dashboardModule();
  else if (/^\/[^/]+\/(squadding|shooter\/[^/]+)\/?$/i.test(location.pathname)) squadModule();
}

})();
