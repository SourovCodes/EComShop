-- Shops' header and footer variants: nothing names them since the release
-- before this one (each shop has its own storefront app). Deploy that
-- release first, so no running server still reads them. IF EXISTS: a
-- database may already be without them (0035 once dropped them).
ALTER TABLE "shops" DROP COLUMN IF EXISTS "header_variant";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "footer_variant";
