// Runs before the userscript. A WebView cannot save blob: downloads by itself, so
// the calendar, CSV and backup buttons hand their file to the app instead.
(() => {
  if (window.top !== window.self || window.__psPlusBridge) return;
  window.__psPlusBridge = true;
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[download][href^="blob:"]') : null;
    if (!a || !window.psPlusNative) return;
    e.preventDefault();
    const name = a.download;
    fetch(a.href).then((r) => r.blob()).then(async (blob) => {
      // text() would drop the BOM that Excel needs, so decode with ignoreBOM
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());
      window.psPlusNative.postMessage(JSON.stringify({ name, type: blob.type, text }));
    });
  }, true);
})();
