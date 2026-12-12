-- Puts the schema back to where it was after 0028 (the WordPress removal),
-- undoing what migrations 0029 to 0032 of the storefront work added, which
-- was reverted in the code. Written so it also runs on a database that
-- never had those (IF EXISTS / IF NOT EXISTS). The shops, categories and
-- managers' shop links that 0031 deleted aren't brought back by this.
DROP TABLE IF EXISTS "product_translations";--> statement-breakpoint
DROP TABLE IF EXISTS "category_translations";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_key";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_thumbnail_key";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_width";--> statement-breakpoint
ALTER TABLE "manufacturers" DROP COLUMN IF EXISTS "image_height";--> statement-breakpoint
DROP INDEX IF EXISTS "shops_key_key";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "key";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "settings";--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "header_variant" text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "footer_variant" text DEFAULT 'default' NOT NULL;
