DROP INDEX "products_sku_key";--> statement-breakpoint
DROP INDEX "shops_domain_key";--> statement-breakpoint
CREATE UNIQUE INDEX "products_sku_key" ON "products" USING btree ("sku");--> statement-breakpoint
CREATE UNIQUE INDEX "shops_domain_key" ON "shops" USING btree ("domain");--> statement-breakpoint
ALTER TABLE "products" DROP COLUMN "archived_at";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN "archived_at";