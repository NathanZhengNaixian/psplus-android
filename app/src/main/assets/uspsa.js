// Reads "Division: Class" lines from the USPSA page that is open, nothing else. The app keeps only
// Divisions and Classes it knows, and the first line of each Division.
(() => {
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const out = [];
  // "Carry Optics  Class: B  Pct: 70.0", in a table or as text
  document.body.innerText.split('\n').forEach((line) => {
    const m = clean(line).match(/^(\D[^:]{1,30}?)\s*[-–|:]?\s*class\s*:?\s*(GM|M|A|B|C|D|U)\b/i);
    if (m) out.push(`${m[1]}: ${m[2]}`);
  });
  // A table with the heading "Class"
  document.querySelectorAll('table').forEach((table) => {
    let col = -1;
    [...table.rows].forEach((row) => {
      const cells = [...row.cells].map((c) => clean(c.innerText));
      const head = cells.findIndex((c) => /^(current )?class$/i.test(c));
      if (head > 0) col = head;
      else if (col > 0 && /^(GM|M|A|B|C|D|U)$/i.test(cells[col] || '')) out.push(`${cells[0]}: ${cells[col]}`);
    });
  });
  return out.join('\n');
})();
