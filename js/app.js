import * as L from './logic.js';
import * as S from './store.js';
import * as api from './api.js';
import { STANDAARD, THEMAS, geldig, thema } from './kleur.js';
import * as N from './behoefte.js';
import { searchBasics } from './basis.js';
import { fold } from './zoek.js';
import { startCamera, decodeFile } from './scanner.js';

const { state } = S;
const $view = document.getElementById('view');
const $nav = document.getElementById('nav');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');

/* ---------- hulpjes ---------- */
const SVG = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'rect', 'line', 'text', 'title']);
/** Maakt een element. Tekst gaat altijd via textContent, dus productnamen kunnen geen HTML worden. */
function h(tag, props = {}, ...kids) {
  const el = SVG_TAGS.has(tag) ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
const ICONS = {
  scan: 'M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M11 8v8M14 8v8M17 8v8',
  plus: 'M12 5v14M5 12h14', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', x: 'M6 6l12 12M18 6L6 18',
  day: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', week: 'M5 20V11M12 20V5M19 20v-6',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', star: 'M6 4h12v16l-6-4-6 4z', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
};
const icon = (n) => h('svg', { class: 'ic', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: ICONS[n] }));
const iconBtn = (n, label, onclick, cls = '') => h('button', { type: 'button', class: `icon ${cls}`, 'aria-label': label, onclick }, icon(n));
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);

const nf0 = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 1 });
const n0 = (v) => nf0.format(v);
const n1 = (v) => nf1.format(v);
const inputNum = (v) => (v === null || v === undefined ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
const fmtDate = (iso, o) => new Intl.DateTimeFormat('nl-BE', o).format(L.toDate(iso));
const uid = () => crypto.randomUUID();
const mealName = (id) => [...L.MEALS, L.OLD_MEAL].find((m) => m.id === id).name;

let toastTimer;
function toast(msg, undo) {
  clearTimeout(toastTimer);
  // Een geopende dialog ligt boven alles; toon de melding dan daarin.
  ($sheet.open ? $sheet : document.body).append($toast);
  $toast.replaceChildren(h('span', {}, msg));
  if (undo) $toast.append(h('button', { type: 'button', onclick: () => { $toast.replaceChildren(); guard(undo); } }, 'Ongedaan maken'));
  toastTimer = setTimeout(() => $toast.replaceChildren(), undo ? 7000 : 4000);
}
/** Voert een actie uit en meldt het als ze mislukt, zodat niets stil verloren gaat. */
async function guard(fn) {
  try { return await fn(); } catch (e) {
    console.error(e);
    toast('Dat is niet gelukt. Er is niets bewaard.');
  }
}

const nf2 = new Intl.NumberFormat('nl-BE', { maximumFractionDigits: 2 });
/** "33 cl", "200 g", "2 stuks (240 g)". */
function fmtAmount(x) {
  const v = L.toShown(x, x.amount);
  return x.byPiece && x.piece ? `${nf2.format(v)} ${L.pieceLabel(x, v)} (${n0(x.amount)} ${x.unit})` : `${n1(v)} ${L.shownUnit(x)}`;
}
/** Wat we van een product bewaren bij een gelogd item of vaste maaltijd. */
const portion = ({ code, name, brand, unit, drink, piece, pieceName, byPiece, per100, amount }) => ({ code, name, brand, unit, drink, piece, pieceName, byPiece, per100, amount });

/* ---------- kleuren ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
let colors = STANDAARD;
function applyColors(choice) {
  colors = geldig(choice) ? choice : STANDAARD;
  for (const [k, v] of Object.entries(thema(colors, dark.matches))) document.documentElement.style.setProperty(k, v);
}
dark.addEventListener('change', () => applyColors(colors));
function colorCard() {
  const box = h('section', { class: 'card' });
  const pick = (k) => guard(async () => { applyColors(k); draw(); await S.setColors(k); });
  function draw() {
    const same = (k) => k.hoofd === colors.hoofd && k.tweede === colors.tweede;
    const input = (label, key) => {
      const i = h('input', { type: 'color', value: colors[key], oninput: () => applyColors({ ...colors, [key]: i.value }), onchange: () => pick({ ...colors, [key]: i.value }) });
      return h('label', { class: 'colorfield' }, i, label);
    };
    box.replaceChildren(h('h2', {}, 'Kleuren'),
      h('div', { class: 'themes' }, Object.entries(THEMAS).map(([name, k]) => {
        const swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' });
        swatch.style.background = `linear-gradient(135deg, ${k.hoofd} 50%, ${k.tweede} 50%)`;
        return h('button', { type: 'button', 'aria-pressed': String(same(k)), onclick: () => pick(k) }, swatch, name);
      })),
      h('p', { class: 'own' }, 'Of kies ze zelf'),
      h('div', { class: 'grid2' }, input('Hoofdkleur', 'hoofd'), input('Tweede kleur', 'tweede')),
      h('p', { class: 'muted' }, 'Is een kleur slecht leesbaar, dan past de app ze op die plaats een beetje aan.'));
  }
  draw();
  return box;
}

/* ---------- onderblad (dialog) ---------- */
let sheetCtl = null; // wordt afgebroken zodra het blad wisselt of sluit: stopt camera en late antwoorden
function sheet(title, ...body) {
  sheetCtl?.abort();
  sheetCtl = new AbortController();
  $sheet.setAttribute('aria-label', title);
  $sheet.replaceChildren(h('div', { class: 'sheet' },
    h('header', {}, h('h2', { class: 'grow' }, title), iconBtn('x', 'Sluiten', closeSheet)), body));
  if (!$sheet.open) $sheet.showModal();
  $sheet.scrollTop = 0;
  return sheetCtl.signal;
}
function closeSheet() {
  sheetCtl?.abort(); // meteen, zodat de camera zeker stopt
  if ($sheet.open) $sheet.close();
}
$sheet.addEventListener('close', () => {
  if ($sheet.open) return; // 'close' komt met vertraging: er kan al een nieuw blad open zijn
  sheetCtl?.abort();
  document.body.append($toast);
  $sheet.replaceChildren();
});
$sheet.addEventListener('click', (e) => { if (e.target === $sheet) closeSheet(); });

/* ---------- navigatie ---------- */
let tab = 'dag';
let today = L.isoDate();
let date = today;

function render() {
  $view.replaceChildren(...{ dag: viewDay, week: viewWeek, meer: viewMore }[tab]().flat());
  const t = (id, label, ic) => h('button', {
    type: 'button', class: 'tab', 'aria-current': tab === id ? 'page' : null,
    onclick: () => { tab = id; render(); scrollTo(0, 0); },
  }, icon(ic), label);
  $nav.replaceChildren(t('dag', 'Dag', 'day'), t('week', 'Week', 'week'),
    h('button', { type: 'button', class: 'scan', onclick: () => openScan(L.mealForTime()) }, icon('scan'), 'Scan'),
    t('meer', 'Instellingen', 'gear'));
}

/* ---------- dag ---------- */
function meter(value, goal, label) {
  const w = goal ? Math.min(100, (value / goal) * 100) : 0;
  return h('svg', { class: 'meter', viewBox: '0 0 100 8', preserveAspectRatio: 'none', role: 'img', 'aria-label': `${label}: ${n0(value)}${goal ? ` van ${n0(goal)}` : ''}` },
    h('rect', { width: 100, height: 8, class: 'track' }),
    h('rect', { width: w, height: 8, class: 'fill' }));
}
function dayLabel(iso) {
  if (iso === today) return 'Vandaag';
  if (iso === L.addDays(today, -1)) return 'Gisteren';
  if (iso === L.addDays(today, 1)) return 'Morgen';
  return fmtDate(iso, { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase());
}
function viewDay() {
  const list = S.entriesOn(date);
  const sum = L.sumMacros(list);
  const g = S.goals();
  const go = (n) => () => { date = L.addDays(date, n); render(); };
  const left = g ? Math.round(g.kcal - sum.kcal) : 0;
  return [
    h('div', { class: 'row dates' }, iconBtn('left', 'Vorige dag', go(-1)),
      h('button', { type: 'button', class: 'day', onclick: () => { date = today; render(); }, 'aria-label': `${dayLabel(date)}, ga naar vandaag` },
        dayLabel(date), ' ', h('span', { class: 'muted' }, fmtDate(date, { day: 'numeric', month: 'short' }))),
      iconBtn('right', 'Volgende dag', go(1))),
    h('section', { class: 'card total', 'aria-label': 'Dagtotaal' },
      h('div', { class: 'hero' }, h('strong', {}, n0(sum.kcal)), h('span', { class: 'muted' }, g ? `/ ${n0(g.kcal)} kcal` : 'kcal'),
        g && h('span', { class: 'rest muted' }, left >= 0 ? `nog ${n0(left)}` : `${n0(-left)} boven je doel`)),
      g && meter(sum.kcal, g.kcal, 'Calorieën'),
      h('div', { class: 'trio' }, [['p', 'Eiwit'], ['c', 'Koolh.'], ['f', 'Vet']].map(([k, label]) =>
        h('div', {}, h('span', { class: 'muted' }, label),
          h('b', {}, n0(sum[k]), h('small', {}, g ? ` / ${n0(g[k])} g` : ' g')), g && meter(sum[k], g[k], label))))),
    !g && h('section', { class: 'card hint' }, h('h2', {}, 'Stel je dagdoelen in'),
      h('p', { class: 'muted' }, 'Dan zie je hoeveel je vandaag nog over hebt.'),
      h('div', { class: 'btns' }, btn('Zelf invullen', openGoals), btn('Berekenen', openCalc, 'primary'))),
    [...L.MEALS, L.OLD_MEAL].map((m) => [m, list.filter((e) => e.meal === m.id)])
      .filter(([m, items]) => m !== L.OLD_MEAL || items.length).map(([m, items]) => mealCard(m, items)),
  ].filter(Boolean);
}
function mealCard(meal, list) {
  const cl = list.reduce((a, e) => a + (e.drink ? e.amount / 10 : 0), 0);
  return h('section', { class: 'card meal', 'aria-label': meal.name },
    h('header', {}, h('h2', { class: 'grow' }, meal.name),
      list.length > 0 && h('span', { class: 'num muted' }, `${meal.id === 'dranken' && cl ? `${n1(cl)} cl · ` : ''}${n0(L.sumMacros(list).kcal)} kcal`),
      list.length > 0 && iconBtn('star', `${meal.name} bewaren als vaste maaltijd`, () => openSaveTemplate(meal, list)),
      meal !== L.OLD_MEAL && iconBtn('plus', `Toevoegen aan ${meal.name}`, () => openAdd(meal.id), 'add')),
    list.length > 0 && h('ul', { class: 'list' }, list.map((e) => {
      const m = L.macrosFor(e.per100, e.amount);
      return h('li', {}, itemBtn(e.name, `${fmtAmount(e)} · E ${n0(m.p)} · K ${n0(m.c)} · V ${n0(m.f)}`, n0(m.kcal), () => openAmount({ entry: e })));
    })));
}
function itemBtn(name, sub, right, onclick) {
  return h('button', { type: 'button', class: 'item', onclick },
    h('span', { class: 'grow' }, h('span', { class: 'name' }, name), h('span', { class: 'muted' }, sub)),
    right && h('span', { class: 'num' }, right));
}

/* ---------- toevoegen ---------- */
async function addPortions(items, meal, day = date) {
  const now = Date.now();
  const entries = items.map((x, i) => ({
    id: uid(), date: day, meal, ts: now + i, ...portion(x),
  }));
  await S.write({ put: { entries } });
  render();
  toast(`${items.length === 1 ? items[0].name.slice(0, 40) : `${items.length} producten`} toegevoegd aan ${mealName(meal).toLowerCase()}`, async () => {
    await S.write({ del: { entries: entries.map((e) => e.id) } });
    render();
  });
}
const recentProducts = () => [...state.products.values()].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));

function kcalText(p) {
  if (!L.isComplete(p.per100)) return 'waarden onvolledig';
  if (p.byPiece && p.piece) return `1 ${L.pieceLabel(p, 1)} ≈ ${n1(p.piece)} ${p.unit} · ${n0((p.per100.kcal * p.piece) / 100)} kcal`;
  return `${n0(p.per100.kcal)} kcal / 100 ${p.unit}`;
}
/** Gewoon eten uit de ingebouwde lijst: in stuks, ook zonder internet. */
function basicRow(b, count, meal) {
  const amount = b.piece * count;
  b = { ...b, byPiece: true };
  return h('li', {}, itemBtn(b.name, kcalText(b), null, () => openAmount({ product: { ...b, lastAmount: amount }, meal })),
    iconBtn('plus', `${nf2.format(count)} ${L.pieceLabel(b, count)} ${b.name} meteen toevoegen`, () => guard(async () => {
      await S.write({ put: { products: [{ ...b, lastUsed: Date.now(), lastAmount: amount }] } });
      await addPortions([{ ...b, amount }], L.mealFor(b, meal));
      closeSheet();
    }), 'add'));
}
function productRow(p, meal) {
  const sub = [p.brand, kcalText(p)].filter(Boolean).join(' · ');
  return h('li', {}, itemBtn(p.name, sub, null, () => choose(p, meal)),
    p.lastAmount && iconBtn('plus', `${p.name}: ${fmtAmount({ ...p, amount: p.lastAmount })} meteen toevoegen`, () => guard(async () => {
      await addPortions([{ ...p, amount: p.lastAmount }], L.mealFor(p, meal));
      closeSheet();
    }), 'add'));
}

function openAdd(meal) {
  const box = h('div');
  const input = h('input', { type: 'search', enterkeyhint: 'search', placeholder: 'Zoek een product', 'aria-label': 'Zoek een product', autocomplete: 'off', oninput: local });
  const form = h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); online(); } }, input, h('button', { class: 'btn primary' }, 'Zoek'));
  const signal = sheet(`Toevoegen aan ${mealName(meal).toLowerCase()}`, form,
    h('div', { class: 'btns' }, btn('Scan barcode', () => openScan(meal)), btn('Zelf invullen', () => openForm({ meal }))), box);
  const section = (title, rows) => rows.length > 0 && [h('h3', { class: 'muted sub' }, title), h('ul', { class: 'list' }, rows)];
  const matches = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    return recentProducts().filter((p) => words.every((w) => `${p.name} ${p.brand}`.toLowerCase().includes(w)));
  };
  let run = 0;
  let timer;
  signal.addEventListener('abort', () => clearTimeout(timer));
  const found = h('div', { 'aria-live': 'polite' });
  const note = (text, cls = 'muted sub') => found.replaceChildren(h('p', { class: cls }, text));
  function local() {
    run++;
    clearTimeout(timer);
    const term = input.value.trim();
    const own = matches().slice(0, term ? 5 : 20);
    const basics = term ? searchBasics(term, fold) : { items: [] };
    const templates = term ? [] : [...state.templates.values()].sort((a, b) => a.name.localeCompare(b.name));
    box.replaceChildren(...[
      section('Vaste maaltijden', templates.map((t) => h('li', {}, itemBtn(t.name, t.items.map((i) => i.name).join(', '), `${n0(L.sumMacros(t.items).kcal)} kcal`, () => openTemplate(t, meal)),
        iconBtn('plus', `${t.name} meteen toevoegen`, () => guard(async () => { await addPortions(t.items, meal); closeSheet(); }), 'add')))),
      section(term ? 'Jouw producten' : 'Recent', own.map((p) => productRow(p, meal))),
      section(basics.count !== 1 ? `Per stuk, ${nf2.format(basics.count)}×` : 'Per stuk', basics.items.filter((b) => !state.products.has(b.code) || basics.count !== 1).map((b) => basicRow(state.products.get(b.code)?.piece ? state.products.get(b.code) : b, basics.count, meal))),
      !term && !own.length && !templates.length && h('p', { class: 'muted sub' }, 'Hier komen je recente producten.'),
      found,
    ].flat().filter(Boolean));
    if (!term) found.replaceChildren();
    else if (/^[\d\s-]+$/.test(term)) note('Tik op Zoek om deze barcode op te zoeken.');
    else if (term.length < 3) note('Typ nog een letter voor suggesties.');
    else {
      if (!found.querySelector('li')) note('Zoeken…'); // vorige suggesties blijven staan tot de nieuwe er zijn
      timer = setTimeout(() => suggest(8), 300);
    }
  }
  async function suggest(limit) {
    const term = input.value.trim();
    const mine = ++run;
    let hits = null;
    try { hits = await api.searchProducts(term); } catch (e) { console.warn(e); }
    if (signal.aborted || mine !== run) return;
    if (!hits) return note('Zoeken lukt nu niet. Controleer je verbinding of vul het product zelf in.', 'error');
    const known = new Set(matches().slice(0, 5).map((p) => p.code));
    const fresh = hits.filter((p) => !known.has(p.code));
    if (!fresh.length) return hits.length ? found.replaceChildren() : note('Niets gevonden. Probeer een ander woord, scan de barcode of vul het zelf in.');
    found.replaceChildren(...section(limit > 8 ? 'Open Food Facts' : 'Is het dit?', fresh.slice(0, limit).map((p) => suggestionRow(p, meal))),
      ...(fresh.length > limit ? [btn('Meer tonen', () => suggest(25), 'wide')] : []));
  }
  function online() {
    const term = input.value.trim();
    const code = L.normalizeCode(term);
    if (code) return handleCode(code, meal);
    if (term.length < 2) return;
    clearTimeout(timer);
    input.blur();
    if (!found.querySelector('li')) note('Zoeken…');
    suggest(25);
  }
  local();
}
function suggestionRow(p, meal) {
  const pic = h('span', { class: 'thumb' }, p.thumb && h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }));
  return h('li', {}, h('button', { type: 'button', class: 'item', onclick: () => choose(p, meal) }, pic,
    h('span', { class: 'grow' }, h('span', { class: 'name' }, p.name), h('span', { class: 'muted' }, [p.brand, p.size, kcalText(p)].filter(Boolean).join(' · ')))));
}

/** Een gekozen product: eigen producten direct, zoekresultaten eerst volledig ophalen (portie, ml). */
async function choose(p, meal) {
  const mine = state.products.get(p.code);
  if (mine) return needsCheck(mine) ? handleCode(p.code, meal) : openAmount({ product: mine, meal });
  const signal = sheet(p.name, h('div', { class: 'spin', role: 'status', 'aria-label': 'Laden' }));
  let full = null;
  try { full = await api.fetchProduct(p.code); } catch (e) { console.warn(e); }
  if (signal.aborted) return;
  const best = full && (L.isComplete(full.per100) || !L.isComplete(p.per100)) ? { ...full, name: full.name || p.name } : p;
  const { thumb, size, ...product } = best;
  useProduct(product, meal);
}
function useProduct(p, meal) {
  if (p.name && L.isComplete(p.per100)) openAmount({ product: p, meal });
  else openForm({ product: p, meal, note: 'Dit product is gevonden, maar niet alle waarden zijn bekend. Vul ze aan van het etiket.' });
}

/* ---------- scannen ---------- */
/** Bewaard voor de app dranken kende: één keer opnieuw opzoeken. */
const needsCheck = (p) => p.source === 'off' && p.drink === undefined;
async function handleCode(code, meal) {
  const mine = state.products.get(code);
  if (mine && !needsCheck(mine)) return openAmount({ product: mine, meal });
  const signal = sheet('Product zoeken', h('div', { class: 'spin', role: 'status', 'aria-label': 'Zoeken' }), h('p', { class: 'muted num' }, code));
  let p;
  try { p = await api.fetchProduct(code); } catch (e) {
    console.warn(e);
    if (signal.aborted) return;
    if (mine) return openAmount({ product: mine, meal });
    sheet('Geen verbinding met de databank', h('p', {}, `Barcode ${code} kon niet opgezocht worden.`),
      h('div', { class: 'btns' }, btn('Zelf invullen', () => openForm({ code, meal })), btn('Opnieuw', () => handleCode(code, meal), 'primary')));
    return;
  }
  if (signal.aborted) return;
  if (mine) {
    const drink = p?.drink ?? false;
    return openAmount({ product: { ...mine, drink, unit: drink ? 'ml' : mine.unit, pack: p?.pack ?? null, serving: p ? p.serving : mine.serving, lastAmount: drink ? null : mine.lastAmount }, meal });
  }
  if (p) return useProduct(p, meal);
  if (L.isShopCode(code)) {
    return openForm({ meal, note: 'Dit is een weegschaalcode van de winkel: ze verandert per pakje. Vul de waarden in; je vindt het product daarna terug op naam.' });
  }
  openForm({ code, meal, note: 'Nog niet in de databank. Vul de waarden van het etiket één keer in, daarna herkent de app deze barcode.' });
}

async function openScan(meal) {
  const video = h('video', { playsinline: true, muted: true, 'aria-label': 'Camerabeeld' });
  video.muted = true;
  const err = h('p', { class: 'error', role: 'alert' });
  const cam = h('div', { class: 'cam' }, video);
  const manual = h('input', { inputmode: 'numeric', placeholder: 'Of typ de cijfers', 'aria-label': 'Barcode', autocomplete: 'off' });
  const tools = h('div', { class: 'btns' }, h('label', { class: 'btn file' }, 'Foto gebruiken',
    h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Foto van een barcode', onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      err.textContent = '';
      let code = null;
      try { code = await decodeFile(file); } catch (x) { console.warn(x); }
      if (signal.aborted) return;
      if (code) handleCode(code, meal); else err.textContent = 'Geen barcode gevonden op die foto. Neem ze recht en van dichtbij.';
    } })));
  const signal = sheet('Scan een barcode', cam, tools, err,
    h('form', { class: 'row sub', onsubmit: (e) => {
      e.preventDefault();
      const code = L.normalizeCode(manual.value);
      if (code) handleCode(code, meal); else err.textContent = 'Die cijfers kloppen niet. Een barcode heeft 8 of 13 cijfers.';
    } }, manual, h('button', { class: 'btn' }, 'Zoek')));
  const fail = (e) => {
    console.warn(e);
    cam.remove();
    err.textContent = e.name === 'NotAllowedError'
      ? 'De camera is geblokkeerd. Geef toegang in de instellingen van je browser, of gebruik een foto.'
      : 'De camera werkt hier niet. Gebruik een foto of typ de cijfers.';
  };
  try {
    const { torch } = await startCamera(video, (code) => { navigator.vibrate?.(60); handleCode(code, meal); }, fail, signal);
    if (torch && !signal.aborted) {
      let on = false;
      tools.prepend(btn('Lamp', () => torch(!on).then(() => { on = !on; }, console.warn)));
    }
  } catch (e) { if (!signal.aborted) fail(e); }
}

/* ---------- hoeveelheid ---------- */
function facts(m) {
  return [['kcal', 'kcal'], ['p', 'eiwit'], ['c', 'koolh.'], ['f', 'vet']].map(([k, l]) =>
    h('div', {}, h('b', {}, k === 'kcal' ? n0(m[k]) : n1(m[k])), h('span', {}, l)));
}
function mealSelect(value) {
  const sel = h('select', {}, [...L.MEALS, value === L.OLD_MEAL.id && L.OLD_MEAL].filter(Boolean).map((m) => h('option', { value: m.id }, m.name)));
  sel.value = value;
  return sel;
}
/** Nieuw item (product + meal) of bestaand item (entry). */
function openAmount({ product, meal, entry }) {
  const known = state.products.get((entry ?? product).code);
  const x = { ...(entry ?? product) };
  if (!x.piece && known?.piece && !x.drink) Object.assign(x, { piece: known.piece, pieceName: known.pieceName, byPiece: false });
  const day = entry?.date ?? date;
  const serving = (known ?? product)?.serving;
  const unit = L.shownUnit(x);
  const pack = x.drink ? (known ?? product)?.pack : null;
  const amount = h('input', { class: 'big', inputmode: 'decimal', value: inputNum(L.toShown(x, entry?.amount ?? L.defaultAmount(x))), oninput: update, onfocus: (e) => e.target.select() });
  const sel = mealSelect(entry?.meal ?? L.mealFor(product, meal));
  const out = h('div', { class: 'facts', 'aria-live': 'polite' });
  const err = h('p', { class: 'error', role: 'alert' });
  const set = (v) => () => { amount.value = inputNum(v); update(); };
  const label = h('span');
  const chipBox = h('div', { class: 'chips' });
  const pieceInfo = x.piece ? h('p', { class: 'muted sub' }) : null;
  const modes = x.piece ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Rekenen in' }, [[true, `${L.pieceLabel(x, 2)}`], [false, x.unit === 'ml' ? 'ml' : 'gram']].map(([by, text]) =>
    h('button', { type: 'button', 'data-by': String(by), onclick: () => {
      if (x.byPiece === by) return;
      const grams = entered();
      x.byPiece = by;
      if (grams !== null) amount.value = inputNum(L.toShown(x, grams));
      drawMode();
    } }, text))) : null;
  function drawMode() {
    const by = !!(x.piece && x.byPiece);
    label.textContent = by ? `Aantal ${L.pieceLabel(x, 2)}` : `Hoeveelheid in ${{ cl: 'centiliter (cl)', ml: 'milliliter', g: 'gram' }[unit]}`;
    modes?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.by === String(by))));
    chipBox.replaceChildren(...(by ? [0.5, 1, 2, 3, 4].map((v) => [v, v === 0.5 ? '½' : String(v)]) : [...chips]).map(([v, text]) => h('button', { type: 'button', onclick: set(v) }, text)));
    update();
  }
  // De eerste keuze per hoeveelheid wint, zodat een blikje van 33 cl niet dubbel staat.
  const chips = new Map();
  const chip = (v, text) => { if (v && !chips.has(v)) chips.set(v, `${text}${inputNum(v)} ${unit}`); };
  const plain = { ...x, byPiece: false };
  if (pack && pack <= 1000) chip(L.toShown(plain, pack), 'Hele verpakking ');
  if (serving) chip(L.toShown(plain, serving), 'Portie ');
  for (const v of x.drink ? [15, 20, 25, 33, 50] : [50, 100, 150, 200]) chip(v, '');
  const entered = () => { const v = L.parseNum(amount.value); return v === null ? null : L.fromShown(x, v); };
  function update() {
    out.replaceChildren(...facts(L.macrosFor(x.per100, entered() ?? 0)));
    if (pieceInfo) pieceInfo.textContent = `1 ${L.pieceLabel(x, 1)} weegt ongeveer ${n1(x.piece)} ${x.unit}${x.byPiece && entered() ? `, samen ${n0(entered())} ${x.unit}` : ''}.`;
  }
  const save = () => guard(async () => {
    const v = entered();
    if (!v || v > 10000) { err.textContent = 'Vul een geldige hoeveelheid in.'; amount.setAttribute('aria-invalid', 'true'); return; }
    if (entry) {
      await S.write({ put: { entries: [{ ...entry, ...portion({ ...x, amount: v }), meal: sel.value }] } });
      render();
    } else {
      await S.write({ put: { products: [{ ...x, lastUsed: Date.now(), lastAmount: v }] } });
      await addPortions([{ ...x, amount: v }], sel.value, day);
    }
    closeSheet();
  });
  sheet(x.name, x.brand && h('p', { class: 'muted' }, x.brand),
    h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
      modes, h('label', { class: 'field' }, label, amount), chipBox, pieceInfo,
      h('label', { class: 'field' }, h('span', {}, 'Maaltijd'), sel), out,
      L.looksWrong(x.per100, x.drink) && h('p', { class: 'warn' }, 'De calorieën en macro’s van dit product passen niet goed bij elkaar. Vergelijk ze even met het etiket.'),
      err,
      h('div', { class: 'btns' },
        entry
          ? btn('Verwijderen', () => guard(async () => {
            await S.write({ del: { entries: [entry.id] } });
            closeSheet(); render();
            toast(`${entry.name.slice(0, 40)} verwijderd`, async () => { await S.write({ put: { entries: [entry] } }); render(); });
          }), 'danger')
          : btn('Aanpassen', () => openForm({ product, meal: sel.value })),
        h('button', { class: 'btn primary' }, entry ? 'Bewaren' : 'Toevoegen'))));
  drawMode();
}

/* ---------- eigen product ---------- */
function field(label, input) { return h('label', { class: 'field' }, h('span', {}, label), input); }
function openForm({ product, code, meal, note }) {
  const p = product ?? { code: code ?? `eigen-${uid()}`, name: '', brand: '', unit: meal === 'dranken' ? 'ml' : 'g', drink: meal === 'dranken', serving: null, per100: {} };
  const text = (v) => h('input', { value: v ?? '', autocomplete: 'off', maxlength: 120 });
  const number = (v) => h('input', { inputmode: 'decimal', autocomplete: 'off', value: inputNum(v) });
  const f = { name: text(p.name), brand: text(p.brand), serving: number(p.serving && L.toShown({ drink: p.drink }, p.serving)), piece: number(p.piece), kcal: number(p.per100.kcal), p: number(p.per100.p), c: number(p.per100.c), f: number(p.per100.f) };
  const kind = h('select', { onchange: labels }, h('option', { value: 'g' }, 'Eten, in gram'), h('option', { value: 'cl' }, 'Drank, in cl'), h('option', { value: 'ml' }, 'Eten, in ml (saus, olie)'));
  kind.value = L.shownUnit(p);
  const servingLabel = h('span');
  const per = h('p', { class: 'muted sub' });
  function labels() {
    servingLabel.textContent = `Portie in ${kind.value} (mag leeg)`;
    pieceField.hidden = kind.value !== 'g';
    per.textContent = `Neem de kolom per 100 ${kind.value === 'g' ? 'g' : 'ml'} van het etiket.`;
  }
  const pieceField = h('label', { class: 'field' }, h('span', {}, 'Gewicht van 1 stuk in g (mag leeg)'), f.piece);
  labels();
  const err = h('p', { class: 'error', role: 'alert' });
  let confirmed = false;
  const submit = (e) => {
    e.preventDefault();
    const per100 = Object.fromEntries(L.KEYS.map((k) => [k, L.parseNum(f[k].value)]));
    const servingRaw = f.serving.value.trim();
    const drink = kind.value === 'cl';
    const shown = L.parseNum(servingRaw);
    const serving = shown && L.fromShown({ drink }, shown);
    const pieceRaw = kind.value === 'g' ? f.piece.value.trim() : '';
    const piece = L.parseNum(pieceRaw);
    const bad = [!f.name.value.trim() && f.name, pieceRaw && !piece && f.piece, ...L.KEYS.map((k) => per100[k] === null && f[k]), servingRaw && !serving && f.serving].filter(Boolean);
    for (const el of Object.values(f)) el.setAttribute('aria-invalid', bad.includes(el));
    if (bad.length) { err.textContent = 'Vul de naam en de vier waarden in. Staat er 0 op het etiket, vul dan 0 in.'; bad[0].focus(); return; }
    if (L.looksWrong(per100, drink) && !confirmed) {
      confirmed = true;
      err.textContent = 'De calorieën passen niet goed bij de macro’s. Kijk na of je kcal nam (niet kJ) en de kolom per 100. Klopt het toch, tik dan opnieuw.';
      return;
    }
    const next = { ...p, name: f.name.value.trim(), brand: f.brand.value.trim(), unit: kind.value === 'g' ? 'g' : 'ml', drink, serving, per100, source: 'eigen', lastUsed: Date.now() };
    if (drink !== !!p.drink) next.lastAmount = null; // een oude hoeveelheid in gram past niet bij cl
    if ((piece || null) !== (p.piece || null)) Object.assign(next, { piece: piece || null, pieceName: p.pieceName || 'stuk', byPiece: !!piece, lastAmount: null });
    guard(async () => {
      await S.write({ put: { products: [next] } });
      openAmount({ product: next, meal });
    });
  };
  sheet(product ? 'Waarden aanpassen' : 'Product invullen', note && h('p', { class: 'warn' }, note),
    h('form', { onsubmit: submit }, field('Naam', f.name), field('Merk (mag leeg)', f.brand),
      h('div', { class: 'grid2' }, field('Soort', kind), h('label', { class: 'field' }, servingLabel, f.serving)), pieceField, per,
      h('div', { class: 'grid2' }, field('Calorieën (kcal)', f.kcal), field('Eiwitten (g)', f.p), field('Koolhydraten (g)', f.c), field('Vetten (g)', f.f)),
      err, h('div', { class: 'btns' }, h('button', { class: 'btn primary' }, 'Bewaren en verder'))));
}

/* ---------- vaste maaltijden ---------- */
function openSaveTemplate(meal, list) {
  const name = h('input', { value: '', placeholder: `Bv. ${meal.name} werkdag`, maxlength: 60 });
  const err = h('p', { class: 'error', role: 'alert' });
  sheet('Bewaren als vaste maaltijd', h('p', { class: 'muted' }, list.map((e) => `${e.name} (${fmtAmount(e)})`).join(', ')),
    h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!name.value.trim()) { err.textContent = 'Geef de maaltijd een naam.'; name.focus(); return; }
      guard(async () => {
        const items = list.map(portion);
        await S.write({ put: { templates: [{ id: uid(), name: name.value.trim(), items }] } });
        closeSheet();
        toast('Vaste maaltijd bewaard');
      });
    } }, field('Naam', name), err, h('div', { class: 'btns' }, h('button', { class: 'btn primary' }, 'Bewaren'))));
}
function openTemplate(t, meal) {
  sheet(t.name, h('ul', { class: 'list' }, t.items.map((i) => h('li', {}, h('span', { class: 'item' }, h('span', { class: 'grow name' }, i.name), h('span', { class: 'num muted' }, fmtAmount(i)))))),
    h('div', { class: 'facts' }, facts(L.sumMacros(t.items))),
    h('div', { class: 'btns' },
      btn('Verwijderen', () => guard(async () => {
        await S.write({ del: { templates: [t.id] } });
        openAdd(meal);
        toast('Vaste maaltijd verwijderd', async () => { await S.write({ put: { templates: [t] } }); if ($sheet.open) openAdd(meal); });
      }), 'danger'),
      btn('Toevoegen', () => guard(async () => { await addPortions(t.items, meal); closeSheet(); }), 'primary')));
}

/* ---------- week ---------- */
let weekEnd = today;
function viewWeek() {
  const w = L.weekSummary([...state.entries.values()], weekEnd);
  const g = S.goals();
  const go = (n) => () => { weekEnd = L.addDays(weekEnd, n); render(); };
  const range = `${fmtDate(w.days[0].date, { day: 'numeric', month: 'short' })} – ${fmtDate(weekEnd, { day: 'numeric', month: 'short' })}`;
  return [
    h('div', { class: 'row dates' }, iconBtn('left', 'Vorige 7 dagen', go(-7)), h('h1', {}, range), iconBtn('right', 'Volgende 7 dagen', go(7))),
    h('section', { class: 'card' }, h('h2', {}, 'Gemiddeld per dag'),
      w.average
        ? [h('p', { class: 'muted' }, `Over ${w.loggedCount} ${w.loggedCount === 1 ? 'dag' : 'dagen'} waarop je iets logde`), h('div', { class: 'facts' }, facts(w.average))]
        : h('p', { class: 'muted' }, 'In deze week is nog niets gelogd.')),
    h('section', { class: 'card' }, h('h2', {}, 'Calorieën per dag'), weekChart(w.days, g?.kcal)),
    h('section', { class: 'card' }, h('h2', {}, 'Per dag in cijfers'), h('table', {},
      h('thead', {}, h('tr', {}, ['Dag', 'kcal', 'Eiwit', 'Koolh.', 'Vet'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, w.days.map((d) => h('tr', {}, h('td', {}, fmtDate(d.date, { weekday: 'short', day: 'numeric' })),
        L.KEYS.map((k) => h('td', {}, d.logged ? n0(d.total[k]) : '–'))))))),
  ];
}
function weekChart(days, goal) {
  const W = 340, H = 190, base = 164, top = 24;
  const max = Math.max(goal ?? 0, ...days.map((d) => d.total.kcal), 1);
  const y = (v) => base - (v / max) * (base - top);
  const step = W / 7;
  const bw = 24;
  return h('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `Calorieën per dag${goal ? `, doel ${n0(goal)}` : ''}` },
    h('line', { x1: 0, x2: W, y1: base, y2: base, stroke: 'var(--line)' }),
    goal && h('line', { x1: 0, x2: W, y1: y(goal), y2: y(goal), stroke: 'var(--ink-2)', 'stroke-dasharray': '4 4', 'pointer-events': 'none' }),
    days.map((d, i) => {
      const x = i * step + (step - bw) / 2;
      const t = y(d.total.kcal);
      const r = Math.min(4, base - t);
      const label = `${fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}: ${d.logged ? `${n0(d.total.kcal)} kcal` : 'niets gelogd'}`;
      const open = () => { date = d.date; tab = 'dag'; render(); scrollTo(0, 0); };
      return [
        d.total.kcal > 0 && h('path', { fill: 'var(--staaf)', d: `M${x} ${base}V${t + r}Q${x} ${t} ${x + r} ${t}H${x + bw - r}Q${x + bw} ${t} ${x + bw} ${t + r}V${base}Z` }),
        d.logged && h('text', { class: 'val', x: x + bw / 2, y: t - 6, 'text-anchor': 'middle' }, n0(d.total.kcal)),
        h('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, fmtDate(d.date, { weekday: 'short' })),
        h('rect', { class: 'hit', x: i * step, y: 0, width: step, height: H, tabindex: 0, role: 'button', 'aria-label': label, onclick: open, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } }, h('title', {}, label)),
      ];
    }),
    goal && h('text', { x: 0, y: 10 }, `- - doel ${n0(goal)} kcal`));
}

/* ---------- behoefte berekenen ---------- */
function options(list, value, attrs = {}) {
  const sel = h('select', attrs, list.map((x) => h('option', { value: x.id }, x.name)));
  sel.value = value;
  return sel;
}
function openCalc() {
  const p = S.profile();
  const number = (v, mode = 'decimal') => h('input', { inputmode: mode, autocomplete: 'off', value: inputNum(v) });
  const f = { weight: number(p?.weight), height: number(p?.height), age: number(p?.age, 'numeric') };
  const sex = options([{ id: '', name: 'Kies…' }, ...N.SEXES], p?.sex ?? '');
  const day = options(N.DAYS, p?.day ?? 'zittend');
  const aim = options(N.AIMS, p?.aim ?? 'behouden');
  const rows = h('div');
  const addSport = (s) => {
    const row = h('div', { class: 'row sport' }, options(N.SPORTS, s?.id ?? 'kracht', { 'aria-label': 'Sport' }),
      h('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: 'uur', 'aria-label': 'Uren per week', value: inputNum(s?.hours) }),
      iconBtn('x', 'Sport weghalen', () => row.remove()));
    rows.append(row);
  };
  (p ? p.sports : [null]).forEach(addSport);
  const err = h('p', { class: 'error', role: 'alert' });
  const submit = (e) => {
    e.preventDefault();
    const height = L.parseNum(f.height.value);
    const sports = [...rows.children].map((r) => ({ id: r.querySelector('select').value, raw: r.querySelector('input').value.trim() }))
      .filter((s) => s.raw && L.parseNum(s.raw) !== 0).map((s) => ({ id: s.id, hours: L.parseNum(s.raw) }));
    const next = {
      weight: L.parseNum(f.weight.value), height: height && height < 3 ? Math.round(height * 100) : height, // 1,80 m mag ook
      age: L.parseNum(f.age.value), sex: sex.value, day: day.value, aim: aim.value, sports,
    };
    const bad = N.profileErrors(next);
    for (const [k, el] of Object.entries({ ...f, sex })) el.setAttribute('aria-invalid', bad.includes(k));
    if (bad.length) {
      const text = { weight: 'je gewicht in kg', height: 'je grootte in cm', age: 'je leeftijd', sex: 'je geslacht', sports: 'je uren sport per week (samen hoogstens 40)' };
      err.textContent = `Controleer ${bad.map((k) => text[k] ?? k).join(', ')}.`;
      return;
    }
    guard(async () => { await S.setProfile(next); showNeeds(N.calcNeeds(next)); });
  };
  sheet('Bereken je behoefte', h('form', { onsubmit: submit },
    h('div', { class: 'grid2' }, field('Gewicht (kg)', f.weight), field('Grootte (cm)', f.height), field('Leeftijd', f.age), field('Geslacht', sex)),
    field('Je dag, zonder sport', day),
    h('p', { class: 'muted sub' }, 'Sport, in uren per week'), rows, btn('Sport toevoegen', () => addSport(null), 'wide'),
    field('Je doel', aim), err,
    h('p', { class: 'muted sub' }, 'Deze gegevens blijven op je toestel.'),
    h('div', { class: 'btns' }, h('button', { class: 'btn primary' }, 'Bereken'))));
}
function showNeeds(r) {
  if (r.minor) {
    sheet('Nog in de groei', h('p', {}, 'Deze berekening klopt alleen voor volwassenen. Onder 18 jaar heb je extra energie nodig om te groeien, en hoeveel verschilt per persoon.'),
      h('p', { class: 'sub' }, 'Vraag je huisarts of een diëtist wat bij jou past.'), h('div', { class: 'btns' }, btn('Terug', openCalc)));
    return;
  }
  const line = (label, v) => h('tr', {}, h('td', {}, label), h('td', {}, `${n0(v)} kcal`));
  const diff = r.goals.kcal - r.maintain;
  sheet('Jouw schatting', h('div', { class: 'facts' }, facts(r.goals)),
    r.lossBlocked && h('p', { class: 'warn' }, 'Je gewicht is al laag voor je grootte. Daarom rekent de app met op gewicht blijven, niet met afvallen.'),
    r.underweight && h('p', { class: 'warn' }, 'Je gewicht ligt onder wat voor je grootte gezond is. Bespreek het eens met je huisarts.'),
    h('table', {}, h('tbody', {}, line('Je lichaam in rust', r.rest), line('Je dag', r.daily), line('Sport, gemiddeld per dag', r.sport),
      line('Om op gewicht te blijven', r.maintain),
      r.aim !== 'behouden' && line(r.aim === 'afvallen' ? 'Minder, om rustig af te vallen' : 'Extra, om rustig bij te komen', Math.abs(diff)))),
    h('p', { class: 'muted sub' }, `Eiwit: ${n1(r.perKg)} g per kg lichaamsgewicht${r.bmi > 27.5 ? ', gerekend op een lager gewicht dan je weegt' : ''}. Vet: 30% van je calorieën. De rest is koolhydraten.`),
    h('p', { class: 'muted sub' }, 'Dit is een schatting en kan er enkele honderden kcal naast zitten. Volg je gewicht een paar weken en stuur bij. Ben je zwanger, geef je borstvoeding of heb je een aandoening, vraag dan raad aan je arts of diëtist.'),
    h('div', { class: 'btns' }, btn('Terug', openCalc), btn('Gebruik als dagdoel', () => guard(async () => {
      await S.setGoals(r.goals);
      closeSheet(); render(); toast('Dagdoelen ingesteld');
    }), 'primary')));
}

/* ---------- instellingen ---------- */
function openGoals() {
  const g = S.goals();
  const f = Object.fromEntries(L.KEYS.map((k) => [k, h('input', { inputmode: 'numeric', value: inputNum(g?.[k]), autocomplete: 'off', oninput: info })]));
  const note = h('p', { class: 'muted sub' });
  const err = h('p', { class: 'error', role: 'alert' });
  function info() {
    const [p, c, v] = ['p', 'c', 'f'].map((k) => L.parseNum(f[k].value) ?? 0);
    note.textContent = p + c + v ? `Je macro’s samen zijn ${n0(4 * p + 4 * c + 9 * v)} kcal.` : 'Eiwit en koolhydraten tellen 4 kcal per gram, vet 9.';
  }
  info();
  sheet('Dagdoelen', h('form', { onsubmit: (e) => {
    e.preventDefault();
    const v = Object.fromEntries(L.KEYS.map((k) => [k, L.parseNum(f[k].value)]));
    if (!L.KEYS.every((k) => v[k] > 0)) { err.textContent = 'Vul alle vier de doelen in.'; return; }
    guard(async () => { await S.setGoals(v); closeSheet(); render(); });
  } }, h('div', { class: 'grid2' }, field('Calorieën (kcal)', f.kcal), field('Eiwitten (g)', f.p), field('Koolhydraten (g)', f.c), field('Vetten (g)', f.f)),
  note, err, h('div', { class: 'btns' }, h('button', { class: 'btn primary' }, 'Bewaren'))));
}
async function exportBackup() {
  const data = { app: 'macrotracker', version: 1, exported: new Date().toISOString(), goals: S.goals(), colors: S.colors(), profile: S.profile(),
    entries: [...state.entries.values()], products: [...state.products.values()], templates: [...state.templates.values()] };
  const file = new File([JSON.stringify(data)], `macrotracker-${L.isoDate()}.json`, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function importBackup(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let b;
  try { b = L.readBackup(JSON.parse(await file.text())); } catch { toast('Dit is geen back-up van deze app.'); return; }
  sheet('Back-up terugzetten',
    h('p', {}, `${b.entries.length} gelogde items, ${b.products.length} producten en ${b.templates.length} vaste maaltijden.`),
    b.skipped > 0 && h('p', { class: 'warn' }, `${b.skipped === 1 ? '1 regel is' : `${b.skipped} regels zijn`} onleesbaar en ${b.skipped === 1 ? 'wordt' : 'worden'} overgeslagen.`),
    h('p', { class: 'muted sub' }, 'Wat al op dit toestel staat, blijft staan. Items die in beide zitten, krijgen de versie uit de back-up, net als je doelen, kleuren en rekengegevens.'),
    h('div', { class: 'btns' }, btn('Annuleren', closeSheet), btn('Terugzetten', () => guard(async () => {
      await S.write({ put: { entries: b.entries, products: b.products, templates: b.templates, settings: ['goals', 'colors', 'profile'].filter((k) => b[k]).map((k) => ({ key: k, value: b[k] })) } });
      applyColors(S.colors()); closeSheet(); render(); toast('Back-up teruggezet');
    }), 'primary')));
}
function viewMore() {
  const g = S.goals();
  return [
    h('h1', {}, 'Instellingen'),
    h('section', { class: 'card' }, h('h2', {}, 'Dagdoelen'),
      h('p', { class: 'muted' }, g ? `${n0(g.kcal)} kcal · ${n0(g.p)} g eiwit · ${n0(g.c)} g koolhydraten · ${n0(g.f)} g vet` : 'Nog niet ingesteld.'),
      h('div', { class: 'btns' }, btn(g ? 'Aanpassen' : 'Zelf invullen', openGoals), btn('Berekenen', openCalc))),
    colorCard(),
    h('section', { class: 'card' }, h('h2', {}, 'Back-up'),
      h('p', { class: 'muted' }, 'Je gegevens staan enkel op dit toestel. Wis je de browsergegevens of verwijder je de app, dan zijn ze weg. Maak dus af en toe een back-up.'),
      h('div', { class: 'btns' }, btn('Back-up maken', () => guard(exportBackup)),
        h('label', { class: 'btn file' }, 'Terugzetten', h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Back-up terugzetten', onchange: importBackup })))),
    h('section', { class: 'card' }, h('h2', {}, 'Op je beginscherm'),
      h('p', { class: 'muted' }, 'iPhone: open in Safari, tik op Deel en kies Zet op beginscherm. Android: open in Chrome, tik op het menu en kies App installeren.')),
    h('section', { class: 'card' }, h('h2', {}, 'Over de gegevens'),
      h('p', { class: 'muted' }, 'Productgegevens komen van ', h('a', { href: 'https://be.openfoodfacts.org', target: '_blank', rel: 'noopener' }, 'Open Food Facts'),
        ' (ODbL) en worden door vrijwilligers ingevuld. Twijfel je, volg dan het etiket.')),
  ];
}

/* ---------- start ---------- */
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'hidden') return;
  const now = L.isoDate();
  if (now === today) return;
  if (date === today) date = now; // de app stond nog open van gisteren
  if (weekEnd === today) weekEnd = now;
  today = now;
  render();
});
try {
  await S.init();
  applyColors(S.colors());
  render();
} catch (e) {
  console.error(e);
  $view.replaceChildren(h('h1', {}, 'De app kan niets bewaren'), h('p', { class: 'sub' }, 'De opslag van je browser is niet beschikbaar. Zit je in een privévenster, open de app dan in een gewoon venster.'));
}
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(console.warn);
}
