-- Shops' header and footer variants: nothing reads them since each shop
-- got its own storefront app (the release before this one). Run after
-- that release is deployed, so no running server still reads them.
ALTER TABLE "shops" DROP COLUMN IF EXISTS "header_variant";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "footer_variant";
