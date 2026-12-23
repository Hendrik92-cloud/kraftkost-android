import { db, save } from './store.js';
import { S, addRender, busy, lastWeight, defaultTrainDays, ticker, streamInfo } from './app.js';
import { $, esc, de, num, uid, iso, today, addDays, fmtDay, toast, armed, wdOf } from './util.js';
import { askJSON, aiMsg, hasKey, registerJob } from './claude.js';
import { listen, setTimer, buzz, scheduleTraining } from './native.js';
import { showBridge } from './bridge.js';
import { exMedia, isHome, isLowBack } from './uebungen.js';

const setStr = w => `${w.sets} × ${w.reps}${w.kg ? ` · ${de(w.kg, 1)} kg` : ''}`;
const sortKey = w => w.date + String(w.at).padStart(14, '0');
export const lastOf = (name, real) => db.workouts
  .filter(w => w.ex.toLowerCase() === String(name).toLowerCase() && !(real && (w.deload || w.light)))
  .sort((a, b) => sortKey(b).localeCompare(sortKey(a)))[0];

/* ---------- Planlogik ---------- */
function repRange(r) { const m = String(r).match(/(\d+)\D+(\d+)/); if (m) return [+m[1], +m[2]]; const n = parseInt(r) || 10; return [n, n]; }
export function planWeek(p, day = S.day) {
  const start = p.start || iso(p.createdAt || Date.now());
  return Math.floor((new Date(day + 'T12:00') - new Date(start + 'T12:00')) / (7 * 864e5)) + 1;
}
function planPhase(p, wk) {
  return (p.phases || []).find(ph => {
    const m = String(ph.weeks).match(/(\d+)(?:\D+(\d+))?/); if (!m) return false;
    const a = +m[1], b = m[2] ? +m[2] : a; return wk >= a && wk <= b;
  }) || null;
}
// Nur echte Erholungswochen. Der Hinweistext zählt nicht: „Wiederholungen“ oder „leichte Gewichte“ stehen auch in normalen Phasen.
const isDeload = ph => !!ph && /(^|[^d])erhol|deload|entlast/i.test(ph.title);
/** Satzzahl, die die Phase vorgibt („Nur 2 Sätze pro Übung“), sonst null. */
const phaseSets = ph => +(String(ph?.note || '').match(/(\d) Sätze/) || [])[1] || null;
/** Früher fälschlich als Erholungswoche gespeicherte Einträge berichtigen, sonst fehlen ihre Gewichte beim nächsten Vorschlag. */
function repairDeload() {
  const p = db.plan; if (!p) return;
  db.workouts.forEach(w => { if (w.deload && w.date >= (p.start || '') && !isDeload(planPhase(p, planWeek(p, w.date)))) delete w.deload; });
}
const r25 = v => Math.round(v * 4) / 4;
function nextTarget(x, deload) {
  const lw = lastOf(x.name, true); const [lo, hi] = repRange(x.reps);
  if (!lw) return null;
  if (!lw.kg) return { kg: 0, reps: Math.min(hi, (lw.reps || lo) + 1) };
  if (deload) return { kg: r25(lw.kg * 0.85), reps: lo, deload: true };
  if ((lw.reps || 0) >= hi) return { kg: r25(lw.kg + (lw.kg >= 30 ? 2.5 : 1)), reps: lo, up: true };
  return { kg: lw.kg, reps: Math.min(hi, Math.max(lo, (lw.reps || lo) + 1)) };
}
/* ---------- Trainingsfolge und Zusatztag ---------- */
/** Studio-Einträge, die zu diesem Plan gehören (nicht zu einem früheren). */
const planLogs = plan => db.workouts.filter(w => w.planDay != null && !w.home && w.at >= (plan.createdAt || 0) && plan.days[w.planDay]);
const regular = plan => plan.days.map((d, i) => i).filter(i => !plan.days[i].extra);
const extraIdx = plan => plan.days.findIndex(d => d.extra);
/** Nächster fester Tag der Reihe. Zusatztage verschieben die Reihe nicht. */
function nextRegular(plan, until) {
  const R = regular(plan);
  const l = planLogs(plan).filter(w => w.date <= until && !plan.days[w.planDay].extra).sort((a, b) => sortKey(b).localeCompare(sortKey(a)))[0];
  return l ? R[(R.indexOf(l.planDay) + 1) % R.length] : R[0];
}
/** Studio-Tage dieser Kalenderwoche vor dem angezeigten Tag. */
const weekDays = () => { const mo = addDays(S.day, -wdOf(S.day)); return new Set(db.workouts.filter(w => !w.home && w.date >= mo && w.date < S.day).map(w => w.date)); };
function autoPlanDay(plan) {
  const now = planLogs(plan).filter(w => w.date === S.day).sort((a, b) => b.at - a.at)[0];
  if (now) return now.planDay;
  const ex = extraIdx(plan), wd = weekDays();
  // Alle festen Trainings der Woche geschafft: einmal pro Woche den Zusatztag vorschlagen.
  if (ex >= 0 && wd.size >= regular(plan).length && !planLogs(plan).some(w => w.planDay === ex && wd.has(w.date))) return ex;
  return nextRegular(plan, S.day);
}
/** Unterer Rücken: nach jedem Training ein Tag Pause und höchstens zweimal in 7 Tagen. Gibt den Grund zurück oder null. */
function backPause(x) {
  if (!isLowBack(x)) return null;
  const D = new Set(db.workouts.filter(w => isLowBack({ name: w.ex }) && w.date < S.day && w.date >= addDays(S.day, -6)).map(w => w.date));
  if (D.has(addDays(S.day, -1))) return 'war gestern dran';
  return D.size >= 2 ? 'war in den letzten 7 Tagen schon zweimal dran' : null;
}
/** Dieselbe Übung gestern schon gemacht: heute leichter. */
const wasYesterday = x => db.workouts.some(w => low(w.ex) === low(x.name) && w.kg && w.date === addDays(S.day, -1));
/* ---------- Studio und zu Hause, Training beenden ---------- */
const low = s => String(s).toLowerCase();
const doneOn = day => new Set(db.workouts.filter(w => w.date === day).map(w => low(w.ex)));
const doneStudio = day => db.workouts.some(w => w.date === day && !w.home);
const studioOf = d => d.exercises.filter(x => !isHome(x));
/** Alle Heimübungen des Plans, jede nur einmal. */
const homeList = plan => [...new Map(plan.days.flatMap(d => d.exercises).filter(isHome).map(x => [low(x.name), x])).values()];
const homeNames = () => new Set(db.plan ? homeList(db.plan).map(x => low(x.name)) : []);
const dayLabel = (plan, i) => plan.days[i]?.title || 'Tag ' + (i + 1);
function nextTrainDate(from) {
  for (let i = 1; i <= 7; i++) { const d = addDays(from, i); if (db.settings.trainDays.includes(wdOf(d))) return d; }
  return null;
}
/** Beendetes Training eines Tages; gilt nur, solange dafür auch Übungen eingetragen sind. */
function sessionOf(plan, day) {
  const s = db.sessions[day];
  return s && (s.title || plan.days[s.planDay]) && db.workouts.some(w => w.date === day && !w.home) ? s : null;
}
function doneHTML(plan, s) {
  const old = !!s.title; // gehört zu einem früheren Plan
  const d = old ? { title: s.title, exercises: [] } : plan.days[s.planDay], done = doneOn(S.day), all = studioOf(d).filter(x => done.has(low(x.name)) || !backPause(x));
  const left = all.filter(x => !done.has(low(x.name)));
  const W = db.workouts.filter(w => w.date === S.day && !w.home);
  const sets = W.reduce((n, w) => n + (w.sets || 0), 0), vol = W.reduce((n, w) => n + (w.sets || 0) * (w.reps || 0) * (w.kg || 0), 0);
  const nx = nextRegular(plan, S.day), nd = nextTrainDate(S.day);
  const nUeb = new Set(W.map(w => low(w.ex))).size;
  return `<h3>${S.day === today() ? 'Heute' : fmtDay(S.day)} · ${esc(d.title)}</h3>
    <h4>✓ Training beendet</h4>
    <p>${old ? `${nUeb} Übungen` : `${all.length - left.length} von ${all.length} Übungen`}, ${de(sets)} Sätze${vol ? `, ${de(vol)} kg bewegt` : ''}.</p>
    ${left.length ? `<p class="small muted"><b>Ausgelassen:</b> ${left.map(x => esc(x.name)).join(', ')}. Nichts nachholen, das kommt beim nächsten Mal wieder dran.</p>` : ''}
    ${old ? '' : `<p class="small muted"><b>Als Nächstes:</b> ${esc(dayLabel(plan, nx))}${nd ? ` (geplant ${fmtDay(nd)})` : ''}.${extraIdx(plan) >= 0 && !d.extra ? ' Schaffst du es vorher noch mal, tipp an dem Tag auf „Zusatztag machen“.' : ''}</p>
    <div class="actions"><button type="button" class="sm" id="tr-reopen">Doch weitertrainieren</button></div>`}`;
}
/** Wurde deutlich später angefangen als geplant, anbieten, die Planwochen ab dem ersten Training zu zählen. */
function lateStart(plan) {
  if (plan.startOk || !plan.start) return null;
  const first = db.workouts.filter(w => w.planDay != null && !w.home && w.date >= plan.start).map(w => w.date).sort()[0];
  return first && first >= addDays(plan.start, 7) ? first : null;
}

const restSeconds = () => { const g = db.plan?.goal || ''; return /Kraft/.test(g) ? 150 : /Abnehmen/.test(g) ? 60 : 90; };

let planSel = null, pendingPlanDay = null;
export const resetPlanSel = () => { planSel = null; };

function renderPlan() {
  const plan = db.plan; const v = $('#plan-view');
  $('#plan-sum').textContent = plan ? 'Neuen Trainingsplan erstellen' : 'Trainingsplan erstellen lassen';
  if (!plan || !(plan.days || []).length) {
    v.hidden = true;
    if (!renderPlan.opened) { $('#plan-setup').open = true; renderPlan.opened = true; }
    return;
  }
  v.hidden = false;
  const ses = sessionOf(plan, S.day);
  if (ses) {
    v.innerHTML = doneHTML(plan, ses) + lateHTML(plan);
    const ro = v.querySelector('#tr-reopen'); if (ro) ro.onclick = () => { planSel = ses.planDay; delete db.sessions[S.day]; save(); };
    bindLate(v, plan);
    return;
  }
  const idx = planSel ?? autoPlanDay(plan); const d = plan.days[idx];
  const done = doneOn(S.day);
  const pSets = phaseSets(planPhase(plan, Math.max(1, planWeek(plan))));
  const exs = d.exercises.map(x => ({ ...x, sets: pSets || x.sets })), studio = exs.map((x, i) => ({ x, i })).filter(o => !isHome(o.x));
  const paused = studio.filter(o => !done.has(low(o.x.name)) && backPause(o.x)), list = studio.filter(o => !paused.includes(o));
  const ex = extraIdx(plan), reg = nextRegular(plan, S.day), wn = weekDays().size + (doneStudio(S.day) ? 1 : 0), soll = regular(plan).length;
  const wk = planWeek(plan), total = plan.weeks || 0;
  const ph = planPhase(plan, Math.max(1, wk)), deload = wk >= 1 && isDeload(ph);
  const isTrain = db.settings.trainDays.includes(wdOf(S.day));
  const nDone = list.filter(o => done.has(low(o.x.name))).length, nAll = list.length;
  const chips = [
    wk < 1 ? `<span class="chip t">Start ${fmtDay(plan.start)}</span>` : total ? `<span class="chip t">${wk > total ? 'Zyklus fertig' : `Woche ${wk}/${total}`}</span>` : '',
    ph && wk >= 1 ? `<span class="chip ${deload ? 'mute' : 't'}">${esc(ph.title)}</span>` : '',
    wk >= 1 ? `<span class="chip ${isTrain ? 'ok' : 'mute'}">${isTrain ? 'Trainingstag' : 'Ruhetag'}</span>` : '',
    wk >= 1 ? `<span class="chip ${wn >= soll ? 'ok' : 'mute'}">${wn} von ${soll} diese Woche${wn >= soll ? ' ✓' : ''}</span>` : ''
  ].join('');
  v.innerHTML = `<div class="actions between"><h3>${S.day === today() ? 'Heute' : fmtDay(S.day)} · ${esc(plan.name || 'Dein Plan')}</h3></div>
  <div><h4>${esc(d.title)}</h4><div class="chips">${chips}</div>${d.focus ? `<p class="small muted" style="margin-top:6px">${esc(d.focus)}</p>` : ''}</div>
  ${ph?.note && wk >= 1 ? `<p class="small muted">${esc(ph.note)}</p>` : ''}
  ${wk > total && total ? '<p class="small">Zeit für einen neuen Plan. Unten erstellen, deine bisherigen Gewichte fließen ein.</p>' : ''}
  <div class="progress"><div class="bar"><div class="fill" style="width:${nAll ? nDone / nAll * 100 : 0}%"></div></div><span>${nDone} von ${nAll} erledigt</span></div>
  ${ex >= 0 && !nDone ? `<div class="actions"><button type="button" class="sm" id="tr-extra">${d.extra ? `Lieber ${esc(plan.days[reg].title.split(/[–-]/)[0].trim())} machen` : '+ Zusatztag machen'}</button></div>` : ''}
  <div>${list.map(o => exHTML(o.x, o.i, nextTarget(o.x, deload || wasYesterday(o.x)))).join('') || '<p class="small muted">An diesem Tag sind alle Übungen für zu Hause, siehe unten.</p>'}</div>
  ${paused.map(o => `<p class="small muted"><b>${esc(o.x.name)}: heute Pause.</b> Der untere Rücken ${backPause(o.x)}. Das reicht, er wird in der Pause stärker.</p>`).join('')}
  ${nDone ? `<button type="button" class="primary block" id="tr-end">Training beenden</button>${nDone < nAll ? `<p class="small muted">${nAll - nDone === 1 ? 'Eine Übung ist' : `${nAll - nDone} Übungen sind`} noch offen. Du kannst trotzdem beenden.</p>` : ''}` : ''}
  ${lateHTML(plan)}
  ${plan.days.length > 1 ? `<div class="actions"><span class="small muted">Anderer Tag:</span><div class="filter">${plan.days.map((x, i) => `<button type="button" data-pday="${i}" aria-pressed="${i === idx}">${esc(x.title.split(/[–-]/)[0].trim() || 'Tag ' + (i + 1))}</button>`).join('')}</div></div>` : ''}
  ${plan.warmup || plan.cardio || (plan.tips || []).length ? `<details><summary>Aufwärmen, Ausdauer, Ernährung</summary><div class="stack small" style="gap:6px">${plan.warmup ? `<p><b>Aufwärmen:</b> ${esc(plan.warmup)}</p>` : ''}${plan.cardio ? `<p><b>Ausdauer:</b> ${esc(plan.cardio)}</p>` : ''}${(plan.tips || []).map(t => `<p>• ${esc(t)}</p>`).join('')}</div></details>` : ''}
  <details><summary>Plan-Start ändern</summary><label for="plan-start">Erster Trainingstag<input id="plan-start" type="date" value="${esc(plan.start || today())}"></label></details>`;
  const ps = v.querySelector('#plan-start');
  if (ps) ps.onchange = () => { if (ps.value) { plan.start = ps.value; save(); toast('Start auf ' + fmtDay(ps.value) + ' gesetzt'); } };
  v.querySelectorAll('[data-pday]').forEach(b => b.onclick = () => { planSel = +b.dataset.pday; renderPlan(); });
  const xb = v.querySelector('#tr-extra'); if (xb) xb.onclick = () => { planSel = d.extra ? reg : ex; adj = null; renderPlan(); };
  const end = v.querySelector('#tr-end');
  if (end) end.onclick = () => {
    adj = null; stopRest(); db.sessions[S.day] = { at: Date.now(), planDay: idx }; save(); toast('✓ Training beendet');
    window.scrollTo(0, 0);
  };
  bindLate(v, plan);
  bindEx(v, exs, idx, deload);
}

const lateHTML = plan => { const f = lateStart(plan); return f ? `<div class="notice"><span>Dein erstes Training war am ${fmtDay(f)}, der Plan zählt aber schon ab ${fmtDay(plan.start)}. Sollen die Planwochen ab deinem ersten Training zählen?</span><div class="actions"><button type="button" class="sm primary" id="late-yes">Ja, ab ${fmtDay(f)}</button><button type="button" class="sm ghost" id="late-no">So lassen</button></div></div>` : ''; };
function bindLate(v, plan) {
  const y = v.querySelector('#late-yes'); if (!y) return;
  y.onclick = () => { plan.start = lateStart(plan); plan.startOk = true; save(); toast('Plan zählt jetzt ab ' + fmtDay(plan.start)); };
  v.querySelector('#late-no').onclick = () => { plan.startOk = true; save(); };
}

/** Karte „Zu Hause“: Mattenübungen, unabhängig vom Studio-Tag. */
function renderHome() {
  const v = $('#home-view'), plan = db.plan, list = plan?.days?.length ? homeList(plan) : [];
  v.hidden = !list.length; if (!list.length) return;
  const done = doneOn(S.day), n = list.filter(x => done.has(low(x.name))).length;
  const names = new Set(list.map(x => low(x.name)));
  const last = db.workouts.filter(w => w.date < S.day && names.has(low(w.ex))).map(w => w.date).sort().pop();
  v.innerHTML = `<div><h3>Zu Hause</h3><h4 style="margin-top:6px">Rücken und Bauch auf der Matte</h4>
    <p class="small muted" style="margin-top:6px">Ohne Geräte und an keinen Studio-Tag gebunden. Zweimal pro Woche reicht.${last ? ` Zuletzt ${fmtDay(last)}.` : ''}</p></div>
    <div class="progress"><div class="bar"><div class="fill" style="width:${n / list.length * 100}%"></div></div><span>${n} von ${list.length} erledigt</span></div>
    <div>${list.map((x, i) => exHTML(x, i, nextTarget(x, false), 'h')).join('')}</div>`;
  bindEx(v, list, null, false, 'h');
}

/** Knöpfe der Übungszeilen. scope „h“ = Karte „Zu Hause“. */
function bindEx(v, exs, idx, deload, scope = 's') {
  const light = x => deload || (scope === 's' && wasYesterday(x));
  // Ein Tipp: Ziel von heute übernehmen. Beim ersten Mal (noch kein Gewicht) direkt anpassen lassen.
  v.querySelectorAll('[data-done]').forEach(b => b.onclick = () => {
    const i = +b.dataset.done, x = exs[i], li = light(x), tg = nextTarget(x, li);
    if (!tg) { openAdj(i, x, tg, scope); return; }
    logEx(x.name, x.sets || 3, tg.reps, tg.kg, idx, deload, li);
  });
  v.querySelectorAll('[data-adj]').forEach(b => b.onclick = () => { const i = +b.dataset.adj; if (adj?.i === i && adj.scope === scope) { adj = null; redraw(); } else openAdj(i, exs[i], nextTarget(exs[i], light(exs[i])), scope); });
  v.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { db.workouts = db.workouts.filter(w => w.id !== b.dataset.undo); save(); toast('Rückgängig gemacht'); });
  v.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
    const [k, delta] = b.dataset.step.split(':'); const step = Number(delta);
    if (k === 'kg') adj.kg = Math.max(0, r25((num($('#adj-kg').value) || 0) + step));
    else adj[k] = Math.max(1, adj[k] + step);
    redraw();
  });
  const kgIn = v.querySelector('#adj-kg'); if (kgIn) kgIn.onchange = () => { adj.kg = num(kgIn.value) || 0; };
  v.querySelectorAll('[data-adjsave]').forEach(b => b.onclick = () => {
    const x = exs[adj.i], a = adj; const kg = num($('#adj-kg')?.value) ?? a.kg; adj = null;
    logEx(x.name, a.sets, a.reps, kg || 0, idx, deload, light(x));
  });
  v.querySelectorAll('[data-move]').forEach(b => b.onclick = () => {
    const x = exs[+b.dataset.move], to = !isHome(x); adj = null;
    db.plan.days.forEach(t => t.exercises.forEach(y => { if (low(y.name) === low(x.name)) y.home = to; }));
    save(); toast(to ? x.name + ' ist jetzt bei „Zu Hause“' : x.name + ' ist wieder im Studio-Plan');
  });
  v.querySelectorAll('details[data-how]').forEach(t => t.ontoggle = () => { if (t.open) openHow.add(t.dataset.how); else openHow.delete(t.dataset.how); });
  v.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { const t = b.closest('.ex').querySelector('details[data-how]'); t.open = !t.open; });
}

let adj = null;
const openHow = new Set(); // aufgeklappte Anleitungen bleiben beim Neuzeichnen offen
const redraw = () => { renderPlan(); renderHome(); };
function openAdj(i, x, tg, scope) {
  const lw = lastOf(x.name);
  adj = { i, scope, sets: x.sets || 3, reps: tg?.reps || repRange(x.reps)[0], kg: tg?.kg ?? lw?.kg ?? 0, first: !tg };
  redraw();
}
function logEx(ex, sets, reps, kg, planDay, deload, light) {
  const w = { id: uid(), at: Date.now(), date: S.day, ex, sets, reps, kg };
  if (planDay == null) w.home = true; else w.planDay = planDay;
  if (deload) w.deload = true; else if (light) w.light = true; // zählt nicht als neues Arbeitsgewicht
  db.workouts.push(w); save();
  toast(`✓ ${ex}: ${sets} × ${reps}${kg ? ' · ' + de(kg, 2) + ' kg' : ''}`);
}

const yt = n => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(n + ' richtig ausführen');
const picHTML = (p, cls = '') => p.src ? `<figure class="${cls}"><img src="${p.src}" alt="${esc(p.cap)}"><figcaption>${esc(p.cap)}</figcaption></figure>` : '';
function mediaHTML(m) {
  return `<div class="pics ${m.pics.length > 1 ? 'zwei' : ''}">${m.pics.map(p => picHTML(p)).join('')}</div>
    <div class="achtung"><b>Achtung</b>${picHTML(m.bad, 'bad')}<ul>${m.warn.map(([no, yes]) => `<li><span class="no">✗ ${esc(no)}</span><span class="yes">✓ ${esc(yes)}</span></li>`).join('')}</ul></div>`;
}
function howHTML(x, i, m) {
  const h = x.how || {};
  const li = a => (a || []).filter(Boolean);
  return `<details class="full" data-how="${esc(low(x.name))}" ${openHow.has(low(x.name)) ? 'open' : ''}><summary>So geht's${m ? ' und Achtung' : ''}</summary><div class="stack small" style="gap:10px">
    ${m ? mediaHTML(m) : ''}
    ${h.muscles ? `<p><b>Trainiert:</b> ${esc(h.muscles)}</p>` : ''}
    ${h.setup ? `<p><b>Einstellen:</b> ${esc(h.setup)}</p>` : ''}
    ${li(h.steps).length ? `<div><b>Ablauf</b><ol style="margin:4px 0 0;padding-left:20px">${li(h.steps).map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
    ${h.breath ? `<p><b>Atmung:</b> ${esc(h.breath)}</p>` : ''}
    ${!m && li(h.mistakes).length ? `<div><b>Typische Fehler</b><ul style="margin:4px 0 0;padding-left:20px">${li(h.mistakes).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
    ${h.start ? `<p><b>${isHome(x) ? 'Einstieg' : 'Startgewicht'}:</b> ${esc(h.start)}</p>` : ''}
    ${h.alt ? `<p><b>${isHome(x) ? 'Andere Variante:' : 'Gerät besetzt?'}</b> ${esc(h.alt)}</p>` : ''}
    ${!x.how && x.tip ? `<p>${esc(x.tip)}</p>` : ''}
    <p><a href="${yt(x.name)}" target="_blank" rel="noopener" style="color:var(--accent);font-weight:600">Video dazu ansehen ↗</a></p>
    <div class="actions"><button type="button" class="sm" data-move="${i}">${isHome(x) ? 'Ins Studio verschieben' : 'Lieber zu Hause machen'}</button></div>
  </div></details>`;
}
function exHTML(x, i, tg, scope = 's') {
  const m = exMedia(x.name);
  const logged = db.workouts.filter(w => w.date === S.day && w.ex.toLowerCase() === x.name.toLowerCase()).pop();
  const target = tg ? `heute ${tg.kg ? de(tg.kg, 2) + ' kg × ' : ''}${tg.reps}` : scope === 'h' ? 'erstes Mal' : 'erstes Mal: Startgewicht wählen';
  const panel = adj?.i === i && adj.scope === scope ? `<div class="full stepper">
      ${adj.first && scope !== 'h' ? '<p class="small muted">Wähl ein Gewicht, bei dem nach den Wiederholungen noch 2–3 gegangen wären. Mehr dazu unter „So geht\'s“.</p>' : ''}
      <div class="steprow"><span>Sätze</span><button type="button" class="sm" data-step="sets:-1">−</button><b>${adj.sets}</b><button type="button" class="sm" data-step="sets:1">+</button></div>
      <div class="steprow"><span>Wdh.</span><button type="button" class="sm" data-step="reps:-1">−</button><b>${adj.reps}</b><button type="button" class="sm" data-step="reps:1">+</button></div>
      ${scope === 'h' ? '' : `<div class="steprow"><span>kg</span><button type="button" class="sm" data-step="kg:-2.5">−2,5</button><input id="adj-kg" inputmode="decimal" value="${String(adj.kg).replace('.', ',')}" aria-label="Gewicht in kg"><button type="button" class="sm" data-step="kg:2.5">+2,5</button></div>`}
      <button type="button" class="primary" data-adjsave>Speichern</button></div>` : '';
  return `<div class="ex ${logged ? 'logged' : ''} ${m ? 'haspic' : ''}">${m ? `<button type="button" class="thumb" data-show aria-label="Bilder und Hinweise zu ${esc(x.name)}"><img src="${m.pics[m.pics.length - 1].src}" alt=""></button>` : ''}<div class="main"><div class="t">${esc(x.name)}</div>
    <div class="s">${logged ? `erledigt: ${setStr(logged)}` : `${x.sets} × ${esc(x.reps)} · ${target}${tg?.up ? ' <span class="chip t">steigern</span>' : ''}${tg?.deload ? ' <span class="chip mute">leichter</span>' : ''}`}</div></div>
    <div class="actions" style="justify-content:flex-end">${logged
      ? `<button type="button" class="sm ghost" data-undo="${logged.id}">Rückgängig</button>`
      : `<button type="button" class="sm primary" data-done="${i}">✓ Erledigt</button><button type="button" class="sm ghost" data-adj="${i}" aria-label="Anpassen">±</button>`}</div>
    ${panel}${howHTML(x, i, m)}</div>`;
}

/* ---------- Satzpause ---------- */
let restLeft = 0, restTotal = 0, restInt = null;
function renderRest() {
  const box = $('#rest');
  if (!db.plan) { box.hidden = true; return; }
  box.hidden = false;
  if (!restTotal) restTotal = restSeconds();
  const left = restInt ? restLeft : restTotal;
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
  box.classList.toggle('running', !!restInt);
  box.innerHTML = `<span class="lbl3">Pause</span><span class="time" id="rest-t">${mm}:${ss}</span><span class="sp"></span>
    <button type="button" class="sm" id="rest-minus" aria-label="15 Sekunden weniger">−15</button>
    <button type="button" class="sm" id="rest-plus" aria-label="15 Sekunden mehr">+15</button>
    <button type="button" class="sm ${restInt ? '' : 'primary'}" id="rest-go">${restInt ? 'Stopp' : 'Start'}</button>
    <button type="button" class="sm ghost" id="rest-phone" aria-label="Timer in der Uhr-App stellen">⏰</button>`;
  $('#rest-minus').onclick = () => { restTotal = Math.max(15, restTotal - 15); if (restInt) restLeft = Math.max(1, restLeft - 15); renderRest(); };
  $('#rest-plus').onclick = () => { restTotal += 15; if (restInt) restLeft += 15; renderRest(); };
  $('#rest-go').onclick = () => (restInt ? stopRest() : startRest());
  $('#rest-phone').onclick = async () => { try { await setTimer(restTotal, 'Satzpause'); toast('Timer läuft in der Uhr-App'); } catch (e) { toast(e.message); } };
}
function startRest() {
  restLeft = restTotal; clearInterval(restInt);
  restInt = setInterval(() => {
    restLeft--;
    const el = $('#rest-t');
    if (el) el.textContent = `${Math.floor(restLeft / 60)}:${String(restLeft % 60).padStart(2, '0')}`;
    if (restLeft <= 0) { stopRest(); buzz(); toast('Pause vorbei, nächster Satz'); }
  }, 1000);
  renderRest();
}
function stopRest() { clearInterval(restInt); restInt = null; renderRest(); }

/* ---------- Tagebuch ---------- */
function renderLog() {
  const W = db.workouts;
  const names = [...new Set(W.map(w => w.ex).concat((db.plan?.days || []).flatMap(d => d.exercises.map(x => x.name))))].sort((a, b) => a.localeCompare(b, 'de'));
  $('#exlist').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  const day = W.filter(w => w.date === S.day).sort((a, b) => a.at - b.at);
  const vol = day.reduce((s, w) => s + (w.sets || 0) * (w.reps || 0) * (w.kg || 0), 0);
  const sets = day.reduce((s, w) => s + (w.sets || 0), 0);
  const days = new Set(W.filter(w => !w.home && w.date >= addDays(S.day, -6) && w.date <= S.day).map(w => w.date)).size;
  const goal = db.plan?.daysPerWeek;
  $('#w-stats').innerHTML = `<div class="stat"><b>${de(sets)}</b><span>Sätze heute</span></div><div class="stat"><b>${de(vol)}</b><span>kg bewegt</span></div><div class="stat"><b>${days}${goal ? '/' + goal : ''}</b><span>${homeNames().size ? 'Studio' : 'Trainings'}, 7 Tage</span></div>`;
  // Übungen aus dem Plan stehen schon in der Hauptkarte; hier nur die übrigen.
  const inPlan = new Set((db.plan?.days || []).flatMap(d => d.exercises.map(x => x.name.toLowerCase())));
  const extra = db.plan ? day.filter(w => !inPlan.has(w.ex.toLowerCase())) : day;
  $('#w-list').innerHTML = extra.length
    ? `<div class="list"><div class="group-h"><span>${db.plan ? 'Weitere Übungen' : 'Eingetragen'}</span><span>${extra.length}</span></div>` + extra.map(w => `<div class="item"><div class="main"><div class="t">${esc(w.ex)}</div><div class="s">${setStr(w)}</div></div><button type="button" class="del" data-wdel="${w.id}">Entfernen</button></div>`).join('') + '</div>'
    : db.plan ? '' : '<div class="empty">Für diesen Tag ist noch nichts eingetragen. Lass dir unten einen Plan erstellen, dann reicht ein Tipp pro Übung.</div>';
  $('#w-stats').hidden = !day.length;
  $('#w-list').querySelectorAll('[data-wdel]').forEach(b => b.onclick = () => { if (!armed(b)) return; db.workouts = db.workouts.filter(w => w.id !== b.dataset.wdel); save(); });
  exHint();
}
function exHint() {
  const n = $('#w-ex').value.trim(); const prev = n && lastOf(n);
  $('#w-hint').textContent = prev ? `Zuletzt ${prev.date === today() ? 'heute' : fmtDay(prev.date)}: ${setStr(prev)}` : '';
}

/* ---------- Sprache ---------- */
function parseLocal(t) {
  const m = t.match(/^(.*?)\s+(\d+)\s*(?:mal|x|×|sätze?)\s*(\d+)(?:.*?(\d+(?:[.,]\d+)?)\s*(?:kilo|kg))?/i);
  return m ? { uebung: m[1].trim(), saetze: +m[2], wdh: +m[3], kg: num(m[4]) } : { uebung: t };
}
async function voiceWorkout() {
  let t;
  try { t = await listen('Zum Beispiel: Bankdrücken 3 mal 10 mit 60 Kilo'); } catch (e) { toast(e.message); return; }
  if (!t) return;
  let r = parseLocal(t);
  if (hasKey()) {
    $('#w-hint').textContent = 'Verstanden: „' + t + '“ …';
    const names = (db.plan?.days || []).flatMap(d => d.exercises.map(x => x.name));
    try {
      r = await askJSON(`Wandle diese gesprochene Trainingsnotiz in Daten um: "${t}".
${names.length ? 'Wenn die Übung zu einer dieser passt, nimm genau diesen Namen: ' + [...new Set(names)].join(', ') + '.' : ''}
Form: {"uebung":"Bankdrücken","saetze":3,"wdh":10,"kg":60}. Unbekannte Werte als null.`);
    } catch { /* lokale Erkennung reicht */ }
  }
  if (r.uebung) $('#w-ex').value = r.uebung;
  if (r.saetze) $('#w-sets').value = r.saetze;
  if (r.wdh) $('#w-reps').value = r.wdh;
  if (r.kg != null) $('#w-kg').value = String(r.kg).replace('.', ',');
  exHint();
  $('#w-hint').textContent = `Verstanden: „${t}“. Prüfen und eintragen.`;
}

/* ---------- Plan erstellen ---------- */
async function createPlan(e) {
  e.preventDefault();
  const goal = $('#p-goal').value, days = +$('#p-days').value, level = $('#p-level').value, time = $('#p-time').value;
  const notes = $('#p-notes').value.trim(), start = $('#p-start').value || today();
  const w = lastWeight();
  const hist = [...new Set(db.workouts.filter(x => x.kg).map(x => x.ex))].slice(0, 20)
    .map(n => { const l = lastOf(n, true); return l ? `${n} ${de(l.kg, 1)} kg × ${l.reps}` : ''; }).filter(Boolean).join('; ');
  const meta = { goal, days, level, time, notes, start };
  const prompt = `Erstelle einen Trainingsplan fürs Fitnessstudio auf Deutsch für jemanden, der keine Vorkenntnisse über Übungen voraussetzen möchte.
Ziel: ${goal}. Trainingstage pro Woche: ${days}. Erfahrung: ${level}. Zeit pro Einheit: ${time}.${w ? ` Körpergewicht: ${w} kg.` : ''}
Wünsche oder Einschränkungen: ${notes || 'keine'}.${hist ? `\nBisherige Arbeitsgewichte: ${hist}.` : ''}
Plane einen kompletten Zyklus über 8 bis 12 Wochen mit Phasen (zum Beispiel Eingewöhnung, Aufbau, Steigerung) und einer leichteren Erholungswoche. Steigerung als doppelte Progression: Wer in allen Sätzen das obere Ende der Wiederholungen schafft, erhöht beim nächsten Mal das Gewicht.
Gib genau ${days} unterschiedliche Trainingstage (Tag A, Tag B, …), je 5 bis 6 Übungen. Bevorzuge Geräte und Kabelzug, die leicht zu lernen und in normalen Studios Standard sind. Sätze als Zahl, Wiederholungen als Bereich wie "8-10".
Erkläre jede Übung so, dass man sie allein am Gerät richtig ausführen kann: welche Muskeln, wie man das Gerät einstellt, Ablauf in 3 bis 5 kurzen Schritten, Atmung, 2 typische Fehler, wie man das Startgewicht findet und eine Alternative, falls das Gerät besetzt ist. Kurze, klare Sätze.
Dazu ein Satz zum Aufwärmen, ein Satz zu Ausdauertraining passend zum Ziel und 3 kurze, ausgewogene Ernährungstipps (keine Crash-Diäten).
Form: {"art":"trainingsplan","name":"kurzer Planname","wochen":10,"phasen":[{"wochen":"1-2","titel":"Eingewöhnung","hinweis":"ein Satz"}],"aufwaermen":"…","ausdauer":"…","tage":[{"titel":"Tag A – Ganzkörper","fokus":"ein Satz","uebungen":[{"name":"Beinpresse","saetze":3,"wdh":"10-12","muskeln":"Oberschenkel, Po","einstellen":"…","ablauf":["…","…","…"],"atmung":"…","fehler":["…","…"],"startgewicht":"…","alternative":"…"}]}],"ernaehrung":["…"]}`;
  if (!hasKey()) {
    showBridge($('#p-bridge'), prompt, r => applyPlan(r, meta));
    return;
  }
  await busy($('#p-go'), null, '', async () => {
    const tk = ticker($('#p-hint'), 'Claude stellt deinen Plan zusammen …');
    try {
      let r;
      try {
        r = await askJSON(prompt, { smart: true, maxTokens: 32000, background: { kind: 'trainingsplan', ctx: meta }, onText: (t, b) => tk.set(streamInfo(b, (t.match(/"ablauf"\s*:/g) || []).length, null, 'Übungen erklärt')) });
      } finally { tk.stop(); }
      if (!applyPlan(r, meta)) throw new Error();
    } catch (err) { $('#p-hint').textContent = err.code ? aiMsg(err) : 'Der Plan kam unvollständig an. Versuch es nochmal.'; }
  });
}

const str = v => String(v || '');
const arr = v => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
/** Trainings des bisherigen Plans abschließen und benennen, damit der neue Plan sie nicht falsch zuordnet. */
function closeOldPlan() {
  const p = db.plan; if (!p) return;
  planLogs(p).forEach(w => {
    const s = db.sessions[w.date] ||= { at: w.at, planDay: w.planDay };
    s.title ||= p.days[s.planDay]?.title || 'Training';
  });
}
/** Übernimmt einen Plan aus der Claude-Antwort. Gibt false zurück, wenn es keiner ist. */
export function applyPlan(r, meta) {
  const daysArr = (r.tage || []).map(t => ({
    title: str(t.titel), focus: str(t.fokus), ...(t.zusatz ? { extra: true } : {}),
    exercises: (t.uebungen || []).map(u => ({
      name: str(u.name), sets: num(u.saetze) || 3, reps: String(u.wdh || '10'), tip: str(u.hinweis),
      how: { muscles: str(u.muskeln), setup: str(u.einstellen), steps: arr(u.ablauf), breath: str(u.atmung), mistakes: arr(u.fehler), start: str(u.startgewicht), alt: str(u.alternative) }
    })).filter(u => u.name)
  })).filter(t => t.exercises.length);
  if (!daysArr.length) return false;
  const days = daysArr.filter(d => !d.extra).length; if (!days) return false;
  closeOldPlan();
  db.plan = {
    name: str(r.name) || 'Dein Plan', goal: meta.goal, daysPerWeek: days, level: meta.level, time: meta.time, notes: meta.notes, start: meta.start, days: daysArr,
    weeks: Math.max(4, Math.min(16, num(r.wochen) || 10)),
    phases: (r.phasen || []).map(p => ({ weeks: str(p.wochen), title: str(p.titel), note: str(p.hinweis) })).filter(p => p.weeks),
    warmup: str(r.aufwaermen), cardio: str(r.ausdauer), tips: arr(r.ernaehrung), createdAt: Date.now()
  };
  if (db.settings.trainDays.length !== days) {
    db.settings.trainDays = defaultTrainDays(days);
    scheduleTraining(db.settings.trainDays, db.settings.trainTime, db.settings.remind).catch(() => {});
  }
  planSel = null; restTotal = 0; $('#plan-setup').open = false; $('#p-hint').textContent = '';
  save(); toast('Trainingsplan gespeichert');
  $('#plan-view').scrollIntoView({ behavior: 'smooth' });
  return true;
}

export function initTraining() {
  $('#p-start').value = today();
  repairDeload();
  registerJob('trainingsplan', (r, meta) => applyPlan(r, meta));
  $('#w-ex').addEventListener('input', () => { pendingPlanDay = null; exHint(); });
  $('#w-ex').addEventListener('change', () => {
    const prev = lastOf($('#w-ex').value.trim());
    if (prev) { $('#w-sets').value = prev.sets; $('#w-reps').value = prev.reps; $('#w-kg').value = prev.kg ? String(prev.kg).replace('.', ',') : ''; }
  });
  $('#w-mic').onclick = voiceWorkout;
  $('#pform').onsubmit = createPlan;
  $('#wform').onsubmit = e => {
    e.preventDefault();
    const ex = $('#w-ex').value.trim(); if (!ex) return;
    const plan = db.plan; let pd = pendingPlanDay;
    if (pd == null && plan) { const i = planSel ?? autoPlanDay(plan); if (plan.days[i]?.exercises.some(x => !isHome(x) && x.name.toLowerCase() === ex.toLowerCase())) pd = i; }
    const w = { id: uid(), at: Date.now(), date: S.day, ex, sets: num($('#w-sets').value) || 1, reps: num($('#w-reps').value) || 1, kg: num($('#w-kg').value) || 0 };
    if (pd != null) w.planDay = pd; else if (homeNames().has(low(ex))) w.home = true;
    if (plan && isDeload(planPhase(plan, planWeek(plan)))) w.deload = true;
    db.workouts.push(w); pendingPlanDay = null;
    $('#w-ex').value = ''; $('#w-kg').value = '';
    save(); toast('Eingetragen');
    if (plan) $('#plan-view').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  addRender(() => { renderPlan(); renderHome(); renderRest(); renderLog(); });
}
