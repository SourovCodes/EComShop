ALTER TABLE "shop_wordpress_categories" ADD COLUMN "site_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
DROP INDEX "shop_wordpress_categories_category_key";--> statement-breakpoint
ALTER TABLE "shop_wordpress_categories" DROP CONSTRAINT "shop_wordpress_categories_shop_id_woo_id_pk";--> statement-breakpoint
ALTER TABLE "shop_wordpress_categories" ADD CONSTRAINT "shop_wordpress_categories_shop_id_site_url_woo_id_pk" PRIMARY KEY("shop_id","site_url","woo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shop_wordpress_categories_site_category_key" ON "shop_wordpress_categories" USING btree ("site_url","category_id");
