// Aleya's Oven: recipes, invoices, costing, reservations. Data lives in Supabase.
const SUPABASE_URL = 'https://exhgiszhvpgtgnrulzlq.supabase.co';
const SUPABASE_KEY = 'sb_publishable_V35qx0kLcv4R0KE4nqk7kQ_mTjRNf9F'; // publishable key, safe in the browser
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ---------- helpers ----------
const UNITS = { g:['w',1], kg:['w',1000], ml:['v',1], l:['v',1000], tsp:['v',5], tbsp:['v',15], cup:['v',240], pcs:['c',1], dozen:['c',12] };
const BASE = { w:'g', v:'ml', c:'pcs' };
const rm = n => 'RM ' + (Number(n) || 0).toFixed(2);
const num = v => Number(v) || 0;
// today's date (YYYY-MM-DD) in the phone's own time zone; toISOString() alone gives the UTC date, which is yesterday in Malaysia before 8am
const todayLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  if (attrs.type === 'number') e.inputMode = 'decimal'; // big number keys on phones
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(kid));
  return e;
}
// a short message at the bottom; `undo` adds a button that takes the change back
function toast(msg, undo) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, h('span', {}, msg), undo ? h('button', { onclick: () => { t.remove(); undo(); } }, 'Undo') : null);
  document.body.append(t); setTimeout(() => { t.classList.add('closing'); setTimeout(() => t.remove(), 200); }, undo ? 7000 : 3500);
}
const ICONS = {
  orders: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  bake: '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9h17M7.5 6.5h.01M11 6.5h.01"/><rect x="7" y="12" width="10" height="5" rx="1.5"/>',
  recipes: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5Z"/><path d="M12 6.5v13"/>',
  products: '<path d="M8 4h8M7.5 7h9M8 4v3M16 4v3"/><path d="M7.5 7C6 8 5.5 9 5.5 10.5V17a3 3 0 0 0 3 3h7a3 3 0 0 0 3-3v-6.5C18.5 9 18 8 16.5 7"/><path d="M5.5 12.5h13"/>',
  supplies: '<path d="M6 3.5h12v17l-2.4-1.5-1.8 1.5-1.8-1.5-1.8 1.5L8.4 19 6 20.5v-17Z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  settings: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>',
};
function icon(name) { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`; return t.content.firstChild; }
// one tap to choose between a few options; reads like an input: el.value
function segmented(label, options, value, onchange) {
  const name = 's' + Math.random().toString(36).slice(2, 9);
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, options.map(([v, text]) => h('label', {}, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange?.() }), h('span', {}, text))));
  Object.defineProperty(el, 'value', { get: () => el.querySelector('input:checked').value });
  return el;
}
// − 2 + with a number that can also be typed
function stepper(label, value, onchange) {
  const n = h('input', { type: 'number', min: 0, step: 1, value, 'aria-label': label, oninput: () => onchange(), onfocus: () => n.select() }); n.inputMode = 'numeric';
  const add = by => { n.value = Math.max(0, (parseInt(n.value) || 0) + by); onchange(); };
  const el = h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': `One less ${label}`, onclick: () => add(-1) }, '−'), n, h('button', { type: 'button', 'aria-label': `One more ${label}`, onclick: () => add(1) }, '+'));
  Object.defineProperty(el, 'value', { get: () => Math.max(0, parseInt(n.value) || 0) });
  return el;
}
const pageHead = (title, addLabel, add) => h('div', { class: 'pagehead' }, h('h2', {}, title), addLabel ? h('button', { class: 'add', onclick: add }, addLabel) : null);
const emptyState = (name, title, text) => h('div', { class: 'empty' }, h('span', {}, icon(name)), h('b', {}, title), h('p', { class: 'muted' }, text));
const addDays = (d, n) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
// "Today, 31 Dec", "Tomorrow, 1 Jan", "Sat, 2 Jan"
function dayName(d) {
  const today = todayLocal(), date = new Date(d + 'T00:00'), dm = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(Math.abs(date - new Date(today + 'T00:00')) > 300 * 864e5 ? { year: 'numeric' } : {}) });
  return `${d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : date.toLocaleDateString('en-GB', { weekday: 'short' })}, ${dm}`;
}
function unitSelect(sel) { return h('select', {}, Object.keys(UNITS).map(u => h('option', { value: u, selected: u === sel }, u))); }
// quantity in unit -> amount in the ingredient's base unit; null when units don't match
function toBase(q, unit, baseUnit) {
  const u = UNITS[unit]; if (!u || BASE[u[0]] !== baseUnit) return null;
  return q * u[1];
}
function guessBase(unit) { return BASE[(UNITS[unit] || ['c'])[0]]; }
const $app = document.getElementById('app');
let ingredientsCache = [];

// a form or question that slides up from the bottom on phones
function openSheet(title, kids, onClose) {
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 }, h('h2', {}, title), kids);
  document.querySelector('.toast')?.remove(); // an old message would cover the form
  const bg = h('div', { class: 'modal-bg' }, box), before = document.activeElement;
  const close = () => {
    if (bg.classList.contains('closing')) return;
    bg.classList.add('closing'); setTimeout(() => bg.remove(), 200); // time for the slide-down
    if (before?.isConnected) before.focus({ preventScroll: true });
    onClose?.();
  };
  bg.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.body.append(bg);
  box.focus({ preventScroll: true });
  // tie each label to the field right after it, so screen readers and tapping the label both work
  bg.querySelectorAll('label').forEach(l => { const f = l.nextElementSibling; if (f && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) { f.id ||= 'f' + Math.random().toString(36).slice(2, 9); l.htmlFor = f.id; } });
  return { bg, close };
}
function modal(title, body, onSave, saveLabel = 'Save', above) {
  let sheet;
  const save = h('button', { onclick: async () => {
    save.disabled = true; save.textContent = 'Saving…'; save.classList.remove('shake');
    let ok = false;
    try { const next = await onSave(); ok = next !== false; if (ok) { sheet.close(); if (typeof next === 'function') next(); else if (!document.querySelector('.toast')) toast('Saved'); } } catch (e) { toast(friendlyError(e)); }
    if (!ok) { void save.offsetWidth; save.classList.add('shake'); }
    save.disabled = false; save.textContent = saveLabel;
  } }, saveLabel);
  sheet = openSheet(title, [body, h('div', { class: 'foot' }, above, h('button', { class: 'ghost', onclick: () => sheet.close() }, 'Cancel'), save)]);
  return sheet.close;
}
// ask before doing something that can't be undone; resolves true only when the action button is tapped
function ask(title, text, yes, danger = true) {
  return new Promise(resolve => {
    let answer = false;
    const sheet = openSheet(title, [h('p', {}, text), h('div', { class: 'foot' },
      h('button', { class: 'ghost', onclick: () => sheet.close() }, 'Cancel'), h('button', { class: danger ? 'danger' : '', onclick: () => { answer = true; sheet.close(); } }, yes))], () => resolve(answer));
  });
}
function friendlyError(e) {
  const m = String(e?.message || e || '');
  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(m)) return 'No internet connection. Check your signal and try again.';
  if (/jwt|not authenticated|log in again/i.test(m)) return 'Your login ran out. Please log out and log in again.';
  return 'Something went wrong: ' + m;
}
async function q(promise) { const { data, error } = await promise; if (error) { toast(friendlyError(error)); throw error; } return data; }
function offlineBanner() {
  const bar = h('div', { class: 'offline', role: 'alert' }, 'You are offline. Changes will not save until the internet is back.');
  const sync = () => { bar.style.display = navigator.onLine ? 'none' : ''; };
  window.addEventListener('online', sync); window.addEventListener('offline', sync); sync();
  document.body.prepend(bar);
}
async function loadIngredients() { ingredientsCache = await q(sb.from('ingredients').select('*').order('name')); return ingredientsCache; }

// ---------- matching names to ingredients already saved ----------
// The same item is written many ways: "Butter (salted)", "Salted butter 250gm", "Pecan Nut" / "Pecan nuts", "Tepung jagung" / "Corn starch".
const SAME_WORDS = [['kuning telur', 'egg yolk'], ['tepung gandum', 'wheat flour'], ['tepung jagung', 'corn starch'], ['tepung kastard', 'custard powder'], ['susu tepung', 'milk powder'],
  ['gula kastor', 'caster sugar'], ['gula perang', 'brown sugar'], ['gula aising', 'icing sugar'], ['cornstarch', 'corn starch'], ['cornflour', 'corn starch'], ['corn flour', 'corn starch'],
  ['castor', 'caster'], ['telur', 'egg'], ['mentega', 'butter'], ['garam', 'salt'], ['koko', 'cocoa']];
function nameWords(name) {
  let n = ' ' + name.toLowerCase().replace(/\b\d+([.,]\d+)?\s?(kg|gm?|gram|grams|ml|l|litre|liter|pcs|cm)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  for (const [a, b] of SAME_WORDS) n = n.replaceAll(` ${a} `, ` ${b} `);
  return [...new Set(n.trim().split(' ').filter(Boolean).map(w => w.length > 3 ? w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1') : w))].sort();
}
// 1 = same words, 0.5 and up = probably the same thing, 0 = different
function nameLikeness(a, b) {
  const x = nameWords(a), y = nameWords(b); if (!x.length || !y.length) return 0;
  const both = x.filter(w => y.includes(w)).length;
  if (both < 2 && x.length !== y.length) return 0; // one shared word is not enough: "Egg" is not "Egg whisk"
  const inside = both === Math.min(x.length, y.length) && both >= 2; // "Cream cheese" inside "Tatura cream cheese"
  const score = both / (x.length + y.length - both);
  return score >= 0.5 || inside ? Math.max(score, 0.5) : 0;
}
let invoiceNames = new Map(); // how past invoices wrote a name -> the ingredient it was saved under
async function loadInvoiceNames() {
  const rows = await q(sb.from('invoice_items').select('description, ingredient_id'));
  invoiceNames = new Map(rows.filter(r => r.ingredient_id && r.description).map(r => [r.description.trim().toLowerCase(), r.ingredient_id]));
}
// { ing, sure } for the best saved ingredient, or null when nothing looks like it
function findIngredient(name) {
  const n = (name || '').trim().toLowerCase(); if (!n) return null;
  const same = ingredientsCache.find(i => i.name.toLowerCase() === n) || ingredientsCache.find(i => i.id === invoiceNames.get(n));
  if (same) return { ing: same, sure: true };
  const uses = i => (num(i.cost_per_base) ? 1 : 0);
  const best = ingredientsCache.map(ing => ({ ing, score: nameLikeness(n, ing.name) })).filter(x => x.score).sort((a, b) => b.score - a.score || uses(b.ing) - uses(a.ing))[0];
  return best ? { ing: best.ing, sure: best.score === 1 } : null;
}
// the ingredient a form line points to; creates it only when the line really is a new one
async function ingredientFor(v) {
  const n = v.name.toLowerCase();
  let ing = ingredientsCache.find(i => i.id === v.ingredient_id) || ingredientsCache.find(i => i.name.toLowerCase() === n);
  if (!ing) {
    ing = (await q(sb.from('ingredients').insert({ name: v.name, base_unit: guessBase(v.unit) }).select()))[0];
    ingredientsCache.push(ing);
  }
  return ing;
}
const newestLine = lines => lines.filter(l => l.invoices?.invoice_date).sort((a, b) => b.invoices.invoice_date.localeCompare(a.invoices.invoice_date))[0];
// make every recipe and invoice that uses `drop` use `keep`, then remove `drop`
async function mergeIngredients(keep, drop) {
  const used = await q(sb.from('recipe_ingredients').select('unit').eq('ingredient_id', drop.id));
  if (used.some(l => toBase(1, l.unit, keep.base_unit) == null)) { toast(`Can't merge: a recipe measures ${drop.name} in ${used[0].unit}, but ${keep.name} is priced per ${keep.base_unit}.`); return false; }
  const inv = await q(sb.from('invoice_items').select('ingredient_id, quantity, unit, line_total, invoices(invoice_date)').in('ingredient_id', [keep.id, drop.id]));
  await q(sb.from('recipe_ingredients').update({ ingredient_id: keep.id }).eq('ingredient_id', drop.id));
  await q(sb.from('invoice_items').update({ ingredient_id: keep.id }).eq('ingredient_id', drop.id));
  // keep the price from whichever has the newer invoice
  const k = newestLine(inv.filter(l => l.ingredient_id === keep.id)), d = newestLine(inv.filter(l => l.ingredient_id === drop.id));
  const base = d && toBase(num(d.quantity), d.unit, keep.base_unit);
  let price = null;
  if (base && num(d.line_total) && (k ? d.invoices.invoice_date > k.invoices.invoice_date : !num(keep.cost_per_base))) price = num(d.line_total) / base;
  else if (!num(keep.cost_per_base) && num(drop.cost_per_base) && keep.base_unit === drop.base_unit) price = num(drop.cost_per_base);
  if (price) await q(sb.from('ingredients').update({ cost_per_base: price, updated_at: new Date().toISOString() }).eq('id', keep.id));
  await q(sb.from('ingredients').delete().eq('id', drop.id));
  toast(`Merged into ${keep.name}`);
  return true;
}
const askMerge = async (keep, drop) => await ask('Merge these two?', `“${drop.name}” will be removed. Its recipes and invoices will use “${keep.name}” instead. This can't be undone.`, 'Merge', false) && await mergeIngredients(keep, drop);

// ---------- auth + shell ----------
function loginScreen() {
  const email = h('input', { type: 'email', placeholder: 'Email', 'aria-label': 'Email', autocomplete: 'email' });
  const pass = h('input', { type: 'password', placeholder: 'Password', 'aria-label': 'Password', autocomplete: 'current-password' });
  const btn = h('button', {}, 'Open the oven');
  const go = async () => {
    if (!email.value.trim() || !pass.value) return toast('Enter your email and password');
    btn.disabled = true; btn.textContent = 'Opening…';
    let error; try { ({ error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value })); } catch (e) { error = e; }
    btn.disabled = false; btn.textContent = 'Open the oven';
    if (error) return toast(/invalid login/i.test(error.message) ? 'Wrong email or password. Please try again.' : friendlyError(error));
    start();
  };
  btn.onclick = go;
  pass.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $app.replaceChildren(h('div', { class: 'login' }, h('img', { src: 'logo.webp', alt: "Aleya's Oven", width: 150, height: 150 }), h('p', { class: 'muted' }, 'Your sweet escape'), email, h('div', { style: 'height:8px' }), pass, h('div', { style: 'height:12px' }), btn));
}
// [icon, label, pages it covers]; supplier invoices and ingredient prices share one tab
const TABS = [['orders', 'Orders', ['orders']], ['bake', 'Bake list', ['bake']], ['recipes', 'Recipes', ['recipes']], ['products', 'Products', ['products']], ['supplies', 'Supplies', ['invoices', 'ingredients']]];
const suppliesSwitch = on => h('div', { class: 'seg links' }, [['invoices', 'Supplier invoices'], ['ingredients', 'Ingredient prices']].map(([k, t]) => h('a', { href: '#' + k, class: k === on ? 'on' : '', 'aria-current': k === on ? 'page' : null }, t)));
const views = {};
let started = false;
async function start() {
  if (!started) { started = true; offlineBanner(); window.addEventListener('hashchange', () => { if ($app.querySelector('main')) route(); }); window.addEventListener('resize', moveTabPill); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginScreen();
  await loadIngredients();
  route();
}
// header and tabs stay put between pages, so the tab bar keeps its scroll position and the pill can slide
function themeButton() {
  const label = () => `Switch to ${document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'} mode`;
  const button = h('button', { class: 'ghost round theme', 'aria-label': label(), onclick: () => {
    try { localStorage.setItem('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); } catch { return toast('This browser does not let the app remember your choice'); }
    applyTheme(); button.setAttribute('aria-label', label());
  } });
  return button;
}
// bank or DuitNow details, printed on customer invoices
async function paymentDetails() { try { const { data } = await sb.from('settings').select('payment_details').eq('id', 1); return data?.[0]?.payment_details || ''; } catch { return ''; } }
function editPayment(now, saved) {
  const t = h('textarea', { rows: 4, placeholder: 'Maybank 1234 5678 9012\nName on the account' }); t.value = now;
  modal('Payment details', h('div', {}, h('label', {}, 'Shown on every invoice that still has money to pay'), t), async () => { await q(sb.from('settings').upsert({ id: 1, payment_details: t.value.trim(), updated_at: new Date().toISOString() })); await saved?.(t.value.trim()); });
}
async function showSettings() {
  const payTo = await paymentDetails();
  const sheet = openSheet('Settings', [h('label', {}, 'Payment details on customer invoices'), h('p', { class: 'paybox' }, payTo || 'Not added yet. Customers will not see where to pay.'),
    h('button', { class: 'ghost small', onclick: () => { sheet.close(); editPayment(payTo); } }, payTo ? 'Change payment details' : '+ Add your bank or DuitNow details'),
    h('div', { class: 'foot' }, h('button', { class: 'del', onclick: async () => { sheet.close(); await sb.auth.signOut(); loginScreen(); } }, 'Log out'), h('button', { onclick: () => sheet.close() }, 'Done'))]);
}
function shell(tab) {
  if (!$app.querySelector('main')) $app.replaceChildren(
    h('header', {}, h('img', { src: 'logo.webp', alt: "Aleya's Oven logo", width: 44, height: 44 }), h('div', {}, h('div', { class: 'title' }, "Aleya's Oven"), h('div', { class: 'tag' }, 'Your sweet escape')), h('div', { class: 'sp' }), themeButton(), h('button', { class: 'ghost round', 'aria-label': 'Settings and log out', onclick: showSettings }, icon('settings'))),
    h('nav', { 'aria-label': 'Main' }, h('span', { class: 'tabpill' }), TABS.map(([k, label, pages]) => h('a', { href: '#' + pages[0], 'data-pages': pages.join(' ') }, icon(k), h('span', {}, label)))),
    h('main'));
  $app.querySelectorAll('nav a').forEach(a => { const on = a.dataset.pages.split(' ').includes(tab); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  moveTabPill();
  return $app.querySelector('main');
}
function moveTabPill() {
  const on = $app.querySelector('nav a.on'), pill = $app.querySelector('.tabpill'); if (!on) return;
  pill.style.width = on.offsetWidth + 'px'; pill.style.transform = `translateX(${on.offsetLeft}px)`;
  const nav = on.parentNode; nav.scrollTo({ left: on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// numbers in the summary tiles count up when a page opens
function countUp(el) {
  const to = num(el.dataset.count), text = el.textContent, money = el.dataset.money; if (calm() || !to) return;
  const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / 600), v = to * (1 - (1 - k) ** 3); el.textContent = k === 1 ? text : money ? rm(v) : Math.round(v); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
let routeId = 0;
async function route() {
  const id = ++routeId, hash = location.hash.slice(1), tab = views[hash] ? hash : 'orders', main = shell(tab), opening = main.dataset.tab !== tab;
  main.dataset.tab = tab; main.setAttribute('aria-busy', 'true');
  // grey placeholder cards, only when loading is slow enough to notice
  const wait = opening && setTimeout(() => main.replaceChildren(h('div', { class: 'skeleton', role: 'status', 'aria-label': 'Loading' }, h('i'), h('i'), h('i'))), 120);
  let kids;
  try { kids = (await views[tab]()).flat(Infinity).filter(x => x != null && x !== false); } catch (e) { kids = [h('p', { class: 'warn' }, friendlyError(e))]; }
  clearTimeout(wait);
  if (id !== routeId) return; // another page was opened meanwhile
  main.replaceChildren(...kids); main.removeAttribute('aria-busy'); main.classList.toggle('opening', opening);
  if (opening) { window.scrollTo(0, 0); main.querySelectorAll('[data-count]').forEach(countUp); }
}
const refresh = () => route();

// ---------- costing ----------
async function loadRecipes() {
  const [recipes, lines] = await Promise.all([q(sb.from('recipes').select('*').order('name')), q(sb.from('recipe_ingredients').select('*, ingredients(name, base_unit, cost_per_base)'))]);
  for (const r of recipes) {
    r.lines = lines.filter(l => l.recipe_id === r.id);
    r.missing = [];
    let ing = 0;
    for (const l of r.lines) {
      const ingr = l.ingredients, b = toBase(num(l.quantity), l.unit, ingr.base_unit);
      if (b == null) { r.missing.push(`${ingr.name}: unit ${l.unit} doesn't match ${ingr.base_unit}`); continue; }
      if (!num(ingr.cost_per_base)) r.missing.push(`${ingr.name}: no price yet, add an invoice`);
      l.cost = b * num(ingr.cost_per_base); ing += l.cost;
    }
    const jars = num(r.jars_per_batch) || 1;
    r.ingredientCost = ing;
    r.batchCost = ing + num(r.utilities_per_batch) + num(r.labour_per_batch) + num(r.packaging_per_jar) * jars;
    r.jarCost = r.batchCost / jars;
  }
  return recipes;
}

// ---------- views ----------
const notSame = () => { try { return JSON.parse(localStorage.getItem('notSame') || '[]'); } catch { return []; } };
const pairKey = (a, b) => [a.id, b.id].sort().join('|');
function findDuplicates() {
  const skip = new Set(notSame()), out = [];
  ingredientsCache.forEach((a, n) => ingredientsCache.slice(n + 1).forEach(b => { const score = nameLikeness(a.name, b.name); if (score && !skip.has(pairKey(a, b))) out.push({ a, b, score }); }));
  return out.sort((x, y) => y.score - x.score);
}
function reviewDuplicates() {
  const list = h('div');
  const draw = () => {
    const pairs = findDuplicates();
    list.replaceChildren(...(pairs.length ? pairs.map(({ a, b }) => {
      const pick = (keep, drop) => h('button', { class: 'pick', onclick: async () => { if (await askMerge(keep, drop)) { await loadIngredients(); draw(); refresh(); } } }, h('b', {}, 'Keep ' + keep.name), h('span', { class: 'muted' }, priceLabel(keep)));
      return h('div', { class: 'pair' }, pick(a, b), pick(b, a), h('button', { class: 'ghost small', onclick: () => { localStorage.setItem('notSame', JSON.stringify([...notSame(), pairKey(a, b)])); draw(); refresh(); } }, 'These are different'));
    }) : [h('p', { class: 'muted' }, 'All tidy. No duplicates left.')]));
  };
  draw();
  const sheet = openSheet('Possible duplicates', [h('p', { class: 'muted' }, 'Tap the name you want to keep. Recipes and invoices move over to it.'), list, h('div', { class: 'foot' }, h('button', { onclick: () => sheet.close() }, 'Done'))]);
}
views.ingredients = async () => {
  await loadIngredients();
  const rows = ingredientsCache.map(i => h('tr', {}, h('td', {}, i.name), h('td', { class: 'num' }, num(i.cost_per_base) ? `${rm(num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100))} / ${i.base_unit === 'pcs' ? 'pc' : '100' + i.base_unit}` : h('span', { class: 'warn' }, 'no price')),
    h('td', { class: 'num' }, h('button', { class: 'plain', 'aria-label': `Edit ${i.name}`, onclick: () => editIngredient(i) }, 'Edit'))));
  const dup = findDuplicates().length;
  const search = h('input', { type: 'search', placeholder: 'Search ingredients', 'aria-label': 'Search ingredients', oninput: () => rows.forEach((r, n) => { r.hidden = !ingredientsCache[n].name.toLowerCase().includes(search.value.trim().toLowerCase()); }) });
  return [pageHead('Supplies'), suppliesSwitch('ingredients'), h('p', { class: 'muted' }, 'Prices update by themselves when you save an invoice. The invoice with the newest date wins.'),
    dup ? h('div', { class: 'card row between' }, h('div', { class: 'grow' }, h('b', {}, `${dup} possible duplicate${dup > 1 ? 's' : ''}`), h('div', { class: 'muted' }, 'Same item saved under different names')), h('button', { class: 'small', onclick: reviewDuplicates }, 'Review')) : null,
    rows.length > 8 ? search : null,
    rows.length ? h('div', { class: 'card' }, h('table', {}, rows)) : emptyState('supplies', 'No ingredients yet', 'They appear here when you save a supplier invoice or a recipe.')];
};
async function editIngredient(i) {
  const lines = await q(sb.from('recipe_ingredients').select('recipe_id').eq('ingredient_id', i.id));
  const recipes = lines.length ? await q(sb.from('recipes').select('id, name').in('id', lines.map(l => l.recipe_id))) : [];
  const name = h('input', { value: i.name }), shown = (num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100)).toFixed(2);
  const price = h('input', { type: 'number', step: '0.01', min: 0, value: shown });
  const others = ingredientsCache.filter(x => x.id !== i.id), like = findIngredientExcept(i);
  const into = h('select', {}, h('option', { value: '' }, 'Choose…'), others.map(x => h('option', { value: x.id, selected: x.id === like?.id }, x.name)));
  let close;
  const merge = async () => { const keep = others.find(x => x.id === into.value); if (!keep) return toast('Choose the ingredient to keep'); if (await askMerge(keep, i)) { close(); refresh(); } };
  const remove = async () => {
    if (recipes.length) return toast(`Used in ${recipes.map(r => r.name).join(', ')}. Merge it into another ingredient instead, or take it out of the recipe first.`);
    if (!await ask('Delete this ingredient?', `“${i.name}” will be removed. Old invoices keep their lines.`, 'Delete')) return;
    await q(sb.from('ingredients').delete().eq('id', i.id)); close(); toast('Deleted'); refresh();
  };
  close = modal('Edit ingredient', h('div', {}, h('label', {}, 'Name'), name, h('label', {}, `Price in RM per ${i.base_unit === 'pcs' ? 'piece' : '100 ' + i.base_unit}`), price,
    recipes.length ? h('p', { class: 'muted' }, 'Used in: ' + recipes.map(r => r.name).join(', ')) : null,
    others.length ? [h('label', {}, 'Same item as another one? Merge it into'), into, h('button', { class: 'ghost small', style: 'margin-top:8px', onclick: merge }, 'Merge')] : null,
    h('div', {}, h('button', { class: 'del small', style: 'margin-top:16px', onclick: remove }, 'Delete ingredient'))),
    async () => {
      if (!name.value.trim()) { toast('Give it a name'); return false; }
      const rec = { name: name.value.trim(), updated_at: new Date().toISOString() };
      if (price.value !== shown) rec.cost_per_base = num(price.value) / (i.base_unit === 'pcs' ? 1 : 100); // untouched price keeps its full precision
      await q(sb.from('ingredients').update(rec).eq('id', i.id)); refresh();
    });
}
const findIngredientExcept = i => ingredientsCache.filter(x => x.id !== i.id).map(x => ({ x, score: nameLikeness(i.name, x.name) })).filter(o => o.score).sort((a, b) => b.score - a.score)[0]?.x;

views.recipes = async () => {
  await loadIngredients();
  const recipes = await loadRecipes();
  return [pageHead('Recipes', '+ New recipe', () => editRecipe()),
    ...recipes.map(r => h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('b', {}, r.name), h('button', { class: 'plain', 'aria-label': `Edit ${r.name}`, onclick: () => editRecipe(r) }, 'Edit')),
      h('div', { class: 'muted' }, `Makes ${r.jars_per_batch} jars per batch`),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Cost per jar'), h('div', { class: 'big' }, rm(r.jarCost))), h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Cost per batch'), h('div', { class: 'big' }, rm(r.batchCost)))),
      costBar(r),
      r.missing.map(m => h('div', { class: 'warn' }, '⚠ ' + m)))),
    recipes.length ? null : emptyState('recipes', 'No recipes yet', 'Add one to see what each jar costs you to make.')];
};
// where the money for one batch goes; the legend carries every value, so nothing depends on colour alone
function costBar(r) {
  const parts = [['Ingredients', r.ingredientCost], ['Packaging', num(r.packaging_per_jar) * (num(r.jars_per_batch) || 1)], ['Gas / electric', num(r.utilities_per_batch)], ['Labour', num(r.labour_per_batch)]];
  const pct = v => r.batchCost ? Math.round(v / r.batchCost * 100) : 0;
  return h('div', { class: 'cost' }, r.batchCost ? h('div', { class: 'bar', 'aria-hidden': 'true' }, parts.map(([n, v], k) => v ? h('i', { class: 's' + k, style: `flex-grow:${v}`, title: `${n}: ${rm(v)} (${pct(v)}%)` }) : null)) : null,
    h('ul', {}, parts.map(([n, v], k) => h('li', {}, h('i', { class: 's' + k }), h('span', {}, n), h('b', {}, rm(v)), h('span', { class: 'muted' }, pct(v) + '%')))));
}
const priceLabel = i => num(i.cost_per_base) ? `RM ${(num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100)).toFixed(2)} / ${i.base_unit === 'pcs' ? 'pc' : '100' + i.base_unit}` : 'no price yet';
const NEW_ING = '__new__';
// one line of a recipe or invoice: a dropdown of saved ingredients, or "+ New ingredient…" to type one.
// l.readName is what an invoice photo says; the line then starts on the saved ingredient that matches it.
function lineRow(container, l = {}, kind = 'recipe') {
  const qty = h('input', { type: 'number', step: 'any', min: 0, placeholder: 'Qty', 'aria-label': 'Quantity', value: l.quantity ?? '' });
  const unit = unitSelect(l.unit || 'g'); unit.setAttribute('aria-label', 'Unit');
  const total = h('input', { type: 'number', step: '0.01', min: 0, placeholder: 'Total RM', 'aria-label': 'Line total RM', value: l.line_total ?? '' });
  const start = l.ingredient_id ? { ing: ingredientsCache.find(i => i.id === l.ingredient_id), sure: true } : l.match !== undefined ? l.match : findIngredient(l.name);
  const sel = h('select', { 'aria-label': 'Ingredient' }, h('option', { value: '', selected: !l.name }, 'Choose ingredient…'),
    h('option', { value: NEW_ING, selected: !!l.name && !start?.ing }, '+ New ingredient…'),
    ingredientsCache.map(i => h('option', { value: i.id, selected: start?.ing?.id === i.id }, `${i.name} (${priceLabel(i)})`)));
  const typed = h('input', { placeholder: 'New ingredient name', 'aria-label': 'New ingredient name', value: l.name || '' });
  const hint = h('div', { class: 'hint', role: 'status' });
  const say = (text, check) => { hint.textContent = text; hint.hidden = !text; hint.classList.toggle('check', !!check); };
  const chosen = () => ingredientsCache.find(i => i.id === sel.value);
  const sync = () => { typed.style.display = sel.value === NEW_ING ? '' : 'none'; };
  let wantsNew = false; // set once the person goes back to "New" after we picked a saved one
  const says = l.readName ? `Invoice says “${l.readName}”.` : '';
  sel.onchange = () => {
    sync(); say(says); if (sel.value === NEW_ING) typed.focus();
    const ing = chosen();
    if (ing && guessBase(unit.value) !== ing.base_unit) { if (kind === 'recipe' || !qty.value) unit.value = ing.base_unit; else say(`${says} ${ing.name} is priced per ${ing.base_unit}, so change the quantity and unit to match.`.trim(), true); } // g for flour, ml for milk, pcs for eggs
  };
  typed.onchange = () => {
    const m = !wantsNew && findIngredient(typed.value); if (!m) return;
    if (m.sure) { sel.value = m.ing.id; wantsNew = true; sel.onchange(); say(`Already saved as “${m.ing.name}”, so I picked that.`); }
    else { say(`Is this the same as “${m.ing.name}”? `, true); hint.append(h('button', { class: 'ghost small', onclick: () => { sel.value = m.ing.id; sel.onchange(); } }, 'Use that one')); }
  };
  if (l.readName) {
    const ing = start?.ing;
    if (!ing) say('New item, not saved before.');
    else if (guessBase(unit.value) !== ing.base_unit) say(`${says} ${ing.name} is priced per ${ing.base_unit}, so change the quantity and unit to match.`, true);
    else if (!start.sure) say(`${says} Is this the same item?`, true);
    else say(ing.name.toLowerCase() === l.readName.toLowerCase() ? '' : says);
  } else say('');
  sync();
  const row = h('div', { class: 'line' + (kind === 'invoice' ? ' inv' : '') }, h('div', { class: 'ingname' }, sel, typed, hint), qty, unit, kind === 'invoice' ? total : null, h('button', { class: 'del small', 'aria-label': 'Remove line', onclick: () => row.remove() }, '✕'));
  row.get = () => ({ ingredient_id: chosen()?.id || null, name: chosen()?.name || (sel.value === NEW_ING ? typed.value.trim() : ''), readName: l.readName, quantity: num(qty.value), unit: unit.value, line_total: num(total.value) });
  container.append(row);
  return row;
}
async function editRecipe(r) {
  const f = {
    name: h('input', { value: r?.name || '' }), jars: h('input', { type: 'number', step: 'any', value: r?.jars_per_batch ?? 12 }),
    pack: h('input', { type: 'number', step: '0.01', value: r?.packaging_per_jar ?? 0 }), util: h('input', { type: 'number', step: '0.01', value: r?.utilities_per_batch ?? 0 }),
    lab: h('input', { type: 'number', step: '0.01', value: r?.labour_per_batch ?? 0 }), notes: h('textarea', { rows: 3 }, r?.notes || '') };
  const lines = h('div');
  (r?.lines || []).forEach(l => lineRow(lines, { ingredient_id: l.ingredient_id, name: l.ingredients.name, quantity: l.quantity, unit: l.unit }));
  if (!r) lineRow(lines);
  const body = h('div', {}, h('label', {}, 'Recipe name'), f.name, h('label', {}, 'Jars one batch makes'), f.jars,
    h('label', {}, 'Ingredients (quantity and unit for one batch)'), lines, h('button', { class: 'ghost small', onclick: () => lineRow(lines) }, '+ Add ingredient'),
    h('label', {}, 'Packaging per jar (jar, lid, label, sticker) RM'), f.pack, h('label', {}, 'Gas / electricity per batch RM'), f.util, h('label', {}, 'Your labour per batch RM'), f.lab, h('label', {}, 'Notes'), f.notes);
  const close = modal(r ? 'Edit recipe' : 'New recipe', body, async () => {
    if (!f.name.value.trim()) { toast('Give the recipe a name'); return false; }
    const rec = { name: f.name.value.trim(), jars_per_batch: num(f.jars.value) || 1, packaging_per_jar: num(f.pack.value), utilities_per_batch: num(f.util.value), labour_per_batch: num(f.lab.value), notes: f.notes.value };
    const id = r ? (await q(sb.from('recipes').update(rec).eq('id', r.id)), r.id) : (await q(sb.from('recipes').insert(rec).select()))[0].id;
    const rows = [];
    for (const row of [...lines.children]) { const v = row.get(); if (v.name && v.quantity) rows.push({ recipe_id: id, ingredient_id: (await ingredientFor(v)).id, quantity: v.quantity, unit: v.unit }); }
    await q(sb.from('recipe_ingredients').delete().eq('recipe_id', id));
    if (rows.length) await q(sb.from('recipe_ingredients').insert(rows));
    refresh();
  });
  if (r) lines.parentNode.append(h('button', { class: 'del small', style: 'margin-top:12px', onclick: () => removeRecipe(r, close) }, 'Delete recipe'));
}
// products made from the recipe go with it, unless a customer order still needs them
async function removeRecipe(r, close) {
  const products = await q(sb.from('products').select('id, name').eq('recipe_id', r.id));
  const ordered = products.length ? await q(sb.from('reservation_items').select('product_id').in('product_id', products.map(p => p.id))) : [];
  if (ordered.length) return toast(`Customer orders use ${products.filter(p => ordered.some(o => o.product_id === p.id)).map(p => p.name).join(', ')}, so this recipe has to stay.`);
  if (!await ask('Delete this recipe?', products.length ? `“${r.name}” and its product${products.length > 1 ? 's' : ''} (${products.map(p => p.name).join(', ')}) will be removed.` : `“${r.name}” will be removed.`, 'Delete')) return;
  for (const p of products) await q(sb.from('products').delete().eq('id', p.id));
  await q(sb.from('recipes').delete().eq('id', r.id)); close(); toast('Deleted'); refresh();
}

views.products = async () => {
  const [recipes, products] = await Promise.all([loadRecipes(), q(sb.from('products').select('*').eq('active', true).order('name'))]);
  const rcost = Object.fromEntries(recipes.map(r => [r.id, r]));
  return [pageHead('Products', '+ New product', () => editProduct(null, recipes)),
    h('p', { class: 'muted' }, 'What you sell. The profit % is the share of the price you keep.'),
    products.length ? null : emptyState('products', 'No products yet', 'Add a recipe first, then set the price of a jar or a bundle.'),
    ...products.map(p => {
      const cost = rcost[p.recipe_id].jarCost * p.jars_per_unit, profit = num(p.price) - cost, margin = num(p.price) ? profit / num(p.price) * 100 : 0;
      return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', {}, p.name), h('button', { class: 'plain', 'aria-label': `Edit ${p.name}`, onclick: () => editProduct(p, recipes) }, 'Edit')),
        h('div', { class: 'muted' }, `${p.jars_per_unit} jar${p.jars_per_unit > 1 ? 's' : ''} of ${rcost[p.recipe_id].name}`),
        h('div', { class: 'trio' }, h('div', {}, h('div', { class: 'muted' }, 'Price'), h('div', { class: 'big' }, rm(p.price))), h('div', {}, h('div', { class: 'muted' }, 'Cost'), h('div', { class: 'big' }, rm(cost))),
          h('div', {}, h('div', { class: 'muted' }, `Profit ${margin.toFixed(0)}%`), h('div', { class: 'big', style: `color:${profit < 0 ? 'var(--bad)' : 'var(--ok)'}` }, rm(profit)))),
        h('div', { class: 'muted' }, `To keep 30%, sell at ${rm(cost / 0.7)}. To keep 50%, ${rm(cost / 0.5)}.`.replaceAll('RM ', 'RM\u00a0')));
    })];
};
function editProduct(p, recipes) {
  if (!recipes.length) return toast('Add a recipe first');
  const f = { name: h('input', { value: p?.name || '' }), recipe: h('select', {}, recipes.map(r => h('option', { value: r.id, selected: r.id === p?.recipe_id }, r.name))),
    jars: h('input', { type: 'number', value: p?.jars_per_unit ?? 1 }), price: h('input', { type: 'number', step: '0.01', value: p?.price ?? '' }) };
  let close;
  // a product in a customer order is hidden instead of erased, so the order still shows what was sold
  const remove = async () => {
    const used = await q(sb.from('reservation_items').select('id').eq('product_id', p.id));
    if (!await ask('Delete this product?', used.length ? `“${p.name}” will leave your product list. Orders that already have it keep it.` : `“${p.name}” will be removed.`, 'Delete')) return;
    await q(used.length ? sb.from('products').update({ active: false }).eq('id', p.id) : sb.from('products').delete().eq('id', p.id)); close(); toast('Deleted'); refresh();
  };
  close = modal(p ? 'Edit product' : 'New product', h('div', {}, h('label', {}, 'Name (e.g. Choc Chip jar, Bundle of 3)'), f.name, h('label', {}, 'Recipe'), f.recipe, h('label', {}, 'Jars in one unit (1 for a jar, 3 for a bundle of 3)'), f.jars, h('label', {}, 'Selling price RM'), f.price,
    p ? h('button', { class: 'del small', style: 'margin-top:16px', onclick: remove }, 'Delete product') : null), async () => {
    const rec = { name: f.name.value.trim(), recipe_id: f.recipe.value, jars_per_unit: Math.max(1, num(f.jars.value)), price: num(f.price.value) };
    if (!rec.name) { toast('Give it a name'); return false; }
    await q(p ? sb.from('products').update(rec).eq('id', p.id) : sb.from('products').insert(rec)); refresh();
  });
}

// ---------- invoices ----------
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file), s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = bmp.width * s; c.height = bmp.height * s;
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
  return { blob, b64 };
}
views.invoices = async () => {
  const invs = await q(sb.from('invoices').select('*, invoice_items(*, ingredients(name))').order('invoice_date', { ascending: false }).limit(60));
  return [pageHead('Supplies', '+ Add invoice', () => editInvoice()), suppliesSwitch('invoices'), h('p', { class: 'muted' }, 'What you buy. Invoices for your customers are on each order.'),
    ...invs.map(i => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', {}, h('b', {}, i.supplier || 'No supplier name'), h('div', { class: 'muted' }, longDate(i.invoice_date))), h('b', { class: 'big' }, rm(i.total))),
      i.invoice_items.length ? h('details', {}, h('summary', {}, `${i.invoice_items.length} item${i.invoice_items.length === 1 ? '' : 's'}`), h('table', {}, i.invoice_items.map(x => h('tr', {}, h('td', {}, x.ingredients?.name || x.description), h('td', { class: 'num muted' }, `${x.quantity} ${x.unit}`), h('td', { class: 'num' }, rm(x.line_total)))))) : null,
      h('div', { class: 'row', style: 'margin-top:6px' }, i.image_path ? h('button', { class: 'small ghost', onclick: async () => { const { data } = await sb.storage.from('invoices').createSignedUrl(i.image_path, 300); window.open(data.signedUrl, '_blank'); } }, 'View photo') : null,
        h('button', { class: 'small del', onclick: async () => { if (await ask('Delete this invoice?', 'Ingredient prices stay as they are.', 'Delete')) { await q(sb.from('invoices').delete().eq('id', i.id)); refresh(); } } }, 'Delete')))),
    invs.length ? null : emptyState('supplies', 'No supplier invoices yet', 'Add a photo or screenshot and Claude will read it for you.')];
};
function editInvoice() {
  let image = null;
  const f = { supplier: h('input'), date: h('input', { type: 'date', value: todayLocal() }), total: h('input', { type: 'number', step: '0.01' }) };
  const lines = h('div'); lineRow(lines, {}, 'invoice');
  const names = loadInvoiceNames().catch(() => {}); // only improves matching, so the form works without it
  const status = h('div', { class: 'muted', role: 'status' });
  const file = h('input', { type: 'file', accept: 'image/*', onchange: async () => {
    if (!file.files[0]) return;
    status.textContent = 'Reading invoice…'; status.classList.add('shimmer');
    try {
      image = await shrinkImage(file.files[0]);
      const { data, error } = await sb.functions.invoke('read-invoice', { body: { image: image.b64, media_type: 'image/jpeg', known: ingredientsCache.map(i => i.name) } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      f.supplier.value = data.supplier || ''; if (data.date) f.date.value = data.date; f.total.value = data.total ?? '';
      await names;
      const rows = (data.items || []).map(it => {
        // names seen before win; then what Claude recognised from your list; then a likely-looking name, marked for you to check
        const own = findIngredient(it.name), said = ingredientsCache.find(i => i.name === it.match);
        const match = own?.sure ? own : said ? { ing: said, sure: true } : it.match === null ? null : own;
        return { name: it.name, readName: it.name, match, quantity: it.quantity, unit: UNITS[it.unit] ? it.unit : 'pcs', line_total: it.line_total };
      });
      lines.replaceChildren(); rows.forEach(r => lineRow(lines, r, 'invoice'));
      const old = rows.filter(r => r.match).length;
      status.textContent = `Found ${rows.length} item${rows.length === 1 ? '' : 's'}: ${old} already saved, ${rows.length - old} new. Please check every line, then save.`;
    } catch (e) { status.textContent = 'Could not read it automatically (' + e.message + '). You can type it in instead.'; }
    status.classList.remove('shimmer');
  } });
  modal('Add invoice', h('div', {}, h('label', {}, 'Photo or screenshot (optional, Claude fills the form)'), file, status, h('label', {}, 'Supplier'), f.supplier, h('label', {}, 'Date'), f.date,
    h('label', {}, 'Items: name, quantity, unit, total price for that line'), lines, h('button', { class: 'ghost small', onclick: () => lineRow(lines, {}, 'invoice') }, '+ Add item'), h('label', {}, 'Invoice total RM (leave blank to add up the lines)'), f.total), async () => {
    const items = [...lines.children].map(r => r.get()).filter(x => x.name && x.quantity);
    if (!items.length) { toast('Add at least one item'); return false; }
    if (!f.date.value) { toast('Pick the invoice date'); return false; }
    const total = Math.round((num(f.total.value) || items.reduce((s, x) => s + x.line_total, 0)) * 100) / 100;
    const twin = total && (await q(sb.from('invoices').select('supplier, invoice_date').eq('total', total)))[0];
    if (twin && !await ask('Already saved?', `An invoice for ${rm(total)} (${twin.supplier ? twin.supplier + ', ' : ''}${twin.invoice_date}) is saved already. Save this one too?`, 'Save anyway', false)) return false;
    let path = null;
    if (image) { path = `${crypto.randomUUID()}.jpg`; const { error } = await sb.storage.from('invoices').upload(path, image.blob, { contentType: 'image/jpeg' }); if (error) { toast(error.message); path = null; } }
    for (const it of items) it.ing = await ingredientFor(it);
    // an older invoice typed in late must not replace a newer price
    const past = await q(sb.from('invoice_items').select('ingredient_id, invoices(invoice_date)').in('ingredient_id', items.map(it => it.ing.id)));
    const inv = (await q(sb.from('invoices').insert({ supplier: f.supplier.value.trim(), invoice_date: f.date.value, total, image_path: path }).select()))[0];
    try {
      await q(sb.from('invoice_items').insert(items.map(it => ({ invoice_id: inv.id, ingredient_id: it.ing.id, description: it.readName || it.name, quantity: it.quantity, unit: it.unit, line_total: it.line_total }))));
    } catch (e) { await sb.from('invoices').delete().eq('id', inv.id); throw e; } // don't leave an empty invoice behind
    const warn = [], older = [];
    for (const it of items) {
      const b = toBase(it.quantity, it.unit, it.ing.base_unit), newest = newestLine(past.filter(l => l.ingredient_id === it.ing.id));
      if (!b || !it.line_total) warn.push(it.ing.name);
      else if (newest && newest.invoices.invoice_date > f.date.value) older.push(it.ing.name);
      else await q(sb.from('ingredients').update({ cost_per_base: it.line_total / b, updated_at: new Date().toISOString() }).eq('id', it.ing.id));
    }
    toast(warn.length ? `Saved. No price update for: ${warn.join(', ')} (unit or price missing)` : older.length ? `Saved. Newer price kept for: ${older.join(', ')}` : 'Saved, ingredient prices updated');
    refresh();
  });
}

// ---------- orders ----------
views.orders = async () => {
  const sel = '*, reservation_items(*, products(name, jars_per_unit))';
  const [open, done, products] = await Promise.all([q(sb.from('reservations').select(sel).eq('status', 'open').order('due_date')),
    q(sb.from('reservations').select(sel).eq('status', 'done').order('due_date', { ascending: false }).limit(10)), q(sb.from('products').select('*').order('name'))]);
  const totalOf = o => o.reservation_items.reduce((s, i) => s + i.quantity * num(i.unit_price), 0);
  const owedOn = o => o.payment_status === 'paid' ? 0 : Math.max(0, totalOf(o) - (o.payment_status === 'deposit_paid' ? num(o.deposit_amount) : 0));
  const change = async (o, rec, msg) => {
    const before = Object.fromEntries(Object.keys(rec).map(k => [k, o[k]])), save = r => q(sb.from('reservations').update(r).eq('id', o.id));
    await save(rec); refresh(); toast(msg, async () => { await save(before); refresh(); });
  };
  const finish = o => {
    const owed = owedOn(o); if (!owed) return change(o, { status: 'done' }, 'Order done');
    const go = (rec, msg) => { sheet.close(); change(o, rec, msg); };
    const sheet = openSheet(`Was ${rm(owed)} paid?`, [h('p', {}, `${o.customer_name} still has ${rm(owed)} to pay.`), h('div', { class: 'foot' },
      h('button', { class: 'ghost', onclick: () => go({ status: 'done' }, 'Order done, not paid yet') }, 'Not yet'), h('button', { onclick: () => go({ status: 'done', payment_status: 'paid' }, 'Order done and paid') }, 'Yes, paid'),
      h('button', { class: 'plain wide', onclick: () => sheet.close() }, 'Cancel'))]);
  };
  const card = o => {
    const total = totalOf(o), owed = owedOn(o), isOpen = o.status === 'open';
    return h('div', { class: 'card order' },
      h('div', { class: 'row between' }, h('b', { class: 'who' }, o.customer_name), h('button', { class: 'plain', 'aria-label': `Edit order for ${o.customer_name}`, onclick: () => editOrder(o, products) }, 'Edit')),
      h('ul', { class: 'items' }, o.reservation_items.map(i => h('li', {}, h('b', {}, `${i.quantity} ×`), h('span', {}, i.products.name)))),
      h('div', { class: 'row' }, h('span', { class: 'pill ' + o.fulfilment }, o.fulfilment === 'delivery' ? 'Delivery' : 'Pick up: ' + (o.pickup_location || 'Sini Mart')), h('span', { class: 'pill ' + o.payment_status }, { unpaid: 'Unpaid', deposit_paid: 'Deposit ' + rm(o.deposit_amount), paid: 'Paid' }[o.payment_status]), isOpen ? null : h('span', { class: 'muted' }, dayName(o.due_date))),
      o.fulfilment === 'delivery' && o.delivery_address ? h('div', { class: 'muted' }, '📍 ' + o.delivery_address) : null, o.notes ? h('div', { class: 'muted' }, '📝 ' + o.notes) : null,
      h('div', { class: 'row between money' }, h('span', { class: 'muted' }, owed && owed !== total ? `Total ${rm(total)}` : owed ? 'To collect' : 'Total'), h('span', {}, owed && owed !== total ? h('span', { class: 'muted' }, 'To collect ') : null, h('b', { class: 'big' }, rm(owed || total)))),
      h('div', { class: 'actions' }, h('button', { class: 'small ghost', onclick: () => showInvoice(o) }, 'Invoice'),
        owed ? h('button', { class: 'small ghost', onclick: () => change(o, { payment_status: 'paid' }, 'Marked as paid') }, 'Mark paid') : null,
        isOpen ? h('button', { class: 'small', onclick: () => finish(o) }, 'Mark done') : h('button', { class: 'small ghost', onclick: async () => { await q(sb.from('reservations').update({ status: 'open' }).eq('id', o.id)); refresh(); } }, 'Reopen')));
  };
  const jarsIn = o => o.reservation_items.reduce((s, i) => s + i.quantity * i.products.jars_per_unit, 0), today = todayLocal();
  // open orders under the day they are needed; anything overdue comes first
  const days = [...new Set(open.map(o => o.due_date))].map(d => { const list = open.filter(o => o.due_date === d), jars = list.reduce((s, o) => s + jarsIn(o), 0);
    return [h('h3', { class: d < today ? 'day late' : 'day' }, h('span', {}, (d < today ? 'Late: ' : '') + dayName(d)), h('span', {}, `${jars} jar${jars === 1 ? '' : 's'}`)), list.map(card)]; });
  const sum = f => open.reduce((s, o) => s + f(o), 0), tile = (label, n, money) => h('div', {}, h('div', { class: 'big', 'data-count': n, 'data-money': money ? 1 : null }, money ? rm(n) : n), h('div', {}, label));
  const jars = sum(jarsIn), owed = sum(owedOn);
  return [pageHead('Orders', '+ New order', () => editOrder(null, products)),
    open.length ? h('div', { class: 'tiles' }, tile(open.length === 1 ? 'open order' : 'open orders', open.length), tile(jars === 1 ? 'jar to make' : 'jars to make', jars), tile('to collect', owed, true)) : null,
    open.length ? days : emptyState('orders', 'No open orders', 'Tap “+ New order” when a customer orders. A phone number is enough.'), done.length ? h('h3', {}, 'Recently done') : null, done.map(card)];
};
function editOrder(o, all) {
  // deleted products stay choosable only in orders that already have them
  const products = all.filter(p => p.active || o?.reservation_items.some(i => i.product_id === p.id));
  if (!products.length) return toast('Add a product first (Products tab)');
  const f = { name: h('input', { value: o && o.customer_name !== o.phone ? o.customer_name : '' }), phone: h('input', { type: 'tel', value: o?.phone || '' }), date: h('input', { type: 'date', value: o?.due_date || '' }),
    ful: segmented('Pick up or delivery', [['pickup', 'Pick up'], ['delivery', 'Delivery']], o?.fulfilment || 'pickup', () => sync()),
    loc: h('input', { value: o?.pickup_location ?? 'Sini Mart' }), addr: h('textarea', { rows: 2 }, o?.delivery_address || ''),
    pay: segmented('Payment', [['unpaid', 'Unpaid'], ['deposit_paid', 'Deposit'], ['paid', 'Paid']], o?.payment_status || 'unpaid', () => sync()),
    dep: h('input', { type: 'number', step: '0.01', min: 0, placeholder: '0.00', value: o?.deposit_amount || '' }), notes: h('textarea', { rows: 2 }, o?.notes || '') };
  // an order keeps the prices it was taken at, so an invoice already sent never changes by itself
  const priceOf = x => num((o?.reservation_items.find(i => i.product_id === x?.id) || { unit_price: x?.price }).unit_price);
  // every product with a − 0 + beside it, so an order is a few taps
  const picks = products.map(p => ({ p, qty: stepper(p.name, (o?.reservation_items || []).filter(i => i.product_id === p.id).reduce((s, i) => s + i.quantity, 0), () => sync()) }));
  const chosen = () => picks.filter(x => x.qty.value).map(x => ({ product_id: x.p.id, quantity: x.qty.value, unit_price: priceOf(x.p) }));
  const orderTotal = () => chosen().reduce((t, x) => t + x.quantity * x.unit_price, 0);
  const items = h('div', { class: 'picks' }, picks.map(x => x.row = h('div', { class: 'pickrow' }, h('div', { class: 'grow' }, h('div', {}, x.p.name), h('div', { class: 'muted' }, rm(priceOf(x.p)))), x.qty)));
  const today = todayLocal(), chips = h('div', { class: 'chips' }, [0, 1, 2, 3].map(n => { const d = addDays(today, n); return h('button', { type: 'button', class: 'chip', 'data-day': d, onclick: () => { f.date.value = d; sync(); } }, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : dayName(d)); }));
  const locBox = h('div', {}, h('label', {}, 'Pick up at'), f.loc), addrBox = h('div', {}, h('label', {}, 'Delivery address'), f.addr), depBox = h('div', {}, h('label', {}, 'Deposit paid RM'), f.dep), sumLine = h('div', { class: 'sum', role: 'status' });
  const sync = () => {
    locBox.hidden = f.ful.value === 'delivery'; addrBox.hidden = !locBox.hidden; depBox.hidden = f.pay.value !== 'deposit_paid';
    picks.forEach(x => x.row.classList.toggle('on', x.qty.value > 0));
    chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.day === f.date.value));
    const total = orderTotal(), left = f.pay.value === 'paid' ? 0 : total - (f.pay.value === 'deposit_paid' ? num(f.dep.value) : 0);
    sumLine.replaceChildren(h('span', {}, left === total || left < 0 ? 'Total' : left ? `Total ${rm(total)}, to pay` : 'Total, paid'), h('b', { class: 'big' }, rm(left > 0 ? left : total)));
  };
  f.date.oninput = f.dep.oninput = () => sync(); sync();
  const known = h('div', { class: 'hint', role: 'status' });
  const past = o ? null : sb.from('reservations').select('customer_name, phone, delivery_address').order('created_at', { ascending: false }).limit(500).then(r => r.data || [], () => []);
  if (!o) f.phone.onchange = async () => {
    const wa = waNumber(f.phone.value), mine = wa ? (await past).filter(r => waNumber(r.phone) === wa) : []; known.textContent = '';
    const name = mine.find(r => r.customer_name && r.customer_name !== r.phone)?.customer_name, address = mine.find(r => r.delivery_address)?.delivery_address;
    if (name && !f.name.value.trim()) { f.name.value = name; known.textContent = `Returning customer: ${name}`; }
    if (address && !f.addr.value.trim()) f.addr.value = address;
  };
  const close = modal(o ? 'Edit order' : 'New order', h('div', {}, h('label', {}, 'Phone / WhatsApp'), f.phone, known, h('label', {}, 'Customer name (optional)'), f.name, h('div', { class: 'lab' }, 'Cookies'), items, h('label', {}, 'Needed on'), f.date, chips,
    h('div', { class: 'lab' }, 'Pick up or delivery'), f.ful, locBox, addrBox, h('div', { class: 'lab' }, 'Payment'), f.pay, depBox, h('label', {}, 'Notes'), f.notes), async () => {
    const who = f.name.value.trim() || f.phone.value.trim();
    if (!who || !f.date.value) { toast('Add a phone number or name, and the date it is needed'); return false; }
    const lines = chosen(); if (!lines.length) { toast('Add at least one cookie'); return false; }
    if (num(f.dep.value) < 0 || (f.pay.value === 'deposit_paid' && num(f.dep.value) > orderTotal())) { toast('The deposit is more than the order total. Please check it.'); return false; }
    const rec = { customer_name: who, phone: f.phone.value.trim(), due_date: f.date.value, fulfilment: f.ful.value, pickup_location: f.loc.value, delivery_address: f.addr.value, payment_status: f.pay.value, deposit_amount: f.pay.value === 'deposit_paid' ? num(f.dep.value) : num(o?.deposit_amount), notes: f.notes.value };
    const id = o ? (await q(sb.from('reservations').update(rec).eq('id', o.id)), o.id) : (await q(sb.from('reservations').insert(rec).select()))[0].id;
    await q(sb.from('reservation_items').delete().eq('reservation_id', id));
    await q(sb.from('reservation_items').insert(lines.map(x => ({ reservation_id: id, ...x })))); refresh();
    if (o) return;
    const saved = (await q(sb.from('reservations').select('*, reservation_items(*, products(name, jars_per_unit))').eq('id', id)))[0];
    return () => showInvoice(saved); // a new order goes straight to its invoice
  }, o ? 'Save' : 'Save order', sumLine);
  if (o) items.parentNode.append(h('button', { class: 'del small', style: 'margin-top:12px', onclick: async () => { if (await ask('Delete this order?', `${o.customer_name}'s order will be removed.`, 'Delete')) { await q(sb.from('reservations').delete().eq('id', o.id)); close(); toast('Deleted'); refresh(); } } }, 'Delete order'));
}

// ---------- customer invoices ----------
// phone as WhatsApp wants it: country code first, digits only. Malaysian numbers may be typed as 012-345 6789, 12..., 6012... or +6012...
function waNumber(phone) {
  const t = (phone || '').trim(); let d = t.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (!t.startsWith('+')) { if (d.startsWith('0')) d = '6' + d; else if (/^1\d{8,9}$/.test(d)) d = '60' + d; }
  return d.length >= 10 && d.length <= 15 ? d : '';
}
const longDate = d => new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function invoiceFor(o, payTo) {
  const made = new Date(o.created_at || Date.now()); made.setMinutes(made.getMinutes() - made.getTimezoneOffset());
  const day = made.toISOString().slice(0, 10);
  const lines = o.reservation_items.map(i => ({ name: i.products.name, qty: i.quantity, price: num(i.unit_price), total: i.quantity * num(i.unit_price) }));
  const total = lines.reduce((t, l) => t + l.total, 0), paid = o.payment_status === 'paid' ? total : o.payment_status === 'deposit_paid' ? num(o.deposit_amount) : 0;
  return { no: `AO-${day.slice(2).replaceAll('-', '')}-${o.id.slice(0, 4).toUpperCase()}`, date: longDate(day), name: o.customer_name, lines, total, paid, balance: Math.max(0, total - paid), payTo: (payTo || '').trim(),
    get: o.fulfilment === 'delivery' ? `Delivery on ${longDate(o.due_date)}${o.delivery_address ? ' to ' + o.delivery_address : ''}` : `Pick up on ${longDate(o.due_date)} at ${o.pickup_location || 'Sini Mart'}` };
}
function invoiceText(v) {
  return [`*Aleya's Oven*`, `Invoice ${v.no}`, v.date, `For: ${v.name}`, '', ...v.lines.map(l => `${l.qty} × ${l.name} @ ${rm(l.price)} = ${rm(l.total)}`), '', `*Total: ${rm(v.total)}*`,
    ...(v.balance ? [...(v.paid ? [`Deposit paid: ${rm(v.paid)}`] : []), `*To pay: ${rm(v.balance)}*`] : ['Paid in full']), '', v.get, ...(v.balance && v.payTo ? ['', '*Pay to:*', v.payTo] : []), '', 'Thank you for your order!'].join('\n');
}
// the same invoice as a picture, always light so it looks the same in every chat
async function invoicePicture(v) {
  const W = 1080, M = 72, R = W - M, sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', ink = '#1d1d1f', grey = '#6e6e73', pink = '#c2367f';
  const logo = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'logo.webp'; });
  const paint = (c, H) => { // runs twice: once to measure the height, once to draw
    const font = (size, weight = 400) => { c.font = `${weight} ${size}px ${sans}`; };
    const wrap = (text, width) => text.split('\n').flatMap(par => { const out = ['']; for (let word of par.split(' ')) {
      while (c.measureText(word).width > width) { let n = word.length; while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--; if (out.at(-1)) out.push(''); out[out.length - 1] = word.slice(0, n); out.push(''); word = word.slice(n); }
      const t = out.at(-1) ? out.at(-1) + ' ' + word : word; if (c.measureText(t).width > width) out.push(word); else out[out.length - 1] = t; } return out; });
    const text = (t, x, yy, color, align = 'left') => { c.fillStyle = color; c.textAlign = align; c.fillText(t, x, yy); };
    const rule = yy => { c.fillStyle = '#e5e5ea'; c.fillRect(M, yy, W - 2 * M, 2); };
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, W, 260); g.addColorStop(0, '#ffd9ea'); g.addColorStop(.6, '#ff9fcd'); g.addColorStop(1, '#ffc7a8'); c.fillStyle = g; c.fillRect(0, 0, W, 260);
    if (logo) { c.save(); c.beginPath(); c.arc(M + 80, 130, 80, 0, 7); c.clip(); c.drawImage(logo, M, 50, 160, 160); c.restore(); }
    font(56, 700); text('Invoice', M + 196, 124, ink); font(32); text("Aleya's Oven", M + 196, 174, ink);
    font(30, 600); text(v.no, R, 116, ink, 'right'); font(30); text(v.date, R, 166, ink, 'right');
    let y = 340; font(28); text('For', M, y, grey); font(40, 600); for (const t of wrap(v.name, W - 2 * M)) text(t, M, y += 52, ink);
    font(30); for (const t of wrap(v.get, W - 2 * M)) text(t, M, y += 44, grey);
    rule(y += 44);
    for (const l of v.lines) { font(34, 600); text(rm(l.total), R, y + 58, ink, 'right'); for (const t of wrap(l.name, 640)) text(t, M, (y += 46) + 12, ink); font(28); text(`${l.qty} × ${rm(l.price)}`, M, (y += 42) + 12, grey); rule(y += 42); }
    const row = (a, b, size, weight, color) => { font(size, weight); text(a, M, y += size + 26, color); text(b, R, y, color, 'right'); };
    y += 10; row('Total', rm(v.total), 34, 600, ink);
    if (v.balance) { if (v.paid) row('Deposit paid', '− ' + rm(v.paid), 34, 400, grey); row('To pay', rm(v.balance), 52, 700, pink); } else row('Paid in full', rm(0) + ' to pay', 40, 700, '#1a7f46');
    if (v.balance && v.payTo) { y += 50; font(28); const pay = wrap(v.payTo, W - 2 * M - 64); c.fillStyle = '#f5f5f7'; c.beginPath(); c.roundRect(M, y, W - 2 * M, 100 + pay.length * 46, 28); c.fill(); text('Pay to', M + 32, y + 54, grey); y += 60; font(34, 500); for (const t of pay) text(t, M + 32, y += 46, ink); y += 40; }
    font(30); text('Thank you for your order!', W / 2, y += 90, grey, 'center');
    return y + 60;
  };
  const measure = document.createElement('canvas'); measure.width = W; measure.height = 10;
  const H = Math.ceil(paint(measure.getContext('2d'), 10)), cv = document.createElement('canvas'); cv.width = W; cv.height = H; paint(cv.getContext('2d'), H);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
async function showInvoice(o) {
  let payTo = await paymentDetails();
  const img = h('img', { class: 'invoice', alt: '' }), phone = h('input', { type: 'tel', value: o.phone || '', placeholder: '012-345 6789' });
  const send = h('a', { class: 'btn wide', target: '_blank', rel: 'noopener', onclick: e => { if (!waNumber(phone.value)) { e.preventDefault(); toast('Type the full phone number, like 012-345 6789'); phone.focus(); } } }, 'Send on WhatsApp');
  const pay = h('button', { class: 'ghost small', onclick: () => editPayment(payTo, async t => { payTo = t; await draw(); }) });
  let file;
  // everything is prepared up front: phones only allow sharing straight after a tap
  const link = () => { const n = waNumber(phone.value); send.href = `https://wa.me/${n}?text=${encodeURIComponent(invoiceText(invoiceFor(o, payTo)))}`; };
  const draw = async () => {
    const v = invoiceFor(o, payTo); link(); pay.textContent = payTo ? 'Change payment details' : '+ Add your bank or DuitNow details';
    const blob = await invoicePicture(v); file = new File([blob], `Invoice ${v.no}.png`, { type: 'image/png' });
    if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob); img.alt = `Invoice ${v.no} for ${v.name}, ${rm(v.balance)} to pay`;
  };
  const share = async () => {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Could not share the picture'); } return; }
    const a = h('a', { href: img.src, download: file.name }); document.body.append(a); a.click(); a.remove(); toast('Picture saved to your downloads');
  };
  phone.oninput = link;
  phone.onchange = async () => {
    const now = phone.value.trim(); if (now === (o.phone || '') || !waNumber(now)) return;
    const change = { phone: now, ...(o.customer_name === o.phone ? { customer_name: now } : {}) }; // an order without a name goes by its number
    await q(sb.from('reservations').update(change).eq('id', o.id)); Object.assign(o, change); await draw(); refresh();
  };
  link();
  const sheet = openSheet('Invoice', [img, h('label', {}, 'Customer WhatsApp number'), phone, h('div', { style: 'margin-top:12px' }, pay),
    h('div', { class: 'foot' }, send, h('button', { class: 'ghost', onclick: share }, 'Share picture'), h('button', { class: 'ghost', onclick: () => sheet.close() }, 'Done'))]);
  await draw();
}

// ---------- bake list ----------
views.bake = async () => {
  const today = todayLocal();
  const [orders, recipes, products] = await Promise.all([q(sb.from('reservations').select('*, reservation_items(*)').eq('status', 'open').gte('due_date', today).order('due_date')), loadRecipes(), q(sb.from('products').select('*'))]);
  const rById = Object.fromEntries(recipes.map(r => [r.id, r])), pById = Object.fromEntries(products.map(p => [p.id, p]));
  const days = {};
  for (const o of orders) for (const it of o.reservation_items) { const p = pById[it.product_id]; ((days[o.due_date] ||= {})[p.recipe_id] ||= 0); days[o.due_date][p.recipe_id] += it.quantity * p.jars_per_unit; }
  const out = [pageHead('What to bake'), h('p', { class: 'muted' }, 'Everything in your open orders from today on, by day.')];
  const batchesByRecipe = {};
  for (const [d, rs] of Object.entries(days)) {
    out.push(h('div', { class: 'card' }, h('b', {}, dayName(d)),
      h('table', {}, Object.entries(rs).map(([rid, jars]) => { const r = rById[rid], batches = Math.ceil(jars / num(r.jars_per_batch)); (batchesByRecipe[rid] ||= 0); batchesByRecipe[rid] += batches;
        return h('tr', {}, h('td', {}, r.name), h('td', { class: 'num' }, h('b', {}, `${jars} jar${jars === 1 ? '' : 's'}`)), h('td', { class: 'num muted' }, `${batches} batch${batches > 1 ? 'es' : ''}`)); }))));
  }
  if (!Object.keys(days).length) return [...out, emptyState('bake', 'Nothing to bake', 'New orders add themselves here.')];
  // ingredients shopping total across all upcoming days
  const need = {};
  for (const [rid, batches] of Object.entries(batchesByRecipe)) { const r = rById[rid]; for (const l of r.lines) { const b = toBase(num(l.quantity), l.unit, l.ingredients.base_unit); if (b == null) continue; const n = (need[l.ingredients.name] ||= { qty: 0, unit: l.ingredients.base_unit, cost: num(l.ingredients.cost_per_base) }); n.qty += b * batches; } }
  out.push(h('h3', {}, 'Ingredients needed for all the batches above'), h('div', { class: 'card' }, h('table', {}, Object.entries(need).map(([n, v]) => h('tr', {}, h('td', {}, n), h('td', { class: 'num' }, v.unit === 'pcs' ? `${v.qty} pcs` : v.qty >= 1000 ? `${(v.qty / 1000).toFixed(2)} ${v.unit === 'g' ? 'kg' : 'l'}` : `${Math.round(v.qty)} ${v.unit}`), h('td', { class: 'num muted' }, rm(v.qty * v.cost)))))));
  return out;
};

start();
