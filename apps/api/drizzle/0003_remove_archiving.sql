-- Archiving is removed. Rows archived until now stay, but marked, so an admin
-- can tell them apart and decide on each (nothing can be archived any more):
-- a name ending in " (archived)", archived products unlinked from every shop
-- (so they are on sale nowhere), and a SKU or domain that an active row also
-- uses changed by its id, so the unique indexes below can cover every row.
UPDATE "products" SET "sku" = left("sku", 55) || '-' || upper(left(replace("id"::text, '-', ''), 8))
WHERE "archived_at" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "products" "other" WHERE "other"."sku" = "products"."sku" AND "other"."id" <> "products"."id");--> statement-breakpoint
UPDATE "shops" SET "domain" = 'archived-' || left(replace("id"::text, '-', ''), 8) || '.' || "domain"
WHERE "archived_at" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "shops" "other" WHERE "other"."domain" = "shops"."domain" AND "other"."id" <> "shops"."id");--> statement-breakpoint
DELETE FROM "product_shops" WHERE "product_id" IN (SELECT "id" FROM "products" WHERE "archived_at" IS NOT NULL);--> statement-breakpoint
UPDATE "products" SET "name" = left("name", 189) || ' (archived)' WHERE "archived_at" IS NOT NULL;--> statement-breakpoint
UPDATE "shops" SET "name" = left("name", 89) || ' (archived)' WHERE "archived_at" IS NOT NULL;--> statement-breakpoint
DROP INDEX "products_sku_key";--> statement-breakpoint
DROP INDEX "shops_domain_key";--> statement-breakpoint
CREATE UNIQUE INDEX "products_sku_key" ON "products" USING btree ("sku");--> statement-breakpoint
CREATE UNIQUE INDEX "shops_domain_key" ON "shops" USING btree ("domain");--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "archived_at";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN "archived_at";
