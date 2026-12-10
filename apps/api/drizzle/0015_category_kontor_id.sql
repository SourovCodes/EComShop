ALTER TABLE "categories" ADD COLUMN "kontor_category_id" text;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_shop_kontor_key" UNIQUE("shop_id","kontor_category_id");