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
  paymentMethods: string[];
  headerVariant: string;
  footerVariant: string;
};
type Product = {
  id: string;
  sku: string;
  name: string;
  description: string;
  prices: { b2c: number; b2b: number; edu: number };
  stock: number;
  shopIds: string[];
};

const shops: Shop[] = [
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
    name: 'Home Shop',
    type: 'b2c',
    domain: 'home-shop.example.ch',
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
    name: 'Office Supply',
    type: 'b2b',
    domain: 'office-supply.example.ch',
    paymentMethods: ['invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
  {
    id: '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    name: 'School Store',
    type: 'edu',
    domain: 'school-store.example.ch',
    paymentMethods: ['card', 'twint', 'invoice'],
    headerVariant: 'default',
    footerVariant: 'default',
  },
];

const products: Product[] = [
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d401',
    sku: 'NB-A5-DOT',
    name: 'A5 dotted notebook',
    description: '',
    prices: { b2c: 1290, b2b: 990, edu: 850 },
    stock: 240,
    shopIds: [
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    ],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d402',
    sku: 'PEN-GEL-BLK',
    name: 'Gel pen, black (10 pack)',
    description: '',
    prices: { b2c: 1490, b2b: 1150, edu: 990 },
    stock: 18,
    shopIds: [
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    ],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d403',
    sku: 'DESK-LAMP-LED',
    name: 'LED desk lamp',
    description: '',
    prices: { b2c: 5900, b2b: 4790, edu: 4500 },
    stock: 0,
    shopIds: [
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
    ],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d404',
    sku: 'CALC-SCI-82',
    name: 'Scientific calculator',
    description: '',
    prices: { b2c: 3490, b2b: 2890, edu: 2490 },
    stock: 75,
    shopIds: ['0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03'],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d405',
    sku: 'BAG-LAPTOP-15',
    name: 'Laptop bag 15"',
    description: '',
    prices: { b2c: 7900, b2b: 6490, edu: 5990 },
    stock: 9,
    shopIds: [
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b01',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    ],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d406',
    sku: 'PAPER-A4-500',
    name: 'Copy paper A4, 500 sheets',
    description: '',
    prices: { b2c: 890, b2b: 650, edu: 620 },
    stock: 1200,
    shopIds: [
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b02',
      '0b6f3c1e-5a2d-4e8b-9c41-6d2f7a8e1b03',
    ],
  },
  {
    id: '7c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d407',
    sku: 'MUG-LOGO',
    name: 'Ceramic mug',
    description: '',
    prices: { b2c: 1800, b2b: 1400, edu: 1400 },
    stock: 54,
    shopIds: [],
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
        `insert into shops (id, name, type, domain, payment_methods, header_variant, footer_variant)
         values ($1, $2, $3, $4, $5::payment_method[], $6, $7)
         on conflict do nothing`,
        [
          shop.id,
          shop.name,
          shop.type,
          shop.domain,
          shop.paymentMethods,
          shop.headerVariant,
          shop.footerVariant,
        ],
      );
      added += result.rowCount ?? 0;
    }
    for (const product of products) {
      const result = await client.query(
        `insert into products (id, sku, name, description, price_b2c, price_b2b, price_edu, stock)
         values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict do nothing`,
        [
          product.id,
          product.sku,
          product.name,
          product.description,
          product.prices.b2c,
          product.prices.b2b,
          product.prices.edu,
          product.stock,
        ],
      );
      added += result.rowCount ?? 0;
      if (result.rowCount) {
        for (const shopId of product.shopIds) {
          await client.query(
            'insert into product_shops (product_id, shop_id) values ($1, $2) on conflict do nothing',
            [product.id, shopId],
          );
        }
      }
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
