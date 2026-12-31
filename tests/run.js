// Open /tests/ via een lokale webserver. Geen npm nodig.
import * as L from '../js/logic.js';
import { THEMAS, thema, contrast } from '../js/kleur.js';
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
