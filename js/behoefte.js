// Schat de dagelijkse behoefte van een gezonde volwassene.
// Rust: Mifflin-St Jeor. Sport: MET-waarden (Compendium of Physical Activities), verspreid over de week.
export const SPORTS = [
  { id: 'kracht', name: 'Krachttraining', met: 5, strength: true },
  { id: 'lopen', name: 'Lopen', met: 8.3 },
  { id: 'fietsen', name: 'Fietsen', met: 7.5 },
  { id: 'wandelen', name: 'Stevig wandelen', met: 3.5 },
  { id: 'zwemmen', name: 'Zwemmen', met: 5.8 },
  { id: 'voetbal', name: 'Voetbal', met: 7 },
  { id: 'basketbal', name: 'Basketbal', met: 6.5 },
  { id: 'tennis', name: 'Tennis of padel', met: 7.3 },
  { id: 'groepsles', name: 'Aerobics of dans', met: 7.3 },
  { id: 'yoga', name: 'Yoga', met: 2.5 },
  { id: 'andere', name: 'Andere sport', met: 6 },
];
export const DAYS = [
  { id: 'zittend', name: 'Vooral zittend (bureau, studie)', factor: 1.35 },
  { id: 'gemengd', name: 'Afwisselend zitten en bewegen', factor: 1.5 },
  { id: 'actief', name: 'Vooral staand of lichamelijk werk', factor: 1.7 },
];
export const AIMS = [
  { id: 'behouden', name: 'Op gewicht blijven' },
  { id: 'afvallen', name: 'Rustig afvallen' },
  { id: 'bijkomen', name: 'Rustig bijkomen, spieren opbouwen' },
];
export const SEXES = [
  { id: 'm', name: 'Man', base: 5 },
  { id: 'v', name: 'Vrouw', base: -161 },
  { id: 'x', name: 'Zeg ik liever niet (gemiddelde)', base: -78 },
];
const has = (list, id) => list.some((x) => x.id === id);
const between = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;

/** Geeft de namen van de velden die niet kloppen. */
export function profileErrors(p) {
  return [
    !between(p?.weight, 30, 300) && 'weight', !between(p?.height, 120, 230) && 'height', !between(p?.age, 1, 110) && 'age',
    !has(SEXES, p?.sex) && 'sex', !has(DAYS, p?.day) && 'day', !has(AIMS, p?.aim) && 'aim',
    !(Array.isArray(p?.sports) && p.sports.every((s) => has(SPORTS, s?.id) && between(s.hours, 0.1, 40))
      && p.sports.reduce((a, s) => a + s.hours, 0) <= 40) && 'sports',
  ].filter(Boolean);
}
export function cleanProfile(p) {
  if (profileErrors(p).length) return null;
  const { weight, height, age, sex, day, aim, sports } = p;
  return { weight, height, age, sex, day, aim, sports: sports.map(({ id, hours }) => ({ id, hours })) };
}

const round = (v, step) => Math.round(v / step) * step;

/** Verwacht een geldig profiel. Onder 18 jaar gelden deze formules niet: dan { minor: true }. */
export function calcNeeds(p) {
  if (p.age < 18) return { minor: true };
  const m = p.height / 100;
  const bmi = p.weight / (m * m);
  const rest = 10 * p.weight + 6.25 * p.height - 5 * p.age + SEXES.find((s) => s.id === p.sex).base;
  const daily = rest * (DAYS.find((d) => d.id === p.day).factor - 1);
  const hours = p.sports.reduce((a, s) => a + s.hours, 0);
  // MET min 1: het verbruik in rust zit al in de basis.
  const sport = p.sports.reduce((a, s) => a + ((SPORTS.find((x) => x.id === s.id).met - 1) * p.weight * s.hours) / 7, 0);
  const maintain = rest + daily + sport;

  // Bij een laag gewicht stelt de app nooit een tekort voor.
  const lowWeight = bmi < 20;
  const aim = p.aim === 'afvallen' && lowWeight ? 'behouden' : p.aim;
  let target = maintain;
  if (aim === 'afvallen') target = Math.max(rest, maintain - Math.min(500, maintain * 0.15));
  if (aim === 'bijkomen') target = maintain + Math.min(300, maintain * 0.1);

  const strength = p.sports.some((s) => s.hours >= 1 && SPORTS.find((x) => x.id === s.id).strength);
  let perKg = 0.9;
  if (hours > 0) perKg = 1.2;
  if (hours >= 2) perKg = 1.4;
  if (strength || hours >= 5) perKg = 1.6;
  if (aim !== 'behouden') perKg += 0.2;
  if (p.age >= 65) perKg = Math.max(perKg, 1.2);
  // Bij een hoog gewicht rekenen we eiwit niet op elke kilo: hoogstens het gewicht bij BMI 27,5.
  const proteinWeight = Math.min(p.weight, 27.5 * m * m);

  const kcal = round(target, 50);
  const protein = round(perKg * proteinWeight, 5);
  const f = round((kcal * 0.3) / 9, 5);
  const c = Math.max(0, round((kcal - 4 * protein - 9 * f) / 4, 5));
  return { goals: { kcal, p: protein, c, f }, rest, daily, sport, maintain, perKg, bmi, aim, lossBlocked: aim !== p.aim, underweight: bmi < 18.5 };
}
