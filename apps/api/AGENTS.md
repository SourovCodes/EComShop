# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

In this project, `src/main.ts` creates the app and listens on `PORT` (4000 by default), and `src/app.module.ts` is the root module that imports the others; there is no route at `/`. Unit tests sit beside the code as `*.spec.ts` and the e2e test is in `test/`; Vitest runs them (`pnpm test`, `pnpm test:e2e`).

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.

## Database and health

- PostgreSQL through Drizzle (`drizzle-orm`, stable 0.45; `@nestjs/drizzle`). `AppModule` registers it from `DATABASE_URL`; inject the client with `@InjectDrizzle()` (type `NodePgDatabase`). Tables live in `src/db/schema.ts`.
- Connection settings come from `src/db/connection.ts`: `DATABASE_URL`, or the local dev database when it is unset outside production. A password left out of the URL is read from `PGPASSWORD`.
- Migrations: `pnpm db:generate` writes SQL to `drizzle/` (commit it), `pnpm db:migrate` applies it, `pnpm db:studio` browses data. The first two build `packages/shared` first, since `schema.ts` imports its constants. In production the container runs `dist/db/migrate.js` before the API starts.
- Local database: `docker compose -f docker-compose.dev.yml up -d` from the repo root (port 5432 on 127.0.0.1).
- `GET /health/live` checks only the process (Docker's healthcheck uses it); `GET /health/ready` also checks the database and returns 503 without it. Both are public, so they never return error details.
- The e2e test boots `AppModule`; the connection is lazy, so it needs no running database unless a test queries it.

## Sign-in

- `@nestjs/authentication` (`src/auth/`). Its global guard requires a signed-in admin on every route: mark public ones `@Public()` and get the admin with `@CurrentUser()`.
- Sessions are server-side, in the `sessions` table (`DrizzleSessionStore`). They live in an HttpOnly, Secure, SameSite=Lax `__Host-sid` cookie, last at most 7 days, and end after 1 day idle. Passwords are hashed with scrypt (`PasswordHasher`).
- `POST /auth/sign-in` is rate limited per IP, and per email from each IP (`@nestjs/throttler`), and `app.enableCsrfProtection()` refuses writes from other sites' pages.
- On start, if there is no admin yet, one is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters).
- `src/auth/drizzle-session.store.spec.ts` runs the package's store contract against PostgreSQL when `DATABASE_URL` is set, and is skipped otherwise (as in CI).

## Uploaded files

- `@nestjs/storage` (https://docs.nestjs.com/application/file-storage.md), one disk named `media`, injected as `StorageDisk`; `src/media/storage.config.ts` picks it. With `R2_ENDPOINT` set: Cloudflare R2 (`S3Disk`, region `auto`, bucket `ecomshop-media` in the EU jurisdiction, keys `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`, public at `MEDIA_URL`, default `https://ecomshop-media.sourov.me`). Without it, in development and tests: a folder, `apps/api/storage` (gitignored), served by `MediaController` at `/media/*` (public; 404 when R2 is in use). The API refuses to start in production without R2.
- Tests use `InMemoryDisk` (`src/catalog/product-images.spec.ts` needs PostgreSQL, like `catalog.spec.ts`).

## Shops and products

- `src/catalog/`: `/shops` and `/products`, admin only (the global guard). Bodies are validated with `shopInputSchema` and `productInputSchema` from `@ecomshop/shared`, and answers match `Shop` and `Product` there.
- `GET /shops`, `GET /shops/:id`, `POST /shops`, `PUT /shops/:id` (replaces every field); the same for `/products`. Ids are UUIDs.
- `GET /products` is paged: `?q=&status=&issue=&sort=&dir=&offset=&limit=` (`productListQuerySchema` in shared; 50 a page, at most 100) answers `{ items, total, nextOffset }` (`ProductPage`). Items leave out the descriptions. `q` matches any title version or the SKU (`%` and `_` count as text); titles and SKUs sort with the `natural_de` ICU collation (migration 0008: numbers by value, Ä with A), unset prices sort last both ways, and ties sort by id so pages don't overlap. `GET /shops` is paged the same way: `?q=&type=&offset=&limit=` (`shopListQuerySchema`; 50 a page, at most 100) answers `ShopPage`; `q` matches the name, the stored domain (punycode) or the domain as shown (`domain_display`, migration 0009: `displayDomain`, kept on every save and filled in on start for rows written elsewhere, like the seed), sorted by name with `natural_de`, then id. `GET /products/stats` counts every product for the dashboard (`ProductStats`); it is declared before `/:id`. Low stock is 1 to `LOW_STOCK` (shared).
- Shops and products are never deleted or archived (the user's choice): only created and edited. Domains and SKUs are unique (409 when taken).
- A product is sold in every shop when `active` is true; there are no per-shop links. `name`, `shortDescription` and `longDescription` have one version per shop type (`{ b2c, b2b, edu }`, columns `name_b2c` …): at least one title is filled in, and an empty text shows the first filled version in the order B2C, B2B, Edu (`productText` in shared resolves it; the list is sorted that way too). Both descriptions are HTML from the admin's editor, cleaned on save by `cleanDescription` (`src/catalog/description.ts`, sanitize-html) to `DESCRIPTION_TAGS` from shared, with every link `rel="noopener nofollow"`, so they can be shown as stored; the short one may show up to 1000 characters of text (`htmlTextLength`). SKUs are upper-case letters, digits, `-` and `_`. Prices are in rappen (`price_b2c` includes VAT, `price_b2b` and `price_edu` exclude it) and may be null: no price set, so shops of that type show the product but can't sell it.
- Product images (`src/catalog/product-images.*`, table `product_images`, migration 0010): `GET /products/:id/images` (main one first), `POST` (multipart, one `file`: JPEG, PNG or WebP up to 10 MB; 413 over, 415 for anything that sharp doesn't decode as one of those), `PUT` with `{ ids }` (every image once, the new order), `PATCH /:imageId` with `{ alt }`, `DELETE /:imageId` (row and both files). At most `PRODUCT_IMAGE_MAX` (10, shared) per product, 409 past it; changes to one product's images lock its row, so positions stay 0…n-1. `image-processing.ts` reads the type and the shown size (EXIF rotation) and makes the 320px WebP thumbnail; uploads over `PRODUCT_IMAGE_MAX_PIXELS` (50 million, shared) are refused with 413 before decoding. The original keeps its pixels but loses its metadata (`strip-metadata.ts`: EXIF with any GPS position, XMP, IPTC, comments, text chunks, data after the image; colour profiles stay, and the EXIF orientation is written back on its own). Keys: `products/<productId>/<imageId>.<ext>` and `…-thumb.webp`, cached forever (so a removed image may still load from Cloudflare's cache for a while; accepted). If the API stops between storing the files and saving the row, the files stay unused in R2 (rare; accepted). `GET /products` items carry the main thumbnail (`thumbnailUrl`). Images are added only to existing products.
- Categories (`src/catalog/categories.*`, tables `categories` and `product_categories`, migration 0011): each shop has its own tree, any depth (`parent_id`), siblings ordered by `position` (0…n-1). `GET /shops/:shopId/categories` (every category, flat: by parent, then position; with `childCount` and `productCount`), `POST`, `PUT /:id` (replaces every field; a new parent puts it after its new siblings), `PUT /order` with `{ parentId, ids }` (every category under that parent once; declared before `/:id`), `DELETE /:id` (409 while it has subcategories or products). Bodies: `categoryInputSchema` (shared; `slugify` makes a slug from a name). Slugs are unique among siblings, the top level included (`categories_sibling_slug_key`, `NULLS NOT DISTINCT`; 409). A parent must be in the same shop and not the category itself or one under it (400). Changes to a shop's tree lock its row. A product can be in several categories (`product_categories`); no endpoints set them yet. A category may have one picture (migration 0012: `image_key`, `image_thumbnail_key`, `image_width`, `image_height`; `image` in `Category`, null without one): `PUT /:id/image` (multipart, one `file`, checked and processed like a product image, same limits and errors) sets or replaces it, `DELETE /:id/image` takes it away (204 either way). Keys: `categories/<id>/<uuid>.<ext>` and `…-thumb.webp`; old files are deleted after the change commits, and deleting a category deletes its picture's files. Changes to one category's picture lock its row.
- `pnpm db:seed` (`scripts/seed.ts`, run by Node's own TypeScript support, so it imports only packages) adds sample shops and products to the local database. It refuses production and any host but this computer, and leaves existing rows alone.
- `src/catalog/catalog.spec.ts` runs against PostgreSQL when `DATABASE_URL` is set, like the session store test. `test/migrate-test-db.ts` (Vitest `globalSetup`) applies the migrations once before them.
