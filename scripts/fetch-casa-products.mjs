// Snapshot of the first 6 Casa Di Lumo products with images, committed so the build never depends on the store.
import { writeFile } from 'node:fs/promises';

const res = await fetch('https://casadilumo.com/products.json?limit=12');
if (!res.ok) throw new Error(`Store responded ${res.status}`);
const { products } = await res.json();

const items = products
  .filter(product => product.images?.length)
  .slice(0, 6)
  .map(product => ({
    title: product.title,
    price: product.variants[0].price,
    image: `${product.images[0].src}${product.images[0].src.includes('?') ? '&' : '?'}width=600`,
    handle: product.handle,
  }));

const out = new URL('../app/demos/casa/products.json', import.meta.url);
await writeFile(out, JSON.stringify(items, null, 2) + '\n');
console.log(`Wrote ${items.length} products`);
