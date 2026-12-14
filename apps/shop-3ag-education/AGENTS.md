<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Type check

`check-types` (`next typegen && tsc --noEmit`) reads `.next/types`, which `next build` also writes, so `turbo.json` runs it after this app's build (`shop-3ag-education#check-types`); running both at once made CI fail now and then.

## This shop

- The storefront of one shop, 3ag Education. Every shop has its own app like this one (`apps/shop-<name>`), because the shops look different; what they share is `packages/storefront` (read its `AGENTS.md`). Rule of thumb: the look (header, footer, start page, theme, pages only this shop has) lives here; everything a second shop would need too is shared, and a shared part moves here only when this shop really needs its own.
- `next.config.ts` lists the shared package in `transpilePackages` (it is used from its TypeScript source); `app/globals.css` imports its `styles/base.css`, sets this shop's theme names and has an `@source` line so Tailwind reads the package's classes.
- Only a placeholder start page so far: no header, footer, catalog pages or API calls yet.
- In Docker and on FlyWP this app is the `storefront` target and service (the name the domain is set up for).
