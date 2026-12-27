// Phone layout for the PractiScore Dashboard, only used by the app. The site's tables never
// wrap on small screens, so names and Division tags were cut off or needed sideways scrolling.
(() => {
  if (window.top !== window.self || !/^\/dashboard(\/|$)/i.test(location.pathname)) return;
  const style = document.createElement('style');
  style.textContent = `@media (max-width:767px){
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
  }`;
  // At document start there may be no <html> element yet.
  const add = () => document.head.append(style);
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
})();
