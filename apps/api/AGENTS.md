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

## Shops and products

- `src/catalog/`: `/shops` and `/products`, admin only (the global guard). Bodies are validated with `shopInputSchema` and `productInputSchema` from `@ecomshop/shared`, and answers match `Shop` and `Product` there.
- `GET /shops`, `GET /shops/:id`, `POST /shops`, `PUT /shops/:id` (replaces every field); the same for `/products`. Ids are UUIDs.
- Shops and products are never deleted or archived (the user's choice): only created and edited. Domains and SKUs are unique (409 when taken).
- A product is sold in every shop when `active` is true; there are no per-shop links. `name`, `shortDescription` and `longDescription` have one version per shop type (`{ b2c, b2b, edu }`, columns `name_b2c` …): B2C's title is required, and an empty B2B or Edu text means "use the B2C one" (`productText` in shared resolves it). `shortDescription` is plain text (300 characters); `longDescription` is HTML from the admin's editor, cleaned on save by `cleanLongDescription` (`src/catalog/long-description.ts`, sanitize-html) to `LONG_DESCRIPTION_TAGS` from shared, with every link `rel="noopener nofollow"`, so it can be shown as stored. Prices are in rappen (`price_b2c` includes VAT, `price_b2b` and `price_edu` exclude it). Lists aren't paged yet.
- `pnpm db:seed` (`scripts/seed.ts`, run by Node's own TypeScript support, so it imports only packages) adds sample shops and products to the local database. It refuses production and any host but this computer, and leaves existing rows alone.
- `pnpm db:import-products <file.xlsx>` (`scripts/import-products.ts`) replaces every product in the local database with the ones in a Kontor export (sheet "Products"), as test data; shops stay. Same local-only rule. It fits the data to the product rules (uppercase SKUs with `-` for `_`, plain short descriptions cut to 300 characters, long descriptions cleaned like on save, B2B/Edu texts equal to B2C left empty) and skips products without all three prices. The export isn't in the repo. Scripts import `.ts` files directly (`rewriteRelativeImportExtensions`).
- `src/catalog/catalog.spec.ts` runs against PostgreSQL when `DATABASE_URL` is set, like the session store test. `test/migrate-test-db.ts` (Vitest `globalSetup`) applies the migrations once before them.
