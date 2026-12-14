# @ecomshop/storefront

What every shop's storefront app (`apps/shop-<name>`) shares, so a fix here fixes every shop.

- Used from its source: there is no build. An app lists it in `transpilePackages` (`next.config.ts`) and imports by path: `@ecomshop/storefront/components/<file>`, `@ecomshop/storefront/lib/<file>` (the `exports` in `package.json`; a new folder needs a line there).
- It is Next.js code (server components by default, `'use client'` where needed), so read the app's `AGENTS.md` and the Next.js docs it points to before writing any.
- Styling is Tailwind classes that only use the theme's names (`text-heading`, `bg-surface`, `rounded-card`, `font-heading`, …), never fixed colours or fonts. `src/styles/base.css` gives each name a neutral value; an app imports it and sets its own in `app/globals.css`, where an `@source` line makes Tailwind read this package's classes.
- What belongs here: whatever a second shop would need too (API client, catalog pages, product cards, prices, later cart and checkout). What stays in an app: its header, footer, start page, theme and pages only that shop has. Move a shared part into one app only when that shop really needs its own.
- The API's public catalog (`/storefront/shops/:shopId/…`, see `apps/api/AGENTS.md`) answers the `Storefront…` types in `@ecomshop/shared`; nothing here calls it yet.
- Money is formatted with `@ecomshop/shared` (`money.ts`), not here.
- `pnpm lint` and `pnpm check-types` run here; there are no tests yet (add Vitest with the first `lib/` code).
