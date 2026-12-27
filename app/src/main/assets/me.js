// For the app's own page "Me": your name, USPSA number and Class, from what the userscript saved in this
// WebView. Read only. Runs when the page is opened; null when the site is not loaded.
(() => {
  try {
    const get = (key) => JSON.parse(localStorage.getItem('psplus_' + key));
    const name = String(get('account') || '');
    // The same key as personKey() in the userscript: one list of results per account
    const person = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
    const mine = Object.values((get('history:' + person) || {}).matches || {})
      .filter((m) => m && /^(uspsa_p|scsa?)$/.test(m.type) && Array.isArray(m.entries)) // other sports have their own numbers
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .flatMap((m) => m.entries.map((e) => ({ ...e, type: m.type })));
    const numbered = mine.find((e) => /\d{3}/.test(e.mem || ''));
    const classes = new Map(); // the newest Class in every Division
    mine.forEach((e) => { if (e.type === 'uspsa_p' && e.div && e.cls && !classes.has(e.div)) classes.set(e.div, e.cls); });
    return { name, uspsa: numbered ? numbered.mem : '', classes: [...classes].map(([div, cls]) => `${div}: ${cls}`).join('\n') };
  } catch (e) {
    return null;
  }
})();
