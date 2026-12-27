// Hides the ads on every PractiScore page. MainActivity also blocks the ad networks themselves
// (AD_HOSTS); this removes the sponsor banner, the sponsor background and the empty ad boxes.
(() => {
  if (window.top !== window.self) return;
  const style = document.createElement('style');
  // One rule per ad: an old WebView that does not know :has() then only skips that rule.
  style.textContent = `
    div:has(> div > .text-center > a > img[src*="//practiscore-sponsors."]){display:none!important}
    [style*="//practiscore-sponsors."]{background-image:none!important}
    /* The Settings button floats over the banner; without the banner it needs its own row. */
    [style*="//practiscore-sponsors."]>.col-xs-12[style*="absolute"]{position:relative!important}
    iframe[src*="//pewcentric.com/"],iframe[src*="trustedgunexchange.com/"]{display:none!important}
    #trusted-gun-exchange-container,[id^="div-gpt-ad"]{display:none!important}
  `;
  // As early as possible, so no ad flashes by. At document start there may be no <html> element yet.
  const add = () => {
    if (!document.documentElement) return false;
    document.documentElement.append(style);
    return true;
  };
  if (!add()) new MutationObserver((_, o) => { if (add()) o.disconnect(); }).observe(document, { childList: true });
})();
