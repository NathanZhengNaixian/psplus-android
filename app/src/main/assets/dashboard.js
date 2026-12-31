// Reads your Dashboard: who is signed in, the matches with results (Recent Events) and those you are registered for
// (Upcoming Events). A function of the document, because the Results page also uses it on a page it fetched.
// A match gets its row in Recent Events when its results are posted. Private links are not returned.
(doc) => {
  const text = (el) => (el ? el.textContent : '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const date = (row) => [...row.cells].map(text).find((cell) => /^20\d\d-\d\d-\d\d$/.test(cell)) || '';
  const title = text(doc.querySelector('title')).match(/^([^|]+?)\s*\|\s*Dashboard\s*\|\s*PractiScore$/i);
  if (!title) return { page: doc.querySelector('input[type="password"]') ? 'login' : 'other' };
  const rows = [...doc.querySelectorAll('tr')].map((row) => {
    const links = [...row.querySelectorAll('td a[href]')];
    const find = (path) => {
      const a = links.find((link) => path.test(link.getAttribute('href')));
      return a && { name: text(a), date: date(row), id: a.getAttribute('href').match(path)[1].toLowerCase() };
    };
    return {
      recent: find(/^(?:https:\/\/(?:www\.)?practiscore\.com)?\/results\/(?:new\/)?([0-9a-f]{8}-[0-9a-f-]{27}|\d+)\/?(?:[?#].*)?$/i),
      upcoming: find(/^(?:https:\/\/(?:www\.)?practiscore\.com)?\/([^/]+)\/shooter\//i),
    };
  });
  // Written by the userscript when you look at your Dashboard
  const squads = () => { try { return JSON.parse(localStorage.getItem('psplus_lastSquads')) || []; } catch (e) { return []; } };
  return {
    page: 'dashboard',
    account: title[1],
    recent: rows.map((r) => r.recent).filter((m) => m && m.name && m.date),
    upcoming: rows.map((r) => r.upcoming).filter((m) => m && m.name && m.date).map(({ name, date: day }) => ({ name, date: day })),
    lastSquads: squads(),
  };
}
