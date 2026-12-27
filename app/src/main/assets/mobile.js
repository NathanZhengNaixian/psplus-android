// @version      1.0.1
// Raise it with every change: phones only download a higher version.
// Phone layout for the PractiScore pages, only used by the app. The site's tables never wrap on
// small screens and nested boxes waste the width, so names and tags were cut off.
(() => {
  if (window.top !== window.self) return;

  // Every page: the site nests up to three 15px gutters; keep one of 8px.
  const GUTTERS = `
    #psMainContainer{padding-left:8px;padding-right:8px}
    #psMainContainer>.row,#psMainContainer>.main>.row{margin-left:-8px;margin-right:-8px}
    #psMainContainer>.row>[class*="col-"],#psMainContainer>.main>.row>[class*="col-"]{padding-left:8px;padding-right:8px}
  `;

  const DASHBOARD = `
    .tab-pane>.col-xs-12{padding-left:0;padding-right:0}
    .panel .panel-body{padding:12px 6px}
    .panel .table>thead>tr>th,.panel .table>tbody>tr>td{padding-left:6px;padding-right:6px}
    .panel .table>tbody>tr>td:first-child{white-space:normal!important;min-width:46vw;overflow-wrap:anywhere}
    .panel td:first-child>a:has(+.psp-ev-tag),.panel td:first-child>a:has(+.psp-ev-squad),.panel td:first-child>a:has(+.psp-ev-res){display:block;margin-bottom:4px}
    .panel .psp-ev-tag,.panel .psp-ev-res{margin-left:0;left:0!important}
    .panel .psp-ev-tag{margin-right:8px}
    .panel .psp-ev-res .psp-ev-tag{margin-right:0}
    .panel .psp-ev-squad{display:inline-block;margin-left:0;left:0!important;white-space:normal}
    .panel .psp-ev-cal{left:0!important}
    .panel .psp-ev-ics{float:none!important;display:block;margin:10px 0 2px;padding:8px 14px;font-size:14px;line-height:20px}
    .panel .psp-ev-msg .btn{padding:6px 12px;font-size:13px}
    /* Upcoming Events: one card per event, so Approved, $ and Squad need no sideways scrolling */
    .psm-cards,.psm-cards>tbody{display:block}
    .psm-cards>tbody>tr{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;padding:10px 8px;border-top:1px solid #ddd}
    .psm-cards>tbody>tr:first-child,.psm-cards td.psm-none{display:none}
    .psm-cards>tbody>tr:nth-child(2){border-top:0}
    .psm-cards>tbody>tr>td{display:block;padding:0!important;border:0!important}
    .psm-cards>tbody>tr>td:first-child{flex:1 0 100%;min-width:0!important}
    .psm-cards td[data-psm]::before{content:attr(data-psm) " ";font-size:13px;color:#6b7280}
  `;

  // The labels come from the site's own header row. No cell is moved: the userscript reads them.
  function eventCards() {
    document.querySelectorAll('.panel table').forEach((table) => {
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

  // NAV: the site's fixed top bar is 50.8px high; 50 leaves no gap below it.
  const NAV = 50;
  const RESULTS = `
    #resultPanel{padding:8px}
    /* Less above the PS+ panel. The table scrolls by finger, so the site's scroll bar is not needed. */
    #selectionHolder{padding:6px;margin-bottom:6px}
    #selectionHolder+.col-xs-12{padding:0}
    #selectionHolder+.col-xs-12>.text-right,#selectionHolder+.col-xs-12>:not(.help-block){display:none}
    #selectionHolder+.col-xs-12>.help-block{padding:0 4px;margin:0;font-size:12px;line-height:1.5}
    #mainResultsDiv{margin-left:-8px;margin-right:-8px}
    #mainResultsTable_wrapper>.row{margin:0}
    #mainResultsTable_wrapper>.row>[class*="col-"]{padding:0}
    #mainResultsTable_wrapper>.row:first-child>.col-xs-9{width:100%;padding:0 8px}
    #mainResultsTable_filter label{display:flex;align-items:center;gap:8px;margin:4px 0}
    #mainResultsTable_filter input{flex:1;margin:0}
    /* Narrower names. DataTables copies this width to its fixed column. */
    .DTFC_ScrollWrapper tr>:first-child{min-width:150px;max-width:150px;white-space:normal;overflow-wrap:anywhere}
    .DTFC_ScrollWrapper th{padding-right:5px!important}
    .DTFC_LeftBodyLiner{width:100%!important}
    /* Both header parts stay below the top bar while the page scrolls */
    .dataTables_scrollHead,.DTFC_LeftHeadWrapper{position:sticky!important;top:${NAV}px!important;z-index:3;background:#fff}
    .DTFC_LeftWrapper{height:100%!important}
    .DTFC_LeftHeadWrapper{z-index:4}
  `;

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

  const SQUADDING = `
    /* Less above the PS+ panel */
    .panel-heading h2{font-size:22px}
    .panel-heading h2>.pull-right{float:none!important;display:block;font-size:15px;line-height:1.3}
    .panel-heading h2 small{font-size:inherit;line-height:inherit}
    .panel>.panel-body{padding:8px}
    .panel>.panel-body>li{list-style:none;font-size:13px}
    .panel-body .panel-heading{padding:4px 0}
    .panel>.panel-body>.psm-none{display:none}
    /* Two equal columns, or one on a very narrow screen, with a line above every squad */
    .squadding{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:0 4px}
    .squadding>.squadBox{width:auto;min-width:0;padding:8px 4px 12px;border-top:1px solid #d6dbe3;overflow-wrap:anywhere}
    .squadBox>.psp-sq-line+br{display:none}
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
  // "Hover over names to see their Division": there is no hover on a phone, and PS+ shows both.
  function squadPage() {
    document.querySelectorAll('.panel-body>.alert-info').forEach((el) => {
      if (/^\W*hover over names/i.test(el.textContent)) el.classList.add('psm-none');
    });
    document.querySelectorAll('.panel-body>li').forEach((el) => { // an empty bullet above the print links
      if (!el.children.length && !el.textContent.trim()) el.classList.add('psm-none');
    });
    stylePanel('psplus-squad', SQUAD_PANEL);
  }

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
    [/^\/results\//i, RESULTS, () => stylePanel('psplus', HEAT_MAP + TREND)],
    [/^\/[^/]+\/squadding\/?$/i, SQUADDING, squadPage],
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
