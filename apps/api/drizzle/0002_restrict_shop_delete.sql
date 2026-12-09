ALTER TABLE "product_shops" DROP CONSTRAINT "product_shops_shop_id_shops_id_fk";
--> statement-breakpoint
ALTER TABLE "product_shops" ADD CONSTRAINT "product_shops_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE restrict ON UPDATE no action;