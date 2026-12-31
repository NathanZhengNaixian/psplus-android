// "My matches" above the search on the Results page: the matches you wait for, then your own with place and %.
// The app calls it with what it read last from your Dashboard and with dashboard.js. Places and % come from what the
// userscript saved when you opened a match. If the reading is old, the Dashboard is read once more in the background.
((app, read) => {
  const place = document.querySelector('#psMainContainer #app');
  if (!place) return; // not the search page: maybe the site's own check, which must stay as it is

  const get = (key) => { try { return JSON.parse(localStorage.getItem(`psplus_${key}`)); } catch (e) { return null; } };
  // The same key as personKey() in the userscript: one list of results per account
  const person = String(get('account') || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
  const saved = (get(`history:${person}`) || {}).matches || {};
  const all = new Map(app.matches.map((m) => [m.id, m]));
  Object.entries(saved).forEach(([id, m]) => { if (!all.has(id) && m && m.name) all.set(id, { id, name: m.name, date: String(m.date) }); });
  const list = [...all.values()].sort((a, b) => b.date.localeCompare(a.date));

  const el = (tag, name, text) => {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (text) node.textContent = text;
    return node;
  };
  const DAY = 86400000;
  const day = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    const year = iso.slice(0, 4) === app.today.slice(0, 4) ? undefined : 'numeric';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year, timeZone: 'UTC' });
  };
  const ago = (iso) => {
    const days = Math.round((Date.parse(app.today) - Date.parse(iso)) / DAY);
    return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  };

  const FEW = 5;
  const old = document.getElementById('psa-matches');
  const open = !!old && old.dataset.all === '1';
  const host = el('div');
  host.id = 'psa-matches';
  host.className = 'notranslate';
  host.dataset.all = open ? '1' : '';
  const ui = host.attachShadow({ mode: 'open' });
  const css = el('style');
  css.textContent = `
    :host{display:block;clear:both;margin:0 0 20px;font:14px/1.4 Roboto,system-ui,sans-serif;color:#1f2937}
    .box{border:1px solid #d6dbe3;border-radius:8px;background:#fff;overflow:hidden}
    h2{margin:0;padding:10px 12px 6px;font-size:16px;font-weight:600}
    .wait{padding:8px 12px;background:#fff8e6;border-top:1px solid #d6dbe3}
    .wait b{display:block;font-size:12px;font-weight:600;color:#854d0e}
    .wait div{display:flex;justify-content:space-between;gap:12px}
    .wait span:first-child{overflow-wrap:anywhere}.wait span:last-child{white-space:nowrap;color:#4b5563}
    a.row{display:block;padding:9px 12px;border-top:1px solid #e5e7eb;color:inherit;text-decoration:none}
    a.row:active{background:#eef2ff}
    .top{display:flex;gap:12px;justify-content:space-between}
    .name{font-weight:600;color:#1d4ed8;overflow-wrap:anywhere}
    .date{flex:none;font-size:13px;color:#4b5563}
    .new{margin-right:6px;padding:1px 6px;border-radius:9px;background:#15803d;color:#fff;font-size:11px;font-weight:600;vertical-align:1px}
    .score{display:grid;grid-template-columns:1fr 76px 60px;gap:8px;font-size:13px;font-variant-numeric:tabular-nums}
    .score span:nth-child(n+2){text-align:right;white-space:nowrap}
    .muted{font-size:13px;color:#4b5563}
    p{margin:0;padding:8px 12px 12px}
    button{width:100%;min-height:44px;border:0;border-top:1px solid #e5e7eb;background:#f8fafc;color:#1d4ed8;font:inherit;font-weight:600}
    a:focus-visible,button:focus-visible{outline:2px solid #1d4ed8;outline-offset:-2px}`;
  const box = el('div', 'box');
  box.append(el('h2', '', 'My matches'));

  if (app.waiting.length) {
    const wait = el('div', 'wait');
    wait.append(el('b', '', 'Waiting for results'));
    app.waiting.forEach((m) => {
      const line = el('div');
      line.append(el('span', '', m.name), el('span', '', ago(m.date)));
      wait.append(line);
    });
    box.append(wait);
  }

  function row(m) {
    const a = el('a', 'row');
    a.href = `/results/new/${encodeURIComponent(m.id)}`;
    const top = el('div', 'top');
    const name = el('span', 'name');
    if (m.isNew) name.append(el('span', 'new', 'New'));
    name.append(m.name);
    top.append(name, el('span', 'date', day(m.date)));
    a.append(top);
    const entries = (saved[m.id] || {}).entries;
    if (Array.isArray(entries) && entries.length) {
      entries.forEach((e) => {
        const score = el('div', 'score');
        score.append(el('span', '', [e.div, e.cls].filter(Boolean).join(' · ')));
        if (e.dq) score.append(el('span', '', 'DQ'), el('span'));
        else score.append(el('span', '', `${e.rank || '—'} of ${e.of}`), el('span', '', `${Number(e.pct || 0).toFixed(1)}%`));
        a.append(score);
      });
    } else {
      a.append(el('div', 'muted', 'Tap to see your place'));
    }
    return a;
  }

  const show = (everything) => {
    box.querySelectorAll('.row,button').forEach((n) => n.remove());
    box.append(...(everything ? list : list.slice(0, FEW)).map(row));
    if (list.length <= FEW) return;
    const more = el('button', '', everything ? 'Show less' : `Show all ${list.length}`);
    more.type = 'button';
    more.addEventListener('click', () => { host.dataset.all = everything ? '' : '1'; show(!everything); });
    box.append(more);
  };
  if (app.signedOut) box.append(el('p', 'muted', 'You are signed out. Sign in on the Dashboard to see new matches here.'));
  else if (!list.length) box.append(el('p', 'muted', app.old ? 'Looking at your Dashboard…' : 'No matches yet. They show up here when their results are posted.'));
  show(open);

  ui.append(css, box);
  if (old) old.replaceWith(host); else place.before(host);

  if (!app.old || !window.psPlusNative) return;
  // The app keeps the answer and calls this file again
  fetch('/dashboard/home', { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : '')).then((html) => {
    const dashboard = read(new DOMParser().parseFromString(html, 'text/html'));
    window.psPlusNative.postMessage(JSON.stringify({ dashboard }));
  }).catch(() => { /* no network: what is shown stays */ });
})
