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
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(kid));
  return e;
}
function toast(msg) { document.querySelector('.toast')?.remove(); const t = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); }
function unitSelect(sel) { return h('select', {}, Object.keys(UNITS).map(u => h('option', { value: u, selected: u === sel }, u))); }
// quantity in unit -> amount in the ingredient's base unit; null when units don't match
function toBase(q, unit, baseUnit) {
  const u = UNITS[unit]; if (!u || BASE[u[0]] !== baseUnit) return null;
  return q * u[1];
}
function guessBase(unit) { return BASE[(UNITS[unit] || ['c'])[0]]; }
const $app = document.getElementById('app');
let ingredientsCache = [];

function modal(title, body, onSave, saveLabel = 'Save') {
  const bg = h('div', { class: 'modal-bg' });
  const close = () => bg.remove();
  const save = h('button', { onclick: async () => { save.disabled = true; try { if (await onSave() !== false) { close(); if (!document.querySelector('.toast')) toast('Saved'); } } catch (e) { toast(friendlyError(e)); } save.disabled = false; } }, saveLabel);
  bg.append(h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', {}, title), body, h('div', { class: 'row', style: 'margin-top:14px' }, save, h('button', { class: 'ghost', onclick: close }, 'Cancel'))));
  document.body.append(bg);
  // tie each label to the field right after it, so screen readers and tapping the label both work
  bg.querySelectorAll('label').forEach(l => { const f = l.nextElementSibling; if (f && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) { f.id ||= 'f' + Math.random().toString(36).slice(2, 9); l.htmlFor = f.id; } });
  bg.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  return close;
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
function ingredientDatalist() { return h('datalist', { id: 'ings' }, ingredientsCache.map(i => h('option', { value: i.name }))); }
async function ingredientByName(name, unit) {
  name = name.trim();
  let ing = ingredientsCache.find(i => i.name.toLowerCase() === name.toLowerCase());
  if (!ing) {
    ing = (await q(sb.from('ingredients').insert({ name, base_unit: guessBase(unit) }).select())) [0];
    ingredientsCache.push(ing);
  }
  return ing;
}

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
const TABS = [['orders', 'Orders'], ['bake', 'Bake list'], ['recipes', 'Recipes'], ['products', 'Products'], ['invoices', 'Invoices'], ['ingredients', 'Ingredients']];
const views = {};
let started = false;
async function start() {
  if (!started) { started = true; offlineBanner(); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginScreen();
  await loadIngredients();
  window.addEventListener('hashchange', route);
  route();
}
async function route() {
  const tab = (location.hash.slice(1) || 'orders');
  const main = h('main', {}, 'Loading…');
  $app.replaceChildren(
    h('header', {}, h('img', { src: 'logo.webp', alt: "Aleya's Oven logo", width: 44, height: 44 }), h('div', {}, h('div', { class: 'title' }, "Aleya's Oven"), h('div', { class: 'tag' }, 'Your sweet escape')), h('div', { class: 'sp' }), h('button', { class: 'ghost small', style: 'background:#fff', onclick: async () => { await sb.auth.signOut(); loginScreen(); } }, 'Log out')),
    h('nav', { 'aria-label': 'Main' }, TABS.map(([k, label]) => h('a', { href: '#' + k, class: k === tab ? 'on' : '', 'aria-current': k === tab ? 'page' : null }, label))),
    main);
  try { main.replaceChildren(...(await (views[tab] || views.orders)()).flat(Infinity).filter(x => x != null && x !== false)); } catch (e) { main.replaceChildren(h('p', { class: 'warn' }, 'Something went wrong: ' + e.message)); }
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
views.ingredients = async () => {
  await loadIngredients();
  const rows = ingredientsCache.map(i => h('tr', {}, h('td', {}, i.name), h('td', { class: 'num' }, num(i.cost_per_base) ? `${rm(num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100))} / ${i.base_unit === 'pcs' ? 'pc' : '100' + i.base_unit}` : h('span', { class: 'warn' }, 'no price')),
    h('td', { class: 'num' }, h('button', { class: 'small ghost', onclick: () => editIngredient(i) }, 'Edit'))));
  return [h('h2', {}, 'Ingredients'), h('p', { class: 'muted' }, 'Prices update by themselves when you save an invoice. Latest invoice wins.'), h('div', { class: 'card' }, h('table', {}, rows.length ? rows : h('tr', {}, h('td', {}, 'Nothing yet. Add an invoice or a recipe.'))))];
};
function editIngredient(i) {
  const name = h('input', { value: i.name });
  const price = h('input', { type: 'number', step: '0.01', value: (num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100)).toFixed(2) });
  modal('Edit ingredient', h('div', {}, h('label', {}, 'Name'), name, h('label', {}, `Price in RM per ${i.base_unit === 'pcs' ? 'piece' : '100 ' + i.base_unit}`), price,
    h('button', { class: 'del small', style: 'margin-top:12px', onclick: async () => { if (confirm('Delete this ingredient?')) { const { error } = await sb.from('ingredients').delete().eq('id', i.id); if (error) toast('It is used in a recipe, remove it there first.'); else { refresh(); document.querySelector('.modal-bg')?.remove(); } } } }, 'Delete')),
    async () => { await q(sb.from('ingredients').update({ name: name.value.trim(), cost_per_base: num(price.value) / (i.base_unit === 'pcs' ? 1 : 100), updated_at: new Date().toISOString() }).eq('id', i.id)); refresh(); });
}

views.recipes = async () => {
  await loadIngredients();
  const recipes = await loadRecipes();
  return [h('div', { class: 'row between' }, h('h2', {}, 'Recipes'), h('button', { onclick: () => editRecipe() }, '+ New recipe')),
    ...recipes.map(r => h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('b', {}, r.name), h('button', { class: 'small ghost', onclick: () => editRecipe(r) }, 'Edit')),
      h('div', { class: 'muted' }, `Makes ${r.jars_per_batch} jars per batch`),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Cost per jar'), h('div', { class: 'big' }, rm(r.jarCost))), h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Cost per batch'), h('div', {}, rm(r.batchCost)))),
      h('div', { class: 'muted' }, `Ingredients ${rm(r.ingredientCost)} · Packaging ${rm(num(r.packaging_per_jar) * num(r.jars_per_batch))} · Utilities ${rm(r.utilities_per_batch)} · Labour ${rm(r.labour_per_batch)}`),
      r.missing.map(m => h('div', { class: 'warn' }, '⚠ ' + m)))),
    recipes.length ? null : h('p', { class: 'muted' }, 'No recipes yet.')];
};
const priceLabel = i => num(i.cost_per_base) ? `RM ${(num(i.cost_per_base) * (i.base_unit === 'pcs' ? 1 : 100)).toFixed(2)} / ${i.base_unit === 'pcs' ? 'pc' : '100' + i.base_unit}` : 'no price yet';
const NEW_ING = '__new__';
function lineRow(container, l = {}, kind = 'recipe') {
  const qty = h('input', { type: 'number', step: 'any', min: 0, placeholder: 'Qty', value: l.quantity ?? '' });
  const unit = unitSelect(l.unit || 'g');
  const total = h('input', { type: 'number', step: '0.01', min: 0, placeholder: 'Total RM', value: l.line_total ?? '' });
  let getName, nameEl;
  if (kind === 'recipe') {
    // dropdown of ingredients already known (from invoices or other recipes); "New ingredient" lets you type a name
    const known = ingredientsCache.find(i => i.name.toLowerCase() === (l.name || '').trim().toLowerCase());
    const sel = h('select', {}, h('option', { value: '', selected: !l.name }, 'Choose ingredient…'),
      ingredientsCache.map(i => h('option', { value: i.name, selected: known?.id === i.id }, `${i.name} (${priceLabel(i)})`)),
      h('option', { value: NEW_ING, selected: !!l.name && !known }, '+ New ingredient…'));
    const typed = h('input', { placeholder: 'New ingredient name', value: !known ? (l.name || '') : '' });
    const sync = () => { typed.style.display = sel.value === NEW_ING ? '' : 'none'; };
    sel.onchange = () => {
      sync(); if (sel.value === NEW_ING) typed.focus();
      const ing = ingredientsCache.find(i => i.name === sel.value);
      if (ing && guessBase(unit.value) !== ing.base_unit) unit.value = ing.base_unit; // g for flour, ml for milk, pcs for eggs
    };
    sync();
    nameEl = h('div', { class: 'ingname' }, sel, typed);
    getName = () => (sel.value === NEW_ING ? typed.value : sel.value).trim();
  } else {
    const name = h('input', { list: 'ings', placeholder: 'Ingredient', value: l.name || '' });
    nameEl = name; getName = () => name.value.trim();
  }
  const row = h('div', { class: 'line' + (kind === 'invoice' ? ' inv' : '') }, nameEl, qty, unit, kind === 'invoice' ? total : null, h('button', { class: 'del small', onclick: () => row.remove() }, '✕'));
  row.get = () => ({ name: getName(), quantity: num(qty.value), unit: unit.value, line_total: num(total.value) });
  container.append(row);
  return row;
}
async function editRecipe(r) {
  const f = {
    name: h('input', { value: r?.name || '' }), jars: h('input', { type: 'number', step: 'any', value: r?.jars_per_batch ?? 12 }),
    pack: h('input', { type: 'number', step: '0.01', value: r?.packaging_per_jar ?? 0 }), util: h('input', { type: 'number', step: '0.01', value: r?.utilities_per_batch ?? 0 }),
    lab: h('input', { type: 'number', step: '0.01', value: r?.labour_per_batch ?? 0 }), notes: h('textarea', { rows: 3 }, r?.notes || '') };
  const lines = h('div');
  (r?.lines || []).forEach(l => lineRow(lines, { name: l.ingredients.name, quantity: l.quantity, unit: l.unit }));
  if (!r) lineRow(lines);
  const body = h('div', {}, ingredientDatalist(), h('label', {}, 'Recipe name'), f.name, h('label', {}, 'Jars one batch makes'), f.jars,
    h('label', {}, 'Ingredients (quantity and unit for one batch)'), lines, h('button', { class: 'ghost small', onclick: () => lineRow(lines) }, '+ Add ingredient'),
    h('label', {}, 'Packaging per jar (jar, lid, label, sticker) RM'), f.pack, h('label', {}, 'Gas / electricity per batch RM'), f.util, h('label', {}, 'Your labour per batch RM'), f.lab, h('label', {}, 'Notes'), f.notes);
  modal(r ? 'Edit recipe' : 'New recipe', body, async () => {
    if (!f.name.value.trim()) { toast('Give the recipe a name'); return false; }
    const rec = { name: f.name.value.trim(), jars_per_batch: num(f.jars.value) || 1, packaging_per_jar: num(f.pack.value), utilities_per_batch: num(f.util.value), labour_per_batch: num(f.lab.value), notes: f.notes.value };
    const id = r ? (await q(sb.from('recipes').update(rec).eq('id', r.id)), r.id) : (await q(sb.from('recipes').insert(rec).select()))[0].id;
    await q(sb.from('recipe_ingredients').delete().eq('recipe_id', id));
    const rows = [];
    for (const row of [...lines.children]) { const v = row.get(); if (v.name && v.quantity) rows.push({ recipe_id: id, ingredient_id: (await ingredientByName(v.name, v.unit)).id, quantity: v.quantity, unit: v.unit }); }
    if (rows.length) await q(sb.from('recipe_ingredients').insert(rows));
    refresh();
  });
  if (r) lines.parentNode.append(h('button', { class: 'del small', style: 'margin-top:12px', onclick: async () => { if (confirm('Delete this recipe?')) { const { error } = await sb.from('recipes').delete().eq('id', r.id); if (error) toast('A product uses this recipe, remove that first.'); else { document.querySelector('.modal-bg')?.remove(); refresh(); } } } }, 'Delete recipe'));
}

views.products = async () => {
  const [recipes, products] = await Promise.all([loadRecipes(), q(sb.from('products').select('*').order('name'))]);
  const rcost = Object.fromEntries(recipes.map(r => [r.id, r]));
  return [h('div', { class: 'row between' }, h('h2', {}, 'Products'), h('button', { onclick: () => editProduct(null, recipes) }, '+ New product')),
    h('p', { class: 'muted' }, 'What you sell: a single jar, or a bundle of jars. Margin = profit as a share of the selling price.'),
    products.length ? null : h('p', { class: 'muted' }, 'No products yet. Add a recipe first, then tap “+ New product” to set a jar or bundle price.'),
    ...products.map(p => {
      const cost = rcost[p.recipe_id].jarCost * p.jars_per_unit, profit = num(p.price) - cost, margin = num(p.price) ? profit / num(p.price) * 100 : 0;
      return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', {}, p.name), h('button', { class: 'small ghost', onclick: () => editProduct(p, recipes) }, 'Edit')),
        h('div', { class: 'muted' }, `${p.jars_per_unit} jar${p.jars_per_unit > 1 ? 's' : ''} of ${rcost[p.recipe_id].name}`),
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Cost'), h('div', { class: 'big' }, rm(cost))), h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Price'), h('div', { class: 'big' }, rm(p.price))),
          h('div', { class: 'grow' }, h('div', { class: 'muted' }, 'Profit'), h('div', { class: 'big', style: `color:${profit < 0 ? 'var(--bad)' : 'var(--ok)'}` }, `${rm(profit)} (${margin.toFixed(0)}%)`))),
        h('div', { class: 'muted' }, `For 30% margin sell at ${rm(cost / 0.7)}, for 50% at ${rm(cost / 0.5)}`));
    })];
};
function editProduct(p, recipes) {
  if (!recipes.length) return toast('Add a recipe first');
  const f = { name: h('input', { value: p?.name || '' }), recipe: h('select', {}, recipes.map(r => h('option', { value: r.id, selected: r.id === p?.recipe_id }, r.name))),
    jars: h('input', { type: 'number', value: p?.jars_per_unit ?? 1 }), price: h('input', { type: 'number', step: '0.01', value: p?.price ?? '' }) };
  modal(p ? 'Edit product' : 'New product', h('div', {}, h('label', {}, 'Name (e.g. Choc Chip jar, Bundle of 3)'), f.name, h('label', {}, 'Recipe'), f.recipe, h('label', {}, 'Jars in one unit (1 for a jar, 3 for a bundle of 3)'), f.jars, h('label', {}, 'Selling price RM'), f.price), async () => {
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
  return [h('div', { class: 'row between' }, h('h2', {}, 'Invoices'), h('button', { onclick: () => editInvoice() }, '+ Add invoice')),
    ...invs.map(i => h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', {}, `${i.supplier || 'Invoice'} · ${i.invoice_date}`), h('b', {}, rm(i.total))),
      h('div', { class: 'muted' }, i.invoice_items.map(x => `${x.ingredients?.name || x.description} ${x.quantity}${x.unit} ${rm(x.line_total)}`).join(' · ')),
      h('div', { class: 'row', style: 'margin-top:6px' }, i.image_path ? h('button', { class: 'small ghost', onclick: async () => { const { data } = await sb.storage.from('invoices').createSignedUrl(i.image_path, 300); window.open(data.signedUrl, '_blank'); } }, 'View photo') : null,
        h('button', { class: 'small del', onclick: async () => { if (confirm('Delete this invoice? Ingredient prices stay as they are.')) { await q(sb.from('invoices').delete().eq('id', i.id)); refresh(); } } }, 'Delete')))),
    invs.length ? null : h('p', { class: 'muted' }, 'No invoices yet. Add a photo or screenshot and Claude will read it for you.')];
};
function editInvoice() {
  let image = null;
  const f = { supplier: h('input'), date: h('input', { type: 'date', value: todayLocal() }), total: h('input', { type: 'number', step: '0.01' }) };
  const lines = h('div'); lineRow(lines, {}, 'invoice');
  const status = h('div', { class: 'muted' });
  const file = h('input', { type: 'file', accept: 'image/*', onchange: async () => {
    if (!file.files[0]) return;
    status.textContent = 'Reading invoice…';
    try {
      image = await shrinkImage(file.files[0]);
      const { data, error } = await sb.functions.invoke('read-invoice', { body: { image: image.b64, media_type: 'image/jpeg' } });
      if (error) throw error;
      if (data.error) throw new Error(data.error);
      f.supplier.value = data.supplier || ''; if (data.date) f.date.value = data.date; f.total.value = data.total ?? '';
      lines.replaceChildren(); (data.items || []).forEach(it => lineRow(lines, { name: it.name, quantity: it.quantity, unit: UNITS[it.unit] ? it.unit : 'pcs', line_total: it.line_total }, 'invoice'));
      status.textContent = 'Please check every line below, fix anything wrong, then save.';
    } catch (e) { status.textContent = 'Could not read it automatically (' + e.message + '). You can type it in instead.'; }
  } });
  modal('Add invoice', h('div', {}, ingredientDatalist(), h('label', {}, 'Photo or screenshot (optional, Claude fills the form)'), file, status, h('label', {}, 'Supplier'), f.supplier, h('label', {}, 'Date'), f.date,
    h('label', {}, 'Items: name, quantity, unit, total price for that line'), lines, h('button', { class: 'ghost small', onclick: () => lineRow(lines, {}, 'invoice') }, '+ Add item'), h('label', {}, 'Invoice total RM (leave blank to add up the lines)'), f.total), async () => {
    const items = [...lines.children].map(r => r.get()).filter(x => x.name && x.quantity);
    if (!items.length) { toast('Add at least one item'); return false; }
    if (!f.date.value) { toast('Pick the invoice date'); return false; }
    let path = null;
    if (image) { path = `${crypto.randomUUID()}.jpg`; const { error } = await sb.storage.from('invoices').upload(path, image.blob, { contentType: 'image/jpeg' }); if (error) { toast(error.message); path = null; } }
    const total = num(f.total.value) || items.reduce((s, x) => s + x.line_total, 0);
    const inv = (await q(sb.from('invoices').insert({ supplier: f.supplier.value.trim(), invoice_date: f.date.value, total, image_path: path }).select()))[0];
    const warn = [];
    const rows = [];
    for (const it of items) {
      const ing = await ingredientByName(it.name, it.unit);
      rows.push({ invoice_id: inv.id, ingredient_id: ing.id, description: it.name, quantity: it.quantity, unit: it.unit, line_total: it.line_total });
      const b = toBase(it.quantity, it.unit, ing.base_unit);
      if (b && it.line_total) await q(sb.from('ingredients').update({ cost_per_base: it.line_total / b, updated_at: new Date().toISOString() }).eq('id', ing.id));
      else warn.push(it.name);
    }
    await q(sb.from('invoice_items').insert(rows));
    toast(warn.length ? `Saved. No price update for: ${warn.join(', ')} (unit or price missing)` : 'Saved, ingredient prices updated');
    refresh();
  });
}

// ---------- orders ----------
views.orders = async () => {
  const sel = '*, reservation_items(*, products(name, jars_per_unit))';
  const [open, done, products] = await Promise.all([q(sb.from('reservations').select(sel).eq('status', 'open').order('due_date')),
    q(sb.from('reservations').select(sel).eq('status', 'done').order('due_date', { ascending: false }).limit(10)), q(sb.from('products').select('*').eq('active', true).order('name'))]);
  const card = o => {
    const total = o.reservation_items.reduce((s, i) => s + i.quantity * num(i.unit_price), 0);
    return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', {}, o.customer_name), h('span', {}, o.due_date)),
      h('div', { class: 'muted' }, o.reservation_items.map(i => `${i.quantity} × ${i.products.name}`).join(', ')),
      h('div', { class: 'row', style: 'margin:6px 0' }, h('span', { class: 'pill ' + o.fulfilment }, o.fulfilment === 'delivery' ? 'Delivery' : 'Pick up: ' + (o.pickup_location || 'Sini Mart')), h('span', { class: 'pill ' + o.payment_status }, { unpaid: 'Unpaid', deposit_paid: 'Deposit ' + rm(o.deposit_amount), paid: 'Paid' }[o.payment_status]),
        h('b', { style: 'margin-left:auto' }, rm(total)), o.payment_status === 'deposit_paid' ? h('span', { class: 'muted' }, `balance ${rm(total - num(o.deposit_amount))}`) : null),
      o.fulfilment === 'delivery' && o.delivery_address ? h('div', { class: 'muted' }, '📍 ' + o.delivery_address) : null, o.notes ? h('div', { class: 'muted' }, '📝 ' + o.notes) : null,
      h('div', { class: 'row' }, h('button', { class: 'small ghost', onclick: () => editOrder(o, products) }, 'Edit'),
        o.status === 'open' ? h('button', { class: 'small', onclick: async () => { await q(sb.from('reservations').update({ status: 'done' }).eq('id', o.id)); refresh(); } }, 'Mark done') : h('button', { class: 'small ghost', onclick: async () => { await q(sb.from('reservations').update({ status: 'open' }).eq('id', o.id)); refresh(); } }, 'Reopen')));
  };
  return [h('div', { class: 'row between' }, h('h2', {}, 'Orders'), h('button', { onclick: () => editOrder(null, products) }, '+ New reservation')),
    open.length ? open.map(card) : h('p', { class: 'muted' }, 'No open reservations yet. Tap “+ New reservation” when a customer orders.'), done.length ? h('h3', {}, 'Recently done') : null, done.map(card)];
};
function editOrder(o, products) {
  if (!products.length) return toast('Add a product first (Products tab)');
  const f = { name: h('input', { value: o?.customer_name || '' }), phone: h('input', { type: 'tel', value: o?.phone || '' }), date: h('input', { type: 'date', value: o?.due_date || '' }),
    ful: h('select', {}, [['pickup', 'Customer picks up'], ['delivery', 'I deliver']].map(([v, t]) => h('option', { value: v, selected: v === (o?.fulfilment || 'pickup') }, t))),
    loc: h('input', { value: o?.pickup_location ?? 'Sini Mart' }), addr: h('textarea', { rows: 2 }, o?.delivery_address || ''),
    pay: h('select', {}, [['unpaid', 'Unpaid'], ['deposit_paid', 'Deposit paid'], ['paid', 'Fully paid']].map(([v, t]) => h('option', { value: v, selected: v === (o?.payment_status || 'unpaid') }, t))),
    dep: h('input', { type: 'number', step: '0.01', value: o?.deposit_amount ?? 0 }), notes: h('textarea', { rows: 2 }, o?.notes || '') };
  const items = h('div');
  const addItem = it => { const p = h('select', {}, products.map(x => h('option', { value: x.id, selected: x.id === it?.product_id }, `${x.name} (${rm(x.price)})`))), qn = h('input', { type: 'number', min: 1, value: it?.quantity ?? 1 });
    const row = h('div', { class: 'line', style: 'grid-template-columns:3fr 1fr auto' }, p, qn, h('button', { class: 'del small', onclick: () => row.remove() }, '✕')); row.get = () => ({ product_id: p.value, quantity: parseInt(qn.value) || 1 }); items.append(row); };
  (o?.reservation_items || []).forEach(addItem); if (!o) addItem();
  const locBox = h('div'), addrBox = h('div');
  const sync = () => { const d = f.ful.value === 'delivery'; locBox.style.display = d ? 'none' : ''; addrBox.style.display = d ? '' : 'none'; };
  f.ful.onchange = sync;
  locBox.append(h('label', {}, 'Pick up at'), f.loc); addrBox.append(h('label', {}, 'Delivery address'), f.addr); sync();
  modal(o ? 'Edit reservation' : 'New reservation', h('div', {}, h('label', {}, 'Customer'), f.name, h('label', {}, 'Phone / WhatsApp'), f.phone, h('label', {}, 'Needed on'), f.date, h('label', {}, 'Cookies'), items,
    h('button', { class: 'ghost small', onclick: () => addItem() }, '+ Add item'), h('label', {}, 'Pick up or delivery'), f.ful, locBox, addrBox, h('label', {}, 'Payment'), f.pay, h('label', {}, 'Deposit paid RM'), f.dep, h('label', {}, 'Notes'), f.notes), async () => {
    if (!f.name.value.trim() || !f.date.value) { toast('Customer and date are needed'); return false; }
    const orderTotal = [...items.children].reduce((t, r) => { const v = r.get(), p = products.find(x => x.id === v.product_id); return t + v.quantity * num(p?.price); }, 0);
    if (num(f.dep.value) < 0 || (f.pay.value === 'deposit_paid' && num(f.dep.value) > orderTotal)) { toast('The deposit is more than the order total. Please check it.'); return false; }
    const rec = { customer_name: f.name.value.trim(), phone: f.phone.value, due_date: f.date.value, fulfilment: f.ful.value, pickup_location: f.loc.value, delivery_address: f.addr.value, payment_status: f.pay.value, deposit_amount: num(f.dep.value), notes: f.notes.value };
    const id = o ? (await q(sb.from('reservations').update(rec).eq('id', o.id)), o.id) : (await q(sb.from('reservations').insert(rec).select()))[0].id;
    await q(sb.from('reservation_items').delete().eq('reservation_id', id));
    const rows = [...items.children].map(r => r.get()).map(x => ({ reservation_id: id, ...x, unit_price: num(products.find(p => p.id === x.product_id).price) }));
    await q(sb.from('reservation_items').insert(rows)); refresh();
  });
  if (o) items.parentNode.append(h('button', { class: 'del small', style: 'margin-top:12px', onclick: async () => { if (confirm('Cancel and remove this reservation?')) { await q(sb.from('reservations').delete().eq('id', o.id)); document.querySelector('.modal-bg')?.remove(); refresh(); } } }, 'Delete reservation'));
}

// ---------- bake list ----------
views.bake = async () => {
  const today = todayLocal();
  const [orders, recipes, products] = await Promise.all([q(sb.from('reservations').select('*, reservation_items(*)').eq('status', 'open').gte('due_date', today).order('due_date')), loadRecipes(), q(sb.from('products').select('*'))]);
  const rById = Object.fromEntries(recipes.map(r => [r.id, r])), pById = Object.fromEntries(products.map(p => [p.id, p]));
  const days = {};
  for (const o of orders) for (const it of o.reservation_items) { const p = pById[it.product_id]; ((days[o.due_date] ||= {})[p.recipe_id] ||= 0); days[o.due_date][p.recipe_id] += it.quantity * p.jars_per_unit; }
  const out = [h('h2', {}, 'What to bake'), h('p', { class: 'muted' }, 'Totals of open reservations from today on, by date.')];
  const batchesByRecipe = {};
  for (const [d, rs] of Object.entries(days)) {
    out.push(h('div', { class: 'card' }, h('b', {}, new Date(d + 'T00:00').toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'short' })),
      h('table', {}, Object.entries(rs).map(([rid, jars]) => { const r = rById[rid], batches = Math.ceil(jars / num(r.jars_per_batch)); (batchesByRecipe[rid] ||= 0); batchesByRecipe[rid] += batches;
        return h('tr', {}, h('td', {}, r.name), h('td', { class: 'num' }, `${jars} jars`), h('td', { class: 'num muted' }, `${batches} batch${batches > 1 ? 'es' : ''}`)); }))));
  }
  if (!Object.keys(days).length) return [...out, h('p', { class: 'muted' }, 'Nothing to bake yet.')];
  // ingredients shopping total across all upcoming days
  const need = {};
  for (const [rid, batches] of Object.entries(batchesByRecipe)) { const r = rById[rid]; for (const l of r.lines) { const b = toBase(num(l.quantity), l.unit, l.ingredients.base_unit); if (b == null) continue; const n = (need[l.ingredients.name] ||= { qty: 0, unit: l.ingredients.base_unit, cost: num(l.ingredients.cost_per_base) }); n.qty += b * batches; } }
  out.push(h('h3', {}, 'Ingredients needed for all the batches above'), h('div', { class: 'card' }, h('table', {}, Object.entries(need).map(([n, v]) => h('tr', {}, h('td', {}, n), h('td', { class: 'num' }, v.unit === 'pcs' ? `${v.qty} pcs` : v.qty >= 1000 ? `${(v.qty / 1000).toFixed(2)} ${v.unit === 'g' ? 'kg' : 'l'}` : `${Math.round(v.qty)} ${v.unit}`), h('td', { class: 'num muted' }, rm(v.qty * v.cost)))))));
  return out;
};

start();
