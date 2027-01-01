// Zuivere rekenlogica: geen DOM, geen netwerk, dus apart te testen (zie tests/).
import { geldig as validColors } from './kleur.js';
import { cleanProfile } from './behoefte.js';
import { pieceOf } from './basis.js';

export const KEYS = ['kcal', 'p', 'c', 'f'];
export const MEALS = [
  { id: 'ontbijt', name: 'Ontbijt' },
  { id: 'lunch', name: 'Lunch' },
  { id: 'avondeten', name: 'Avondeten' },
  { id: 'dranken', name: 'Dranken' },
];
/** Vroeger was er een vak Snacks. Wat daarin staat, blijft zichtbaar; nieuw toevoegen kan er niet meer. */
export const OLD_MEAL = { id: 'snacks', name: 'Snacks' };
const MEAL_IDS = [...MEALS, OLD_MEAL].map((m) => m.id);

/** Leest "12,5", "12.5" of een getal. Geeft null bij leeg, ongeldig of negatief. */
export function parseNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string') return null;
  let s = value.trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

export function macrosFor(per100, amount) {
  return Object.fromEntries(KEYS.map((k) => [k, ((per100[k] || 0) * amount) / 100]));
}

export function sumMacros(entries) {
  const total = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries) {
    const m = macrosFor(e.per100, e.amount);
    for (const k of KEYS) total[k] += m[k];
  }
  return total;
}

export function isComplete(per100) {
  return KEYS.every((k) => typeof per100?.[k] === 'number');
}

/** Controlecijfer voor EAN-8 en EAN-13 (UPC-A wordt EAN-13). Geeft null als de code niet klopt. */
export function normalizeCode(raw) {
  let s = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^\d+$/.test(s)) return null;
  if (s.length === 12) s = `0${s}`;
  if (s.length !== 8 && s.length !== 13) return null;
  const digits = [...s].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check ? s : null;
}

/** EAN-13 met prefix 2: weegschaalcode van de winkel, met gewicht of prijs erin. */
export function isShopCode(code) {
  return code.length === 13 && code[0] === '2';
}

function num(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

function per100FromOff(n = {}) {
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null) {
    const kj = num(n['energy-kj_100g']) ?? num(n.energy_100g);
    if (kj !== null) kcal = kj / 4.184;
  }
  const r = (v) => (v === null ? null : Math.round(v * 10) / 10);
  return {
    kcal: r(kcal),
    p: r(num(n.proteins_100g)),
    c: r(num(n.carbohydrates_100g)),
    f: r(num(n.fat_100g)),
  };
}

const cleanBrand = (b) =>
  (Array.isArray(b) ? b : String(b ?? '').split(','))
    .map((x) => String(x).replace(/^[a-z]{2}:/, '').trim())
    .filter(Boolean)[0] ?? '';

// Melk staat in de databank bij zuivel en niet altijd bij dranken.
const DRINK_TAGS = new Set(['en:beverages', 'en:milks', 'en:buttermilks', 'en:dairy-drinks', 'en:fermented-milk-drinks', 'en:milk-substitutes', 'en:plant-based-milk-alternatives']);
const DRY = /powder|instant|ground-coffee|coffee-beans|coffee-capsules|coffee-pods|tea-bags|dehydrated|dried|condensed|cream|yogurt/;
/** Is het een drank? De categorie beslist; zonder categorie telt de inhoud in ml, cl of liter. */
export function isDrink(o) {
  const tags = Array.isArray(o.categories_tags) ? o.categories_tags : [];
  const liquid = packOf(o).unit === 'ml';
  if (!tags.length) return liquid;
  if (!tags.some((t) => DRINK_TAGS.has(t))) return false;
  return liquid || !tags.some((t) => DRY.test(t));
}
const LIQUID = { ml: 1, cl: 10, dl: 100, l: 1000 };
/** Inhoud van de verpakking, in g of ml. */
function packOf(o) {
  const size = num(o.product_quantity);
  if (size > 0 && ['g', 'ml'].includes(o.product_quantity_unit)) return { size, unit: o.product_quantity_unit };
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l)\b/i.exec(o.quantity ?? '');
  if (m) return { size: Math.round(Number(m[1].replace(',', '.')) * LIQUID[m[2].toLowerCase()]), unit: 'ml' };
  return { size: null, unit: o.serving_quantity_unit === 'ml' ? 'ml' : 'g' };
}
/** Op bronwater staan vaak geen voedingswaarden: dat is 0, niet onbekend. */
function isPlainWater(o, per100) {
  const tags = Array.isArray(o.categories_tags) ? o.categories_tags : [];
  return KEYS.every((k) => per100[k] === null) && tags.some((t) => ['en:waters', 'en:spring-waters', 'en:mineral-waters'].includes(t))
    && !tags.some((t) => /flavou?red|sweetened-beverages|sodas/.test(t) && !t.includes('unsweetened'));
}

/** Dranken tonen we in cl, sommig eten in stuks; bewaard wordt alles in g of ml. */
const inPieces = (x) => x.byPiece === true && x.piece > 0;
const perShown = (x) => (inPieces(x) ? x.piece : x.drink ? 10 : 1);
export const shownUnit = (x) => (x.drink ? 'cl' : x.unit);
export const toShown = (x, amount) => amount / perShown(x);
export const fromShown = (x, value) => value * perShown(x);
export function pieceLabel(x, count) {
  const name = x.pieceName || 'stuk';
  return count > 1 ? `${name}s` : name;
}

/** Een drank gaat naar Dranken, eten nooit. */
export function mealFor(product, meal, now = new Date()) {
  if (product.drink) return 'dranken';
  return meal === 'dranken' ? mealForTime(now) : meal;
}
export function defaultAmount(p) {
  if (p.lastAmount) return p.lastAmount;
  if (inPieces(p)) return p.piece;
  if (!p.drink) return p.serving ?? 100;
  if (p.pack && p.pack <= 500) return p.pack; // blikje of flesje
  return p.serving ?? 250;
}

/** Zet een Open Food Facts-product (barcode of zoekresultaat) om naar ons formaat. */
export function productFromOff(o) {
  const serving = num(o.serving_quantity);
  const drink = isDrink(o);
  const pack = packOf(o);
  const per100 = per100FromOff(o.nutriments ?? {});
  // Bij dranken is 100 ml meestal de etiketkolom en 1 liter de fles, geen portie.
  const usable = serving > 0 && (!drink || (serving !== 100 && serving <= 500));
  const piece = drink ? null : pieceOf(o, serving);
  return {
    code: String(o.code),
    name: String(o.product_name_nl || o.product_name || o.product_name_fr || '').trim(),
    brand: cleanBrand(o.brands),
    unit: drink || pack.unit === 'ml' || o.serving_quantity_unit === 'ml' ? 'ml' : 'g',
    drink,
    pack: pack.size,
    ...(piece ? { piece, pieceName: 'stuk', byPiece: true } : {}),
    serving: usable ? serving : null,
    per100: isPlainWater(o, per100) ? { kcal: 0, p: 0, c: 0, f: 0 } : per100,
    source: 'off',
  };
}

/** Open Food Facts wordt door vrijwilligers ingevuld: signaleer waarden die niet kunnen kloppen. */
export function looksWrong(per100, drink = false) {
  if (!isComplete(per100)) return false;
  const { kcal, p, c, f } = per100;
  if (p + c + f > 105 || kcal > 905) return true;
  const expected = 4 * p + 4 * c + 9 * f;
  // Alcohol levert calorieën zonder macro's, dus bij dranken is méér kcal normaal (sterkedrank tot zo'n 350).
  if (drink && kcal >= expected) return kcal > 350;
  const diff = Math.abs(expected - kcal);
  return diff > 40 && diff > 0.3 * Math.max(expected, kcal);
}

export function isoDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // middag: zomer- en winteruur verschuiven de dag niet
}

export function addDays(iso, n) {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

export function mealForTime(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4 && h < 11) return 'ontbijt';
  if (h >= 11 && h < 16) return 'lunch';
  return 'avondeten';
}

export function weekSummary(entries, endIso) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(endIso, -i);
    const list = entries.filter((e) => e.date === date);
    days.push({ date, logged: list.length > 0, total: sumMacros(list) });
  }
  const logged = days.filter((d) => d.logged);
  const average = logged.length
    ? Object.fromEntries(KEYS.map((k) => [k, logged.reduce((a, d) => a + d.total[k], 0) / logged.length]))
    : null;
  return { days, average, loggedCount: logged.length };
}

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const validDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && isoDate(toDate(v)) === v;

function cleanItem(x) {
  const per100 = {};
  for (const k of KEYS) per100[k] = num(x?.per100?.[k]);
  if (!isComplete(per100) || !str(x.name) || !str(x.code)) return null;
  const drink = typeof x.drink === 'boolean' ? { drink: x.drink } : {};
  const grams = num(x.piece);
  const piece = grams > 0 ? { piece: grams, pieceName: str(x.pieceName, 20) || 'stuk', byPiece: x.byPiece === true } : {};
  return { ...piece, code: str(x.code), name: str(x.name), brand: str(x.brand), unit: x.unit === 'ml' || x.drink === true ? 'ml' : 'g', ...drink, per100 };
}
function cleanPortion(x) {
  const item = cleanItem(x);
  const amount = num(x?.amount);
  return item && amount > 0 ? { ...item, amount } : null;
}

/** Controleert een back-upbestand. Gooit een fout als het geen back-up is; telt ongeldige regels. */
export function readBackup(data) {
  if (data?.app !== 'macrotracker' || !Array.isArray(data.entries)) throw new Error('Geen back-up van deze app');
  let skipped = 0;
  const pick = (list, fn) =>
    (Array.isArray(list) ? list : []).map(fn).filter((x) => (x ? true : (skipped++, false)));
  const entries = pick(data.entries, (x) => {
    const p = cleanPortion(x);
    if (!p || !str(x.id) || !validDate(x.date) || !MEAL_IDS.includes(x.meal)) return null;
    return { ...p, id: str(x.id), date: x.date, meal: x.meal, ts: num(x.ts) ?? 0 };
  });
  const products = pick(data.products, (x) => {
    const p = cleanItem(x);
    return p && {
      ...p, serving: num(x.serving) || null, pack: num(x.pack) || null, source: x.source === 'off' ? 'off' : 'eigen',
      lastUsed: num(x.lastUsed) ?? 0, lastAmount: num(x.lastAmount) || null,
    };
  });
  const templates = pick(data.templates, (x) => {
    const items = (Array.isArray(x?.items) ? x.items : []).map(cleanPortion).filter(Boolean);
    return str(x?.id) && str(x?.name) && items.length ? { id: str(x.id), name: str(x.name), items } : null;
  });
  let goals = null;
  if (data.goals) {
    goals = Object.fromEntries(KEYS.map((k) => [k, num(data.goals[k])]));
    if (!KEYS.every((k) => goals[k] > 0)) goals = null;
  }
  const colors = validColors(data.colors) ? { hoofd: data.colors.hoofd, tweede: data.colors.tweede } : null;
  return { entries, products, templates, goals, colors, profile: cleanProfile(data.profile), skipped };
}
