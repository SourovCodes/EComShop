-- The storefront work after the WordPress removal (0029 to 0032) was
-- reverted in the code. This makes the schema work for that code again
-- without dropping anything, so the server still running during a deploy
-- keeps working too: shops get their header and footer variants back, and
-- shops.key may be empty (the reverted admin creates shops without one).
-- The leftovers (translation tables, manufacturers' picture columns,
-- shops.key and shops.settings) are unused now; a later migration drops
-- them. What 0031 deleted (shops, categories, managers' shop links) isn't
-- brought back.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'shops' AND column_name = 'key'
  ) THEN
    ALTER TABLE "shops" ALTER COLUMN "key" DROP NOT NULL;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "header_variant" text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN IF NOT EXISTS "footer_variant" text DEFAULT 'default' NOT NULL;
