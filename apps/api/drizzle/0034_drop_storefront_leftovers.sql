-- Drops what the reverted storefront work (0029 to 0032) left behind and
-- nothing reads since 0033: the translation tables (their texts are lost),
-- the manufacturers' picture columns (the files stay in R2 under
-- manufacturers/) and shops.key and shops.settings. Run after the revert
-- is deployed, so no running server still reads them. IF EXISTS: a
-- database may already be without them.
DROP TABLE IF EXISTS "category_translations" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "product_translations" CASCADE;--> statement-breakpoint
DROP INDEX IF EXISTS "shops_key_key";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_key";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_thumbnail_key";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_width";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_height";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "key";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "settings";
