// Hides the parts of PractiScore Plus that you switched off on the app's page "Me". The userscript itself
// stays as it is. The app calls this function with the list of keys; Features.kt has the same keys.
((hidden) => {
  if (window.top !== window.self || !hidden.length) return;
  const off = new Set(hidden);
  const none = (selectors) => `${selectors}{display:none!important}`;

  // Inside the results panel, an open shadow root that page CSS cannot reach
  const PANEL = {
    rank: none('#tab-rank'),
    heat: none('#tab-heat'),
    // Names in the heat map lead to the trend: no link and no hint without it
    trend: none('#tab-trend') + '.nmb{cursor:default;text-decoration:none!important}' + none('.hint'),
    whatif: none('#tab-whatif'),
    story: none('#body>.say'),
    gap: none('#gap'),
    card: none('#card-open,.card'),
    chips: none('#picks'),
    range: none('#range'),
  };
  const PAGE = {
    // Without the panel nobody could switch its fading off again
    squadPanel: none('#psplus-squad') + '.psp-sq-dim,.psp-sq-full{opacity:1!important}'
      + '.psp-sq-hit{background:none!important}.psp-sq-pick{box-shadow:none!important}' + none('.psp-sq-line .pick'),
    // The tag replaces the site's own text: show that again
    squadTags: none('.psp-sq-tag') + '.psp-sq-orig{display:inline!important}',
    squadLine: none('.psp-sq-line') + '.squadBox>.psp-sq-line+br{display:inline!important}', // mobile.js hides that line break
    events: none('.psp-ev-tag,.psp-ev-squad') + '.psp-ev-res .psp-ev-tag{display:inline-block!important}',
    eventResults: none('.psp-ev-res'),
    calendar: none('.psp-ev-cal,.psp-ev-ics,.psp-ev-msg'),
    history: none('#psplus-history'),
    register: none('.psa-me'), // from the app itself: it does not run register.js then
  };
  const TABS = ['rank', 'heat', 'trend', 'whatif'];
  const css = (rules) => Object.keys(rules).filter((key) => off.has(key)).map((key) => rules[key]).join('\n');
  const styled = (text) => { const style = document.createElement('style'); style.textContent = text; return style; };

  function results() {
    const host = document.getElementById('psplus');
    const ui = host && host.shadowRoot;
    if (!ui) return false;
    const shown = TABS.filter((tab) => !off.has(tab));
    if (off.has('trend')) {
      ui.addEventListener('click', (e) => { if (e.target.closest('[data-id]')) e.stopImmediatePropagation(); }, true);
    }
    ui.append(styled(css(PANEL) + (shown.length ? '' : none('#charts,#toggle'))));
    // The open tab can be one that is switched off: go to the first one that is left
    const leave = () => {
      const open = ui.querySelector('[role="tab"][aria-selected="true"]');
      if (open && off.has(open.dataset.tab)) ui.getElementById(`tab-${shown[0]}`).click();
    };
    if (shown.length && shown.length < TABS.length) {
      leave();
      new MutationObserver(leave).observe(ui.querySelector('.tabs'), { subtree: true, attributeFilter: ['aria-selected'] });
    }
    return true;
  }

  // The panel keeps its filter for the visit. Without the panel nobody could clear it.
  if (off.has('squadPanel')) {
    try {
      Object.keys(sessionStorage).filter((key) => key.startsWith('psplus_sq:')).forEach((key) => sessionStorage.removeItem(key));
    } catch (e) { /* storage is blocked: there is no filter either */ }
  }

  const start = () => {
    document.head.append(styled(css(PAGE)));
    if (!/^\/results\//i.test(location.pathname) || results()) return;
    new MutationObserver((_, o) => { if (results()) o.disconnect(); }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})
