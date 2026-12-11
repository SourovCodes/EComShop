// Puts sample shops and products into the LOCAL dev database, for trying
// the admin: `pnpm db:seed` (from apps/api). Rows with the same ids are
// left as they are, so running it again changes nothing. Refuses to run in
// production or against any database but one on this computer.
//
// Runs with Node's built-in TypeScript support, so it imports only packages.
import pg from 'pg';

/**
 * Why this database must not be seeded, or null if it may: only a database
 * on this computer, and never with NODE_ENV=production.
 */
export function seedRefusal(
  url: string,
  nodeEnv: string | undefined,
): string | null {
  if (nodeEnv === 'production') return 'NODE_ENV is production';
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return 'DATABASE_URL is not a URL';
  }
  return ['localhost', '127.0.0.1', '[::1]'].includes(host)
    ? null
    : `${host || 'that database'} is not on this computer`;
}

type Shop = {
  id: string;
  name: string;
  type: 'b2c' | 'b2b' | 'edu';
  domain: string;
  /** Its shop in Kontor (the CRM), to try the category sync; null: none. */
  kontorShopId: string | null;
  paymentMethods: string[];
  headerVariant: string;
  footerVariant: string;
};
type Texts = { b2c: string; b2b: string; edu: string };
type Product = {
  id: string;
  sku: string;
  /** An empty version shows the first filled one: B2C, B2B, Edu. */
  name: Texts;
  /** Both descriptions are HTML; the seed writes them directly, so keep
   * them to the allowed tags (DESCRIPTION_TAGS). */
  shortDescription: Texts;
  longDescription: Texts;
  /** null: no price set (shown, but can't be bought). */
  prices: { b2c: number | null; b2b: number | null; edu: number | null };
  stock: number;
  active: boolean;
};

const shops: Shop[] = [
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
    name: 'Home Shop',
    type: 'b2c',
    domain: 'home-shop.example.ch',
    // Kontor's test shop: Fetch from Kontor on its categories page.
    kontorShopId: '3ab38157-7269-427c-a9eb-905244c10aaf',
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
    name: 'Office Supply',
    type: 'b2b',
    domain: 'office-supply.example.ch',
    kontorShopId: null,
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    name: 'School Store',
    type: 'edu',
    domain: 'school-store.example.ch',
    kontorShopId: null,
    paymentMethods: ['stripe', 'invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
];

const products: Product[] = [
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d401',
    sku: 'NB-A5-DOT',
    name: {
      b2c: 'A5 dotted notebook',
      b2b: 'A5 dotted notebook (pack of 10)',
      edu: '',
    },
    shortDescription: {
      b2c: '<p>96 sheets of dotted paper in a hard cover.</p>',
      b2b: '',
      edu: '<p>Dotted exercise book for class, 96 sheets.</p>',
    },
    longDescription: {
      b2b: '',
      edu: '',
      b2c:
        '<h2>Details</h2><p>Dotted 5 mm grid on <strong>100 g/m² paper</strong> that fountain pens don’t bleed through.</p>' +
        '<ul><li><p>96 sheets, numbered pages</p></li><li><p>Ribbon bookmark and elastic band</p></li></ul>' +
        '<h3>Size</h3><table><tbody><tr><th><p>Format</p></th><th><p>Weight</p></th></tr><tr><td><p>A5 (148 × 210 mm)</p></td><td><p>310 g</p></td></tr></tbody></table>',
    },
    prices: { b2c: 1290, b2b: 990, edu: 850 },
    stock: 240,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d402',
    sku: 'PEN-GEL-BLK',
    name: { b2c: 'Gel pen, black (10 pack)', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 1490, b2b: 1150, edu: 990 },
    stock: 18,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d403',
    sku: 'DESK-LAMP-LED',
    name: { b2c: 'LED desk lamp', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 5900, b2b: 4790, edu: 4500 },
    stock: 0,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d404',
    sku: 'CALC-SCI-82',
    name: { b2c: 'Scientific calculator', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 3490, b2b: 2890, edu: 2490 },
    stock: 75,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d405',
    sku: 'BAG-LAPTOP-15',
    name: { b2c: 'Laptop bag 15"', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 7900, b2b: 6490, edu: 5990 },
    stock: 9,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d406',
    sku: 'PAPER-A4-500',
    name: { b2c: 'Copy paper A4, 500 sheets', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 890, b2b: 650, edu: 620 },
    stock: 1200,
    active: true,
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d407',
    sku: 'MUG-LOGO',
    name: { b2c: 'Ceramic mug', b2b: '', edu: '' },
    shortDescription: { b2c: '', b2b: '', edu: '' },
    longDescription: { b2c: '', b2b: '', edu: '' },
    prices: { b2c: 1800, b2b: 1400, edu: 1400 },
    stock: 54,
    active: false,
  },
];

// Runs only as `node scripts/seed.ts`, not when a test imports it.
if (import.meta.main) {
  const url =
    process.env.DATABASE_URL ||
    'postgres://ecomshop:ecomshop@localhost:5432/ecomshop';
  const refusal = seedRefusal(url, process.env.NODE_ENV);
  if (refusal) {
    console.error(`Refusing to seed: ${refusal}. Only a local database.`);
    process.exit(1);
  }
  await seed(url);
}

async function seed(url: string) {
  const host = new URL(url).hostname;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin');
    let added = 0;
    for (const shop of shops) {
      const result = await client.query(
        `insert into shops (id, name, type, domain, kontor_shop_id, payment_methods, header_variant, footer_variant)
         values ($1, $2, $3, $4, $5, $6::payment_method[], $7, $8)
         on conflict do nothing`,
        [
          shop.id,
          shop.name,
          shop.type,
          shop.domain,
          shop.kontorShopId,
          shop.paymentMethods,
          shop.headerVariant,
          shop.footerVariant,
        ],
      );
      added += result.rowCount ?? 0;
    }
    for (const product of products) {
      const result = await client.query(
        `insert into products (id, sku, name_b2c, name_b2b, name_edu,
           short_description_b2c, short_description_b2b, short_description_edu,
           long_description_b2c, long_description_b2b, long_description_edu,
           price_b2c, price_b2b, price_edu, stock, active)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         on conflict do nothing`,
        [
          product.id,
          product.sku,
          ...Object.values(pickTexts(product.name)),
          ...Object.values(pickTexts(product.shortDescription)),
          ...Object.values(pickTexts(product.longDescription)),
          product.prices.b2c,
          product.prices.b2b,
          product.prices.edu,
          product.stock,
          product.active,
        ],
      );
      added += result.rowCount ?? 0;
    }
    await client.query('commit');
    console.log(
      added === 0
        ? 'Sample data is already there.'
        : `Added ${added} sample shops and products to ${host}.`,
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

/** The three versions in column order. */
function pickTexts({ b2c, b2b, edu }: Texts) {
  return { b2c, b2b, edu };
}
