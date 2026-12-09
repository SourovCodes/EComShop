// Replaces every product in the LOCAL dev database with the ones in a Kontor
// export (.xlsx), as test data: `pnpm db:import-products <file.xlsx>` (from
// apps/api). Shops stay. The file itself is not part of the repo. Refuses to
// run in production or against any database but one on this computer, like
// db:seed.
//
// From the sheet "Products": Artnr (SKU), Shoptitel / Kurztext / Langtext per
// shop type (B2C, B2B, EDU), price_b2c / price_b2b / price_edu (CHF),
// Lagerbestand (stock) and Ws_aktiv (active). Adjusted to the product rules:
// - SKUs are uppercased, with "_" turned into "-".
// - The B2C title falls back to Bez1; a B2B or Edu text equal to the B2C one
//   is left empty (the admin then shows the B2C text).
// - Short descriptions become plain text, cut to 300 characters.
// - Long descriptions are cleaned like the API does on save; plain text
//   becomes one paragraph per line.
// - A product without all three prices is skipped (listed at the end).
//
// Runs with Node's built-in TypeScript support.
import { productInputSchema, type ProductInput } from '@ecomshop/shared';
import pg from 'pg';
import { readSheet } from 'read-excel-file/node';
import sanitizeHtml from 'sanitize-html';
import { cleanLongDescription } from '../src/catalog/long-description.ts';
import { seedRefusal } from './seed.ts';

const SHORT_MAX = 300;
const TYPES = [
  ['b2c', 'B2C'],
  ['b2b', 'B2B'],
  ['edu', 'EDU'],
] as const;

type Row = Record<string, unknown>;

/** A cell as trimmed text ('' when empty). */
function text(row: Row, column: string): string {
  const value = row[column];
  return value === null || value === undefined ? '' : String(value).trim();
}

/** CHF to rappen, or null when the cell is empty or not a price. */
function rappen(row: Row, column: string): number | null {
  const value = text(row, column);
  if (value === '') return null;
  const chf = Number(value);
  return Number.isFinite(chf) && chf >= 0 ? Math.round(chf * 100) : null;
}

/** HTML or text as plain text on one line, cut at a word to `max`. */
export function plainText(html: string, max = SHORT_MAX): string {
  // Block ends become spaces, so words of two paragraphs don't run together.
  const spaced = html.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, ' ');
  const plain = sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    // sanitize-html decodes entities (&auml; → ä), then escapes these again.
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(' '));
  return `${(atWord || cut).replace(/[\s,;:.–-]+$/, '')}…`;
}

/** The export's long text as the editor's HTML. */
export function longHtml(value: string): string {
  if (!/<[a-z][\s\S]*>/i.test(value)) {
    // Plain text: one paragraph per line.
    const escape = (line: string) =>
      line
        .replace(/&(?![#a-zA-Z0-9]+;)/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    value = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escape(line)}</p>`)
      .join('');
  }
  // div → p and b/i → strong/em before cleaning, so they keep their meaning.
  const clean = cleanLongDescription(
    value
      .replace(/<(\/?)div\b[^>]*>/gi, '<$1p>')
      .replace(/<(\/?)b\b[^>]*>/gi, '<$1strong>')
      .replace(/<(\/?)i\b[^>]*>/gi, '<$1em>'),
  );
  // Text with only line breaks goes into one paragraph, as the editor saves it.
  return clean && !/<(p|ul|ol|h2|h3|table)\b/.test(clean)
    ? `<p>${clean}</p>`
    : clean;
}

/** B2B and Edu versions equal to the B2C one are left empty. */
function versions(b2c: string, b2b: string, edu: string) {
  return { b2c, b2b: b2b === b2c ? '' : b2b, edu: edu === b2c ? '' : edu };
}

export function toProduct(
  row: Row,
): { product: ProductInput } | { skipped: string } {
  const sku = text(row, 'Artnr').toUpperCase().replace(/_/g, '-');
  const prices = {
    b2c: rappen(row, 'price_b2c'),
    b2b: rappen(row, 'price_b2b'),
    edu: rappen(row, 'price_edu'),
  };
  const missing = Object.entries(prices)
    .filter(([, price]) => price === null)
    .map(([type]) => type.toUpperCase());
  if (missing.length > 0)
    return { skipped: `${sku}: no ${missing.join('/')} price` };

  const name = Object.fromEntries(
    TYPES.map(([key, col]) => [key, text(row, `Shoptitel [${col}]`)]),
  ) as Record<(typeof TYPES)[number][0], string>;
  name.b2c ||= text(row, 'Bez1');
  const short = Object.fromEntries(
    TYPES.map(([key, col]) => [key, plainText(text(row, `Kurztext [${col}]`))]),
  ) as typeof name;
  const long = Object.fromEntries(
    TYPES.map(([key, col]) => [key, longHtml(text(row, `Langtext [${col}]`))]),
  ) as typeof name;

  const parsed = productInputSchema.safeParse({
    sku,
    name: versions(name.b2c, name.b2b, name.edu),
    shortDescription: versions(short.b2c, short.b2b, short.edu),
    longDescription: versions(long.b2c, long.b2b, long.edu),
    prices,
    stock: Number(text(row, 'Lagerbestand')),
    // The reader gives the flag as true/false (or 1/0 in older exports).
    active: ['1', 'true'].includes(text(row, 'Ws_aktiv').toLowerCase()),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { skipped: `${sku}: ${issue?.path.join('.')} ${issue?.message}` };
  }
  return { product: parsed.data };
}

async function importProducts(url: string, file: string) {
  const sheet = await readSheet(file, 'Products');
  const [header, ...body] = sheet;
  const columns = (header ?? []).map((cell) => String(cell ?? ''));
  const rows = body.map(
    (cells) => Object.fromEntries(columns.map((c, i) => [c, cells[i]])) as Row,
  );

  const products: ProductInput[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const result = toProduct(row);
    if ('skipped' in result) skipped.push(result.skipped);
    else if (seen.has(result.product.sku))
      skipped.push(`${result.product.sku}: SKU twice in the file`);
    else {
      seen.add(result.product.sku);
      products.push(result.product);
    }
  }

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('begin');
    const { rowCount } = await client.query('delete from products');
    for (const p of products) {
      await client.query(
        `insert into products (sku, name_b2c, name_b2b, name_edu,
           short_description_b2c, short_description_b2b, short_description_edu,
           long_description_b2c, long_description_b2b, long_description_edu,
           price_b2c, price_b2b, price_edu, stock, active)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          p.sku,
          p.name.b2c,
          p.name.b2b,
          p.name.edu,
          p.shortDescription.b2c,
          p.shortDescription.b2b,
          p.shortDescription.edu,
          p.longDescription.b2c,
          p.longDescription.b2b,
          p.longDescription.edu,
          p.prices.b2c,
          p.prices.b2b,
          p.prices.edu,
          p.stock,
          p.active,
        ],
      );
    }
    await client.query('commit');
    console.log(
      `Replaced ${rowCount ?? 0} products on ${new URL(url).hostname} with ${products.length} from ${file}.`,
    );
    if (skipped.length > 0) {
      console.log(`Skipped ${skipped.length}:`);
      for (const line of skipped) console.log(`  ${line}`);
    }
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

// Runs only as a script, not when a test imports it.
if (import.meta.main) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: pnpm db:import-products <file.xlsx>');
    process.exit(1);
  }
  const url =
    process.env.DATABASE_URL ||
    'postgres://ecomshop:ecomshop@localhost:5432/ecomshop';
  const refusal = seedRefusal(url, process.env.NODE_ENV);
  if (refusal) {
    console.error(`Refusing to import: ${refusal}. Only a local database.`);
    process.exit(1);
  }
  await importProducts(url, file);
}
