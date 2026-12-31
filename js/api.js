import { productFromOff } from './logic.js';

// Open Food Facts: gratis, zonder sleutel. Enkel de barcode of zoekterm wordt verstuurd.
const FIELDS = 'code,product_name,product_name_nl,product_name_fr,brands,nutriments,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,quantity,categories_tags';

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Product of null (niet gevonden). Gooit een fout als de databank onbereikbaar is. */
export async function fetchProduct(code) {
  const data = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  return data?.product ? productFromOff({ ...data.product, code }) : null;
}

export async function searchProducts(term) {
  const q = new URLSearchParams({ q: term.replace(/[^\p{L}\p{N}\s%]/gu, ' ').trim(), langs: 'nl,fr,en', page_size: '25' });
  const data = await getJson(`https://search.openfoodfacts.org/search?${q}`);
  return (data?.hits ?? []).map(productFromOff).filter((p) => p.name);
}
