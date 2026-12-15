/* Daumen hoch / Daumen runter für Gerichte aus dem Wochenplan. Daumen hoch merkt sich das ganze Rezept. */
import { db } from './store.js';

const key = name => String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();

export const ratingOf = name => db.ratings[key(name)]?.vote || 0;
/** Frühstück ist jeden Tag gleich, und „Reste oder Stulle“ ist kein Rezept. */
export const canRate = m => m.slot !== 'Frühstück' && m.ingredients.length > 0;

/** Nochmal derselbe Daumen nimmt die Bewertung zurück. Rückgabe: 1, -1 oder 0. */
export function rate(m, vote) {
  const v = ratingOf(m.name) === vote ? 0 : vote;
  const { id, locked, ...meal } = m;
  const e = { name: m.name, vote: v, at: Date.now() };
  // Nur Lieblingsgerichte brauchen das Rezept. Zurückgenommene Einträge bleiben für den Abgleich stehen.
  if (v > 0) e.meal = { ...meal, ingredients: m.ingredients.map(z => ({ ...z, offer: '' })) };
  db.ratings[key(m.name)] = e;
  db.ratingsDirty = true;
  return v;
}

const byVote = v => Object.values(db.ratings).filter(r => r.vote === v).sort((a, b) => b.at - a.at);
export const favorites = () => byVote(1).filter(r => r.meal);
export const rejected = () => byVote(-1);
export const favoriteMeal = name => { const r = db.ratings[key(name)]; return r?.vote === 1 ? r.meal : null; };

/** Stand vom anderen Handy einarbeiten: je Gericht gilt die neueste Bewertung. Gibt true zurück, wenn sich hier etwas geändert hat. */
export function mergeRatings(remote) {
  const R = remote || {}; let changed = false;
  for (const [k, r] of Object.entries(R)) if (r && r.at > (db.ratings[k]?.at || 0)) { db.ratings[k] = r; changed = true; }
  // Fehlt dort etwas von hier (z. B. beide gleichzeitig bewertet), nochmal hochladen.
  if (!db.ratingsDirty && Object.entries(db.ratings).some(([k, r]) => r.at > (R[k]?.at || 0))) { db.ratingsDirty = true; changed = true; }
  return changed;
}
