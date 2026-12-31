// The registration form of a USPSA match: shows your USPSA number with a button that fills it in, and picks
// your Class when you choose a Division. It never changes another field and never sends the form.
// The app calls this function with { number, classes: { Division: Class } } from its page "Me".
((me) => {
  const first = document.querySelector('input[type="radio"][name="division"]');
  if (!first) return;
  if (first.psaUpdate) { first.psaUpdate(me); return; }

  const radios = (name) => [...first.form.querySelectorAll(`input[type="radio"][name="${name}"]`)];
  const divisions = radios('division');
  const classes = radios('class');
  const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace('pistolcalibercarbine', 'pcc');
  // IPSC and Steel Challenge have Classes of their own. The field names do not tell the sport (a USPSA match can have
  // "uspsa-member-number" or "member-number"), the Divisions do: all from USPSA, and one that IPSC does not have.
  const SHARED = ['open', 'production', 'revolver'];
  const USPSA = [...SHARED, 'limited', 'limited10', 'limitedoptics', 'singlestack', 'carryoptics', 'pcc'];
  const offered = divisions.map((r) => key(r.value));
  if (!offered.every((d) => USPSA.includes(d)) || offered.every((d) => SHARED.includes(d))) return;
  const field = first.form.querySelector('input[name="uspsa-member-number"]') || first.form.querySelector('input[name="member-number"]');

  const line = () => {
    const el = document.createElement('div');
    el.className = 'psa-me notranslate';
    el.style.cssText = 'margin:6px 0;font-size:13px;color:#4b5563';
    return el;
  };

  // ---- USPSA number ----
  const hint = line();
  const text = document.createElement('span');
  const use = document.createElement('button');
  use.type = 'button'; // a plain button would send the form
  use.className = 'btn btn-sm btn-light border';
  use.style.marginLeft = '8px';
  use.textContent = 'Use';
  hint.append(text, use);
  if (field) field.after(hint);
  const showNumber = () => {
    text.textContent = `Your USPSA number: ${me.number}`;
    hint.hidden = !field || !me.number || field.value.trim().toLowerCase() === me.number.toLowerCase();
  };
  use.addEventListener('click', () => {
    field.value = me.number;
    ['input', 'change'].forEach((type) => field.dispatchEvent(new Event(type, { bubbles: true })));
  });
  if (field) field.addEventListener('input', showNumber);

  // ---- Class ----
  const note = line();
  const last = classes[classes.length - 1];
  if (last) (last.closest('label') || last).parentElement.append(note);
  const classOf = (div) => {
    const own = Object.keys(me.classes).find((name) => key(name) === key(div.value));
    const cls = own && me.classes[own];
    return { own, cls, radio: classes.find((r) => r.value === cls || (cls === 'GM' && r.value === 'G')) }; // the form says G for GM
  };
  // Your own choice stays. But after Back, or when the site returns the form, a checked Class that is the one from
  // Me was picked here: it must follow the Division again.
  let picked = classes.find((r) => r.checked) || null;
  const before = divisions.find((r) => r.checked);
  let byHand = !!picked && !(before && classOf(before).radio === picked);
  if (byHand) picked = null;
  function pickClass() {
    note.textContent = '';
    const div = divisions.find((r) => r.checked);
    if (!div || byHand) return;
    const { own, cls, radio } = classOf(div);
    if (picked && picked !== radio) picked.checked = false; // from the Division chosen before
    picked = radio || null;
    if (radio) radio.checked = true;
    note.textContent = radio ? `${cls} in ${own}, from Me in the app. Please check.`
      : cls ? `${cls} in ${own} on Me in the app, but this form does not offer it.` : `No Class for ${div.value} on Me in the app.`;
  }
  divisions.forEach((r) => r.addEventListener('change', pickClass));
  classes.forEach((r) => r.addEventListener('change', () => { byHand = true; note.textContent = ''; }));

  first.psaUpdate = (now) => { me = now; showNumber(); pickClass(); };
  first.psaUpdate(me);
})
