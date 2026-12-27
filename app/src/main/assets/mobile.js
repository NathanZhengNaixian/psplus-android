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

  const PAGES = [
    [/^\/dashboard(\/|$)/i, DASHBOARD, eventCards],
  ];
  const page = PAGES.find(([path]) => path.test(location.pathname));
  if (!page) return;
  const [, css, ready] = page;

  const start = () => {
    const style = document.createElement('style');
    style.textContent = `@media (max-width:767px){${GUTTERS}${css}}`;
    document.head.append(style);
    if (ready) ready();
  };
  // At document start the page is still empty. This runs before the userscript.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
