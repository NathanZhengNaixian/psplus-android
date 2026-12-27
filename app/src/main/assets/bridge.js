// Runs before the userscript. A WebView cannot save blob: downloads by itself, so
// the calendar, CSV, backup and picture buttons hand their file to the app instead.
(() => {
  if (window.top !== window.self || window.__psPlusBridge) return;
  window.__psPlusBridge = true;
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[download][href^="blob:"]') : null;
    if (!a || !window.psPlusNative) return;
    e.preventDefault();
    const name = a.download;
    fetch(a.href).then((r) => r.blob()).then((blob) => {
      // Base64 keeps every byte: pictures, and the BOM that Excel needs
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result.slice(reader.result.indexOf(',') + 1);
        window.psPlusNative.postMessage(JSON.stringify({ name, type: blob.type, base64 }));
      };
      reader.readAsDataURL(blob);
    });
  }, true);
})();
