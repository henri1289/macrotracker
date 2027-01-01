// Open /tests/ via een lokale webserver. Geen npm nodig.
import * as L from '../js/logic.js';
import { THEMAS, thema, contrast } from '../js/kleur.js';
import { calcNeeds, profileErrors, cleanProfile } from '../js/behoefte.js';
import { buildQueries, rankHits, searchWords } from '../js/zoek.js';
import { BASICS, searchBasics, splitCount } from '../js/basis.js';
import { fold } from '../js/zoek.js';
import { decode } from '../js/scanner.js';
import { drawEan } from './ean.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b) => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`kreeg ${x}, verwachtte ${y}`);
};
const per = { kcal: 62, p: 11, c: 4, f: 0.5 };
const entry = (o = {}) => ({ id: '1', date: '2026-12-31', meal: 'lunch', code: 'x', name: 'Skyr', brand: '', unit: 'g', amount: 200, per100: per, ts: 1, ...o });

test('parseNum: komma, punt, leeg, onzin', () => {
  eq(['12,5', '12.5', '', 'abc', '-3', '1.200,5', '0', '1,2,3'].map(L.parseNum), [12.5, 12.5, null, null, null, 1200.5, 0, null]);
});
test('macros schalen per hoeveelheid', () => eq(L.macrosFor(per, 200), { kcal: 124, p: 22, c: 8, f: 1 }));
test('optellen van een dag', () => eq(L.sumMacros([entry(), entry({ amount: 100 })]), { kcal: 186, p: 33, c: 12, f: 1.5 }));
test('barcodes: geldig, fout controlecijfer, UPC-A, EAN-8', () => {
  eq(['5400117585899', '5400117585898', '036000291452', '96385074', '123', '5400 1175 85899'].map(L.normalizeCode),
    ['5400117585899', null, '0036000291452', '96385074', null, '5400117585899']);
});
test('weegschaalcode herkennen, Lidl EAN-8 niet', () => eq([L.isShopCode('2100000000005'), L.isShopCode('20000004')], [true, false]));
test('OFF: Nederlandse naam, merk, ml en portie', () => {
  const p = L.productFromOff({ code: '1', product_name: 'Lait', product_name_nl: 'Melk', brands: 'Boni, Colruyt', serving_quantity: '250', serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 46, proteins_100g: 3.4, carbohydrates_100g: 4.8, fat_100g: 1.5 } });
  eq([p.name, p.brand, p.unit, p.serving, p.per100.kcal], ['Melk', 'Boni', 'ml', 250, 46]);
});
test('OFF: zoekresultaat met merkprefix', () => eq(L.productFromOff({ code: '1', brands: ['xx:DELHAIZE'] }).brand, 'DELHAIZE'));
test('OFF: kcal uit kJ, ontbrekend blijft null (nooit 0)', () => {
  const p = L.productFromOff({ code: '1', nutriments: { energy_100g: 418.4 } });
  eq([p.per100, L.isComplete(p.per100)], [{ kcal: 100, p: null, c: null, f: null }, false]);
});
test('onmogelijke waarden signaleren', () => {
  eq([L.looksWrong(per), L.looksWrong({ kcal: 2578, p: 28, c: 11, f: 50 }), L.looksWrong({ kcal: 100, p: 50, c: 50, f: 50 }), L.looksWrong({ kcal: 622, p: 28, c: 11, f: 50 })], [false, true, true, false]);
});
test('datums over jaar- en uurwissel', () => eq([L.addDays('2026-12-31', 1), L.addDays('2026-03-29', -1), L.addDays('2026-10-25', 1)], ['2027-01-01', '2026-03-28', '2026-10-26']));
test('weekgemiddelde telt enkel gelogde dagen', () => {
  const w = L.weekSummary([entry(), entry({ date: '2026-12-29', amount: 400 }), entry({ date: '2026-12-01' })], '2026-12-31');
  eq([w.days.length, w.loggedCount, w.average.kcal], [7, 2, 186]);
});
test('back-up: heen en terug', () => {
  const r = L.readBackup(JSON.parse(JSON.stringify({ app: 'macrotracker', entries: [entry()], products: [], templates: [], goals: { kcal: 2000, p: 1, c: 1, f: 1 } })));
  eq([r.entries.length, r.goals.kcal, r.skipped], [1, 2000, 0]);
});
test('back-up: vreemd bestand geweigerd, kapotte regels overgeslagen', () => {
  let threw = false;
  try { L.readBackup({ entries: [] }); } catch { threw = true; }
  const r = L.readBackup({ app: 'macrotracker', entries: [entry(), entry({ date: '2026-02-31' }), entry({ amount: 'x' }), null] });
  eq([threw, r.entries.length, r.skipped], [true, 1, 3]);
});
const off = (o) => L.productFromOff({ code: '1', product_name: 'x', nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0 }, ...o });
test('drank: cola in ml, blikje als standaardhoeveelheid, in cl', () => {
  const p = off({ product_quantity: 330, product_quantity_unit: 'ml', serving_quantity: 330, serving_quantity_unit: 'ml', categories_tags: ['en:beverages', 'en:sodas'] });
  eq([p.drink, p.unit, L.defaultAmount(p), L.toShown(p, L.defaultAmount(p)), L.shownUnit(p), L.mealFor(p, 'lunch')], [true, 'ml', 330, 33, 'cl', 'dranken']);
  eq(L.macrosFor(p.per100, L.fromShown(p, 33)).kcal.toFixed(1), '138.6');
});
test('drank: bier dat als 330 g in de databank staat', () => eq([off({ product_quantity: 330, product_quantity_unit: 'g', categories_tags: ['en:beverages', 'en:beers'] })].map((p) => [p.drink, p.unit]), [[true, 'ml']]));
test('drank: melk, en grote fles valt terug op een glas', () => {
  const p = off({ quantity: '1,5 l', serving_quantity: 100, serving_quantity_unit: 'ml', categories_tags: ['en:dairies', 'en:milks'] });
  eq([p.drink, p.pack, p.serving, L.defaultAmount(p)], [true, 1500, null, 250]);
});
test('geen drank: olijfolie in ml, gemalen koffie, melkpoeder, yoghurt', () => {
  eq([['750 ml', ['en:olive-oils']], ['250 g', ['en:beverages', 'en:ground-coffees', 'en:ground-coffee']], ['400 g', ['en:milks', 'en:milk-powders', 'en:powdered-milks']], ['500 g', ['en:dairies', 'en:yogurts']]].map(([quantity, categories_tags]) => off({ quantity, categories_tags }).drink), [false, false, false, false]);
});
test('water zonder waarden is 0, frisdrank zonder waarden blijft onbekend', () => {
  eq([['en:beverages', 'en:waters', 'en:unsweetened-beverages'], ['en:beverages', 'en:waters', 'en:flavored-waters'], ['en:beverages', 'en:sodas']].map((categories_tags) => off({ nutriments: {}, categories_tags }).per100.kcal), [0, null, null]);
});
test('wijn geeft geen valse waarschuwing, kJ als kcal wel', () => eq([L.looksWrong({ kcal: 82, p: 0.1, c: 0.6, f: 0 }, true), L.looksWrong({ kcal: 10, p: 0, c: 20, f: 0 }, true)], [false, true]));
test('eten toegevoegd vanuit Dranken gaat naar een maaltijd', () => eq(L.mealFor({ drink: false }, 'dranken', new Date(2026, 0, 1, 12)), 'lunch'));
test('back-up: oude snacks, dranken en kleuren blijven bewaard', () => {
  const r = L.readBackup({ app: 'macrotracker', entries: [entry({ meal: 'snacks' }), entry({ meal: 'dranken', drink: true, unit: 'ml' })], colors: { hoofd: '#112233', tweede: '#ffffff', x: 1 } });
  eq([r.entries.map((e) => [e.meal, e.drink ?? null]), r.colors, L.readBackup({ app: 'macrotracker', entries: [], colors: { hoofd: 'rood' } }).colors], [[['snacks', null], ['dranken', true]], { hoofd: '#112233', tweede: '#ffffff' }, null]);
});
test('elke kleurencombinatie blijft leesbaar, licht en donker', () => {
  const extreme = { a: { hoofd: '#ffffff', tweede: '#ffffff' }, b: { hoofd: '#000000', tweede: '#000000' }, c: { hoofd: '#ffff00', tweede: '#fffbe0' }, d: { hoofd: '#777777', tweede: '#787878' } };
  const bad = [];
  for (const [n, k] of Object.entries({ ...THEMAS, ...extreme })) for (const d of [false, true]) {
    const t = thema(k, d);
    const card = d ? '#191919' : '#ffffff';
    const ok = contrast(t['--hero'], t['--heroink']) >= 4.5 && contrast(t['--btn'], t['--btnink']) >= 4.5 && contrast(t['--sun'], t['--hero']) >= 3 && contrast(t['--staaf'], card) >= 3 && contrast(t['--accent'], d ? '#0f1110' : '#f6f7f5') >= 4.5;
    if (!ok) bad.push(`${n} ${d ? 'donker' : 'licht'}`);
  }
  eq(bad, []);
});
const me = (o) => ({ weight: 80, height: 180, age: 30, sex: 'm', day: 'zittend', aim: 'behouden', sports: [{ id: 'kracht', hours: 3 }], ...o });
test('behoefte: nagerekend voorbeeld', () => {
  const r = calcNeeds(me());
  // rust 800+1125-150+5 = 1780; x1,35 = 2403; sport 4x80x3/7 = 137; samen 2540
  eq([r.rest, Math.round(r.maintain), r.goals], [1780, 2540, { kcal: 2550, p: 130, c: 315, f: 85 }]);
});
test('behoefte: afvallen en bijkomen', () => eq([calcNeeds(me({ aim: 'afvallen' })).goals.kcal, calcNeeds(me({ aim: 'bijkomen' })).goals.kcal, calcNeeds(me({ aim: 'afvallen' })).goals.p], [2150, 2800, 145]));
test('behoefte: meer sport of gewicht geeft nooit minder', () => {
  const k = (o) => calcNeeds(me(o)).maintain;
  eq([k({ sports: [] }) < k({}), k({ weight: 70 }) < k({}), k({ day: 'actief' }) > k({}), k({ sex: 'v' }) < k({ sex: 'x' })], [true, true, true, true]);
});
test('behoefte: geen tekort bij laag gewicht, nooit onder rust, niet onder 18', () => {
  const low = calcNeeds(me({ weight: 60, aim: 'afvallen' }));
  let under = 0;
  for (const weight of [66, 90, 150, 250]) for (const age of [18, 50, 90]) for (const sex of ['m', 'v']) {
    const r = calcNeeds(me({ weight, age, sex, aim: 'afvallen', sports: [] }));
    if (r.goals.kcal < r.rest - 25) under++;
  }
  eq([low.aim, low.lossBlocked, low.goals.kcal === calcNeeds(me({ weight: 60 })).goals.kcal, under, calcNeeds(me({ age: 17 }))], ['behouden', true, true, 0, { minor: true }]);
});
test('behoefte: macro’s tellen op tot de calorieën', () => {
  const off = [];
  for (const weight of [50, 80, 120, 200]) for (const aim of ['behouden', 'afvallen', 'bijkomen']) {
    const { goals: g } = calcNeeds(me({ weight, aim }));
    if (Math.abs(4 * g.p + 4 * g.c + 9 * g.f - g.kcal) > 15) off.push([weight, aim, g]);
  }
  eq(off, []);
});
test('behoefte: foute invoer geweigerd', () => eq([profileErrors(me()), profileErrors(me({ weight: null, sex: '', sports: [{ id: 'kracht', hours: 50 }] })), cleanProfile({ x: 1 })], [[], ['weight', 'sex', 'sports'], null]));
test('zoeken: woorden zonder leestekens, lidwoorden of zoekcodes', () => {
  eq([searchWords('Melk van de Boni!'), searchWords('a AND (b* OR "c")~'), searchWords('de')], [['melk', 'boni'], ['a', 'b', 'c'], ['de']]);
});
test('zoeken: met en zonder puntjes, half woord, en vertaling', () => {
  const a = buildQueries('tonissteiner vruchtenk').strict;
  const b = buildQueries('tönissteiner').strict;
  eq([a.includes('tönissteiner*'), a.includes('früchtekorb*'), b.includes('tonissteiner*'), a.includes('~')], [true, true, true, false]);
});
const hit = (code, product_name, brand, o) => ({ code, product_name, brands: [`xx:${brand}`], ...o });
test('zoeken: beste match eerst, dubbels en rommel weg', () => {
  const hits = [hit('1', 'Indian tonic', 'Schweppes', { unique_scans_n: 900 }), hit('2', 'Tonissteiner', 'TÖNISSTEINER', { unique_scans_n: 5 }), hit('3', 'Früchtekorb fit', 'TÖNISSTEINER'), hit('4', 'tonissteiner', 'Tönissteiner')];
  eq(rankHits(hits, 'tonissteiner vruchtenkorf', 9).map((x) => x.code), ['3', '2']);
});
test('zoeken: typfout telt mee, Belgisch product gaat voor', () => {
  eq([rankHits([hit('1', 'Nutella', 'Ferrero')], 'nutela', 9).length, rankHits([hit('3017620422003', 'Choco', 'x'), hit('5400117585899', 'Choco', 'y')], 'choco', 9)[0].code], [1, '5400117585899']);
});
const names = (t) => searchBasics(t, fold).items.map((b) => b.name);
test('stuks: banaan is 1 stuk van 120 g en 107 kcal', () => {
  const [b] = searchBasics('banaan', fold).items;
  eq([b.name, L.defaultAmount(b), L.toShown(b, 120), L.fromShown(b, 2), Math.round(L.macrosFor(b.per100, L.defaultAmount(b)).kcal), L.pieceLabel(b, 1), L.pieceLabel(b, 2)], ['Banaan', 120, 1, 240, 107, 'stuk', 'stuks']);
});
test('stuks: meervoud, aantal vooraan, geen rommel', () => {
  eq([names('bananen'), splitCount('2 bananen'), splitCount('halve avocado'), splitCount('7 up').rest, names('eieren'), names('boterham'), names('b'), names('pindakaas'), names('appel')[0]],
    [['Banaan'], { count: 2, rest: 'bananen' }, { count: 0.5, rest: 'avocado' }, 'up', ['Ei'], ['Wit brood', 'Volkoren brood'], [], [], 'Appel']);
});
test('stuks: ingebouwde waarden zijn volledig en geloofwaardig', () => eq(BASICS.filter((b) => !L.isComplete(b.per100) || L.looksWrong(b.per100) || !(b.piece > 0)).map((b) => b.name), []));
test('stuks: uit de portie op de verpakking, niet bij "1 portion" of drank', () => {
  const p = (o) => L.productFromOff({ code: '1', serving_quantity: 25, ...o }).piece ?? null;
  eq([p({ serving_size: '2 biscuits (25 g)' }), p({ serving_size: '1 portion (25 g)' }), p({ serving_size: '25 g' }), p({ serving_size: '1 piece', categories_tags: ['en:beverages'] }), p({ categories_tags: ['en:fruits', 'en:bananas'] }), p({ categories_tags: ['en:bananas', 'en:dried-bananas'] })], [12.5, null, null, null, 120, null]);
});
test('stuks: gewone producten blijven in gram', () => eq([L.toShown({ unit: 'g' }, 80), L.toShown({ drink: true }, 330), L.defaultAmount({ unit: 'g', serving: 30 })], [80, 33, 30]));
test('stuks: back-up bewaart het stuksgewicht', () => {
  const r = L.readBackup({ app: 'macrotracker', entries: [entry({ piece: 120, pieceName: 'stuk', byPiece: true })] }).entries[0];
  eq([r.piece, r.pieceName, r.byPiece, 'piece' in L.readBackup({ app: 'macrotracker', entries: [entry()] }).entries[0]], [120, 'stuk', true, false]);
});
for (const code of ['5400117585899', '3017620422003', '96385074']) {
  test(`scanner leest ${code}`, async () => {
    const cv = drawEan(code);
    eq(await decode(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height)), code);
  });
}
test('scanner leest een gekantelde, wazige code', async () => {
  const src = drawEan('5400117585899');
  const cv = Object.assign(document.createElement('canvas'), { width: 900, height: 600 });
  const g = cv.getContext('2d');
  g.fillStyle = '#ccc'; g.fillRect(0, 0, 900, 600);
  g.filter = 'blur(1px)'; g.translate(450, 300); g.rotate(0.15); g.drawImage(src, -src.width / 2, -src.height / 2);
  eq(await decode(g.getImageData(0, 0, 900, 600)), '5400117585899');
});
test('scanner geeft null zonder barcode', async () => eq(await decode(new ImageData(300, 200)), null));

const lines = await Promise.all(tests.map(async ([name, fn]) => {
  try { await fn(); return `OK    ${name}`; } catch (e) { return `FOUT  ${name}: ${e.message}`; }
}));
const bad = lines.filter((l) => l.startsWith('FOUT')).length;
document.getElementById('out').textContent = `${lines.length - bad}/${lines.length} geslaagd\n\n${lines.join('\n')}`;
