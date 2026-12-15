import { db, save } from './store.js';
import { addRender, busy } from './app.js';
import { $, $$, esc, eur, uid, today, addDays, wdOf, fmtDay, toast, words, de, daysUntil } from './util.js';
import { prettyAmount } from './shopmath.js';
import { askJSON, aiMsg, hasKey } from './claude.js';
import { showBridge } from './bridge.js';
import { listen } from './native.js';

export const CATS = ['Obst & Gemüse', 'Fleisch & Fisch', 'Kühlregal', 'Brot & Trockenware', 'Konserven & Vorrat', 'Tiefkühl', 'Getränke', 'Drogerie & Haushalt', 'Sonstiges'];
const STORES = ['Aldi', 'Kaufland'];
let storeFilter = 'Alle';

/** Fügt Artikel hinzu, ohne Doppelte (gleicher Name im selben Einkauf). Gibt die Anzahl neuer Einträge zurück. */
export function addShopItems(items) {
  let n = 0;
  items.forEach(it => {
    const name = String(it.name || '').trim(); if (!name) return;
    const trip = it.trip || '';
    const ex = live().find(x => !x.done && x.name.toLowerCase() === name.toLowerCase() && (x.trip || '') === trip);
    if (ex) { if (it.amount && !ex.amount) { ex.amount = it.amount; touch(ex); } return; }
    db.shop.push(touch({ id: uid(), name, amount: it.amount || '', cat: it.cat || guessCat(name), done: false, trip, src: it.src || '' }));
    n++;
  });
  if (n) save();
  return n;
}
/** Änderung für den Familien-Abgleich vormerken. */
const touch = x => { x.updated = Date.now(); x.dirty = true; return x; };
/** Einträge ohne die zum Löschen vorgemerkten. */
export const live = () => db.shop.filter(x => !x.deleted);
export const removeItem = x => { if (db.settings.sync) { x.deleted = true; touch(x); } else db.shop = db.shop.filter(s => s !== x); };
const CAT_HINTS = [
  ['Tiefkühl', /tiefkühl|^tk[- ]|gefror/i],
  ['Konserven & Vorrat', /thunfisch|dose|passierte|gehackte tomaten|kokosmilch|honig|kakao|brühe|marmelade|öl\b|essig|gewürz/i],
  ['Kühlregal', /milch|joghurt|quark|käse|butter|sahne|schmand|\beier?\b|skyr|frischkäse|mozzarella|feta|parmesan|tofu|gnocchi|pizzateig|kochschinken|aufschnitt/i],
  ['Obst & Gemüse', /apfel|äpfel|banane|beere|tomate|gurke|paprika|salat|zwiebel|knoblauch|kartoffel|möhre|karotte|brokkoli|zucchini|champignon|pilz|obst|gemüse|zitrone|spinat|kohl|lauch|avocado|birne|traube|kürbis|aubergine|mais|erbsen|süßkartoffel|rucola|frühlingszwiebel|sellerie|ingwer|petersilie|basilikum|schnittlauch|dill|kräuter|radieschen|fenchel|mango|orange|kiwi|ananas|blumenkohl|rosenkohl|spargel|rote bete/i],
  ['Fleisch & Fisch', /hähnchen|huhn|pute|rind|schwein|hack|fleisch|lachs|fisch|wurst|schinken|filet/i],
  ['Brot & Trockenware', /brot|brötchen|toast|nudel|pasta|penne|spaghetti|reis|hafer|müsli|mehl|linsen|couscous|bulgur|wrap/i],
  ['Getränke', /wasser|saft|kaffee|tee|cola|bier|getränk/i],
  ['Drogerie & Haushalt', /papier|spül|seife|zahn|shampoo|müll|tücher|waschmittel/i]
];
export const guessCat = n => (CAT_HINTS.find(([, re]) => re.test(n)) || ['Sonstiges'])[0];

/* ---------- Zwei Einkäufe pro Woche ---------- */
/** Einkaufstage, 0 = Montag. */
export const shopDays = () => (db.settings.shopDays?.length ? db.settings.shopDays : [0, 3]).slice().sort((a, b) => a - b);
/** Zu welchem Einkauf gehört ein Kochtag: der letzte Einkaufstag davor oder am selben Tag. Gibt dessen Datum zurück. */
export function tripFor(date) {
  const d = shopDays(); const wd = wdOf(date);
  let best = d.filter(s => s <= wd).pop(); if (best == null) best = d[d.length - 1];
  return addDays(date, -((wd - best + 7) % 7));
}
/** Was lange hält, wird einmal beim ersten Einkauf gekauft. */
export const LASTING = new Set(['Brot & Trockenware', 'Konserven & Vorrat', 'Tiefkühl', 'Getränke', 'Drogerie & Haushalt']);
/** Haltbar = beim ersten Einkauf mitnehmen. Brot und Unbekanntes gelten als frisch und kommen zum Einkauf vor dem Kochtag. */
export const isLasting = (name, cat) => LASTING.has(cat) && !(cat === 'Brot & Trockenware' && /brot|brötchen|toast|wrap|baguette|brezel|tortilla/i.test(name));
let tripSel = null;
/** Hinzugefügtes landet im gerade gewählten Einkauf. */
const curTrip = () => (tripSel && tripSel !== 'alle' ? tripSel : '');
const tripLabel = t => new Date(t + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric' });

function matches(name) {
  const o = db.offers?.items || []; const ws = words(name); if (!ws.length) return [];
  return o.filter(x => { const n = String(x.name).toLowerCase(); return ws.some(w => n.includes(w)); }).sort((a, b) => a.price - b.price).slice(0, 3);
}

let tripDay = null;
function renderShop() {
  const t0 = today();
  // Was bei einem vergangenen Einkauf liegen geblieben ist, ist jetzt fällig: auf heute legen.
  let rolled = 0;
  live().forEach(x => { if (!x.done && x.trip && x.trip < t0) { x.trip = t0; touch(x); rolled++; } });
  if (rolled) save();
  const all = live();
  // Einkäufe zur Auswahl: heute und kommende; vergangene nur noch unter „Alle“.
  const trips = [...new Set(all.map(x => x.trip).filter(t => t && t >= t0))].sort();
  // Neuer Tag: Auswahl zurücksetzen, damit oben nicht der Einkauf von gestern steht.
  if (tripDay !== t0) { tripDay = t0; if (tripSel !== 'alle') tripSel = null; }
  if (tripSel !== 'alle' && !trips.includes(tripSel)) tripSel = trips[0] || null;
  $('#s-trips').hidden = trips.length < 2;
  $('#s-trips').innerHTML = trips.map(t => `<button type="button" data-trip="${t}" aria-pressed="${tripSel === t}">${t === today() ? 'Heute' : tripLabel(t)} · ${all.filter(x => x.trip === t && !x.done).length}</button>`).join('') + `<button type="button" data-trip="alle" aria-pressed="${tripSel === 'alle'}">Alle</button>`
    + (tripSel && tripSel !== 'alle' && tripSel !== today() && all.some(x => !x.done && x.trip === tripSel) ? `<button type="button" id="s-today">Auf heute legen</button>` : '');
  $$('[data-trip]').forEach(b => b.onclick = () => { tripSel = b.dataset.trip; renderShop(); });
  const mv = $('#s-today');
  if (mv) mv.onclick = () => {
    const xs = all.filter(x => !x.done && x.trip === tripSel);
    xs.forEach(x => { x.trip = today(); touch(x); });
    tripSel = today(); save(); renderShop(); toast(`${xs.length} ${xs.length === 1 ? 'Sache' : 'Sachen'} auf heute gelegt`);
  };
  const it = tripSel && tripSel !== 'alle' ? all.filter(x => !x.trip || x.trip === tripSel) : tripSel === 'alle' ? all : all.filter(x => !x.trip || x.trip >= t0 || !x.done);
  const box = $('#s-list');
  if (!it.length) { box.innerHTML = '<div class="empty">Die Liste ist leer. Sprich oder tipp oben etwas ein, oder lass sie aus dem Wochenplan erstellen.</div>'; }
  else {
    const open = it.filter(x => !x.done), done = it.filter(x => x.done);
    const groups = CATS.map(c => [c, open.filter(x => (x.cat || 'Sonstiges') === c)]).filter(([, xs]) => xs.length);
    if (done.length) groups.push(['Erledigt', done]);
    box.innerHTML = '<div class="list">' + groups.map(([c, xs]) => `<div class="group-h"><span>${esc(c)}</span><span>${xs.length}</span></div>` + xs.map(x => {
      const m = x.done ? [] : matches(x.name);
      return `<div class="item ${x.done ? 'done' : ''}"><input type="checkbox" class="chk" id="s-${x.id}" data-chk="${x.id}" ${x.done ? 'checked' : ''}>
        <label for="s-${x.id}" class="main" style="display:block;text-transform:none;letter-spacing:0;font-size:inherit;color:inherit;font-weight:inherit">
          <div class="t">${esc(x.name)}${x.amount ? ` <span class="amt">${esc(prettyAmount(x.amount))}</span>` : ''}${tripSel === 'alle' && x.trip ? ` <span class="chip mute">${tripLabel(x.trip).split(',')[0]}</span>` : ''}</div>
          ${m.length ? `<div class="chips">${m.map(o => `<span class="chip">${esc(o.store)} ${eur(o.price)}</span>`).join('')}</div>` : ''}
        </label><button type="button" class="del" data-srm="${x.id}" aria-label="Von der Liste nehmen">×</button></div>`;
    }).join('')).join('') + '</div>';
    box.querySelectorAll('[data-chk]').forEach(c => c.onchange = () => { const x = db.shop.find(s => s.id === c.dataset.chk); if (x) { x.done = c.checked; touch(x); save(); } });
    box.querySelectorAll('[data-srm]').forEach(b => b.onclick = () => { const x = db.shop.find(s => s.id === b.dataset.srm); if (x) { removeItem(x); save(); } });
  }
  $('#s-clear').hidden = !it.some(x => x.done);
  renderHead(it); renderCompare(); renderOffers();
}

/** Übersicht oben: was noch fehlt und wo es am günstigsten ist. */
function renderHead(it) {
  const open = it.filter(x => !x.done), done = it.length - open.length;
  const inOffer = open.filter(x => matches(x.name).length).length;
  const cats = [...new Set(open.map(x => x.cat || 'Sonstiges'))].length;
  $('#s-head').innerHTML = `<h3>${tripSel && tripSel !== 'alle' ? 'Einkauf ' + esc(tripLabel(tripSel)) : 'Einkaufsliste'}</h3>
    <div class="bignum"><b>${open.length}</b><span>${open.length === 1 ? 'Sache fehlt' : 'Sachen fehlen'}${cats > 1 ? ` · ${cats} Bereiche im Laden` : ''}</span></div>
    ${it.length ? `<div class="progress"><div class="bar"><div class="fill" style="width:${it.length ? done / it.length * 100 : 0}%"></div></div><span>${done} von ${it.length} im Wagen</span></div>` : ''}
    <div class="chips">${inOffer ? `<span class="chip">${inOffer} im Angebot</span>` : ''}${db.settings.sync ? '<span class="chip t">mit der Familie geteilt</span>' : ''}${db.mealplan?.shopping?.length ? '<span class="chip mute">aus dem Wochenplan</span>' : ''}</div>`;
}

function renderCompare() {
  const box = $('#s-compare'); const open = live().filter(x => !x.done); const O = db.offers?.items || [];
  if (!O.length || !open.length) { box.hidden = true; return; }
  const rows = STORES.map(st => {
    let n = 0, save_ = 0;
    open.forEach(x => {
      const ws = words(x.name); if (!ws.length) return;
      const o = O.filter(o => o.store.startsWith(st) && ws.some(w => String(o.name).toLowerCase().includes(w))).sort((a, b) => a.price - b.price)[0];
      if (o) { n++; if (o.oldPrice > o.price) save_ += o.oldPrice - o.price; }
    });
    return { st, n, save: save_ };
  }).filter(r => r.n).sort((a, b) => b.n - a.n || b.save - a.save);
  box.hidden = false;
  box.innerHTML = '<h3>Wo lohnt sich der Einkauf?</h3>' + (rows.length
    ? `<div class="list">${rows.map((r, i) => `<div class="item"><div class="main"><div class="t">${r.st}${i === 0 ? ' <span class="chip t">am meisten im Angebot</span>' : ''}</div><div class="s">${r.n} von ${open.length} Sachen im Angebot${r.save > 0 ? ` · spart ca. ${eur(r.save)}` : ''}</div></div></div>`).join('')}</div>`
    : '<p class="small muted">Für deine aktuelle Liste ist diese Woche nichts im Angebot.</p>');
}

function renderOffers() {
  const O = db.offers;
  $('#o-filter').innerHTML = ['Alle', ...STORES].map(s => `<button type="button" data-of="${s}" aria-pressed="${storeFilter === s}">${s}</button>`).join('');
  $$('[data-of]').forEach(b => b.onclick = () => { storeFilter = b.dataset.of; renderOffers(); });
  const list = $('#o-list');
  if (!O || !(O.items || []).length) {
    $('#o-meta').textContent = db.settings.plz ? `Für PLZ ${db.settings.plz}.` : 'Trag unter Zahnrad → Einstellungen deine Postleitzahl ein, die Angebote sind regional.';
    list.innerHTML = '<div class="empty">Noch keine Angebote. „Angebote suchen“ lässt Claude die aktuellen Prospekte von Aldi und Kaufland im Internet durchsuchen. Beim Wochenplan passiert das automatisch.</div>';
    return;
  }
  const age = daysUntil(O.updatedAt) * -1;
  $('#o-meta').textContent = `Gesucht ${age === 0 ? 'heute' : fmtDay(O.updatedAt)}${O.plz ? ' für PLZ ' + O.plz : ''}${O.note ? ' · ' + O.note : ''}. Ohne Gewähr, im Laden kann es abweichen.${age >= 7 ? ' Die Angebote sind über eine Woche alt.' : ''}`;
  const xs = O.items.filter(o => storeFilter === 'Alle' || o.store.startsWith(storeFilter));
  list.innerHTML = xs.length ? '<div class="list">' + xs.map((o, i) => `<div class="item"><div class="main"><div class="tag">${esc(o.store)}</div><div class="t">${esc(o.name)}</div><div class="s">${[o.unit, o.valid].filter(Boolean).map(esc).join(' · ')}</div></div><span class="num">${o.oldPrice ? `<span class="old">${eur(o.oldPrice)}</span>` : ''}${eur(o.price)}</span><button type="button" class="ghost sm" data-addo="${i}" aria-label="Auf die Liste">+</button></div>`).join('') + '</div>'
    : '<div class="empty">Für diesen Laden ist gerade nichts eingetragen.</div>';
  list.querySelectorAll('[data-addo]').forEach(b => b.onclick = () => { const o = xs[+b.dataset.addo]; toast(addShopItems([{ name: o.name, trip: curTrip() }]) ? 'Auf die Liste gesetzt' : 'Steht schon auf der Liste'); });
}

/** Sind die Angebote von dieser Prospektwoche (ab Montag)? */
export function offersFresh() {
  const O = db.offers; if (!O?.items?.length || O.plz !== db.settings.plz) return false;
  const monday = addDays(today(), -((wdOf(today()) + 7) % 7));
  return O.updatedAt >= monday;
}

function offersPrompt(plz) {
  const wanted = [...new Set(live().filter(x => !x.done).map(x => x.name))].slice(0, 25);
  return `Suche im Internet die aktuell gültigen Lebensmittel-Angebote dieser Woche (heute ist ${fmtDay(today())} ${today().slice(0, 4)}) bei Aldi und Kaufland für die Postleitzahl ${plz}. Kläre, ob dort Aldi Nord oder Aldi Süd zuständig ist, und nimm den Kaufland in der Nähe.
Wir planen unser Essen nach den Angeboten. Liste deshalb möglichst viele Angebote, aus denen man kochen kann: Fleisch und Wurst, Fisch, Milchprodukte, Käse, Eier, Obst, Gemüse, Kartoffeln, Reis, Nudeln, Brot, Tiefkühlgemüse.${wanted.length ? ' Achte außerdem auf diese Sachen von unserer Einkaufsliste: ' + wanted.join(', ') + '.' : ''}
Keine Non-Food-Artikel, keine Süßigkeiten, kein Alkohol, keine Bohnen.
Nimm nur Angebote auf, die du in einer Quelle für diese Woche gefunden hast, und erfinde keine Preise. Bis zu 25 pro Laden.
Form: {"art":"angebote","angebote":[{"laden":"Kaufland","name":"Rinderhackfleisch","einheit":"500 g","preis":3.99,"normalpreis":5.49,"gueltig":"Mo 16.11. – Sa 21.11."}],"hinweis":"kurz, z. B. Aldi Nord, Woche 47"}`;
}

function applyOffers(r, plz) {
  const items = (r.angebote || []).map(o => ({
    store: String(o.laden || '').replace(/marken-?discount/i, '').trim() || 'Unbekannt', name: String(o.name || ''), unit: String(o.einheit || ''),
    price: Number(String(o.preis).replace(',', '.')) || 0, oldPrice: Number(String(o.normalpreis).replace(',', '.')) || null, valid: String(o.gueltig || '')
  })).filter(o => o.name && o.price > 0);
  if (!items.length) return 0;
  db.offers = { items, note: String(r.hinweis || ''), plz, updatedAt: today() };
  save();
  return items.length;
}

/** Angebote von Aldi und Kaufland suchen (für den Wochenplan). Gibt die Anzahl zurück. */
export async function fetchOffers() {
  const plz = db.settings.plz; if (!plz) return 0;
  return applyOffers(await askJSON(offersPrompt(plz), { webSearch: true, maxTokens: 10000 }), plz);
}

async function searchOffers() {
  const plz = db.settings.plz;
  if (!plz) { toast('Trag zuerst deine Postleitzahl unter Zahnrad → Einstellungen ein.'); return; }
  const apply = r => { const n = applyOffers(r, plz); if (n) toast(`${n} Angebote übernommen`); return !!n; };
  if (!hasKey()) { showBridge($('#o-bridge'), offersPrompt(plz), apply); return; }
  const btn = $('#o-search');
  await busy(btn, null, '', async () => {
    btn.textContent = 'Suche läuft …';
    $('#o-meta').textContent = 'Claude durchsucht die Prospekte von Aldi und Kaufland. Das dauert ein bis zwei Minuten …';
    try { if (!apply(await askJSON(offersPrompt(plz), { webSearch: true, maxTokens: 10000 }))) $('#o-meta').textContent = 'Keine Angebote gefunden. Versuch es später nochmal.'; }
    catch (e) { $('#o-meta').textContent = aiMsg(e); }
    finally { btn.textContent = 'Angebote suchen'; }
  });
}

function splitSpoken(t) {
  return t.split(/,|\bund\b|\bsowie\b/i).map(s => s.trim()).filter(Boolean).map(s => s.charAt(0).toUpperCase() + s.slice(1));
}

export function initEinkauf() {
  $('#sform').onsubmit = e => {
    e.preventDefault();
    const v = $('#s-name').value.trim(); if (!v) return;
    const n = addShopItems(v.split(',').map(s => ({ name: s.trim(), trip: curTrip() })));
    $('#s-name').value = ''; toast(n ? 'Auf die Liste gesetzt' : 'Steht schon auf der Liste');
  };
  $('#s-mic').onclick = async () => {
    try {
      const t = await listen('Zum Beispiel: Milch, Eier und Bananen'); if (!t) return;
      const n = addShopItems(splitSpoken(t).map(name => ({ name, trip: curTrip() })));
      toast(n ? `${n} ${n === 1 ? "Sache" : "Sachen"} auf die Liste gesetzt` : 'Steht schon alles drauf');
    } catch (e) { toast(e.message); }
  };
  $('#s-clear').onclick = () => { live().filter(x => x.done).forEach(removeItem); save(); };
  $('#o-search').onclick = searchOffers;
  addRender(renderShop);
}
