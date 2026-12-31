// @version      1.0.2
// Raise it with every change: phones only download a higher version.
// Phone layout for the PractiScore pages, only used by the app. The site (redesigned in December 2026) fits a phone,
// but nested boxes waste the width and the Dashboard's table squeezes the match names.
(() => {
  if (window.top !== window.self) return;

  // Every page: the site nests its gutters and the padding of its boxes
  const GUTTERS = `
    #psMainContainer{padding-left:8px;padding-right:8px}
    #psMainContainer .card-header{padding-left:10px;padding-right:10px}
    #psMainContainer .card-body{padding:12px 10px}
  `;

  const DASHBOARD = `
    .card td:first-child{overflow-wrap:anywhere}
    .card td:first-child>a:has(+.psp-ev-tag),.card td:first-child>a:has(+.psp-ev-squad),.card td:first-child>a:has(+.psp-ev-res){display:block;margin-bottom:4px}
    .card .psp-ev-tag,.card .psp-ev-res{margin-left:0;left:0!important}
    .card .psp-ev-tag{margin-right:8px}
    .card .psp-ev-res .psp-ev-tag{margin-right:0}
    .card .psp-ev-squad{display:inline-block;margin-left:0;left:0!important;white-space:normal}
    .card .psp-ev-cal{left:0!important}
    .card-header:has(>.psp-ev-ics){display:flex;flex-wrap:wrap;align-items:center;gap:0 8px}
    .card .psp-ev-ics{order:1;flex:1 0 100%;float:none!important;display:block;margin:8px 0 2px;padding:8px 14px;font-size:14px;line-height:20px}
    .card .psp-ev-msg .btn{padding:6px 12px;font-size:13px}
    #matchesTable tr>:last-child{white-space:nowrap;text-align:right}
    /* Upcoming Events: one card per event, so Approved, $ and Squad need no sideways scrolling */
    .psm-cards,.psm-cards>tbody{display:block}
    .psm-cards>thead,.psm-cards td.psm-none{display:none}
    .psm-cards>tbody>tr{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;padding:10px 4px;border-top:1px solid var(--bs-border-color,#ddd)}
    .psm-cards>tbody>tr:first-child{border-top:0}
    .psm-cards>tbody>tr>td{display:block;width:auto;padding:0!important;border:0!important;background:none!important;box-shadow:none!important}
    .psm-cards>tbody>tr>td:first-child{flex:1 0 100%;min-width:0!important}
    .psm-cards td[data-psm]::before{content:attr(data-psm) " ";font-size:13px;color:var(--bs-secondary-color,#6b7280)}
  `;

  // The labels come from the site's own header row. No cell is moved: the userscript reads them.
  function eventCards() {
    document.querySelectorAll('.card table').forEach((table) => {
      const [head, ...rows] = table.rows;
      const names = head ? [...head.cells].map((c) => (c.firstChild ? c.firstChild.textContent.trim() : '')) : [];
      if (!names.includes('Approved') || rows.some((r) => r.cells.length !== names.length)) return;
      table.classList.add('psm-cards');
      rows.forEach((r) => [...r.cells].forEach((c, i) => {
        if (i >= names.indexOf('Approved')) c.dataset.psm = names[i];
        c.classList.toggle('psm-none', !c.children.length && !c.textContent.trim());
      }));
    });
  }

  // Stage heat map: names wrap instead of being cut off, four Stages fit next to them, and the box
  // is low enough to leave room for scrolling the page itself.
  const HEAT_MAP = `
    .heat .nm{min-width:112px;max-width:112px}
    .nmb{white-space:normal;line-height:1.2;overflow-wrap:anywhere}
    .hscroll{max-height:55vh}
  `;
  // Personal trend, "Time or points?": in IDPA the long last heading pushed its column off the screen.
  const TREND = `
    #gap th{white-space:normal;vertical-align:bottom}
  `;

  // Two equal columns, or one on a very narrow screen
  const SQUADDING = `
    .ps-squad-grid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(165px,1fr))!important;gap:8px!important}
    .ps-squad-grid>.squadBox{width:auto!important;min-width:0;margin:0!important;overflow-wrap:anywhere}
  `;
  const SQUAD_PANEL = `
    /* Division and Class: one row each that scrolls sideways, like on the results page */
    .row{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-12px;padding:3px 12px 3px 0;margin-top:4px}
    .row .lab,.row .chip{flex:none}
    /* Both mix columns fit */
    th,td{padding-left:4px;padding-right:4px}
    th{white-space:normal}
    td:first-child,th:first-child{padding:0}
    .stack{min-width:50px}
  `;
  const onPhone = (css) => {
    const style = document.createElement('style');
    style.textContent = `@media (max-width:767px){${css}}`;
    return style;
  };
  // The userscript's panels are open shadow roots, which page CSS cannot reach: add a style inside.
  function stylePanel(id, css) {
    const add = () => {
      const host = document.getElementById(id);
      if (!host || !host.shadowRoot) return false;
      host.shadowRoot.append(onPhone(css));
      return true;
    };
    if (!add()) new MutationObserver((_, o) => { if (add()) o.disconnect(); }).observe(document.body, { childList: true, subtree: true });
  }

  const PAGES = [
    [/^\/dashboard(\/|$)/i, DASHBOARD, eventCards],
    [/^\/results\//i, '', () => stylePanel('psplus', HEAT_MAP + TREND)],
    [/^\/[^/]+\/squadding\/?$/i, SQUADDING, () => stylePanel('psplus-squad', SQUAD_PANEL)],
    [/^\/[^/]+\/shooter\//i, '', () => stylePanel('psplus-squad', SQUAD_PANEL)],
  ];
  const page = PAGES.find(([path]) => path.test(location.pathname));
  if (!page) return;
  const [, css, ready] = page;

  const start = () => {
    document.head.append(onPhone(GUTTERS + css));
    if (ready) ready();
  };
  // At document start the page is still empty. This runs before the userscript.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
