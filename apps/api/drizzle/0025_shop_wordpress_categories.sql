CREATE TABLE "shop_wordpress_categories" (
	"shop_id" uuid NOT NULL,
	"woo_id" integer NOT NULL,
	"category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_wordpress_categories_shop_id_woo_id_pk" PRIMARY KEY("shop_id","woo_id")
);
--> statement-breakpoint
ALTER TABLE "shop_wordpress_categories" ADD CONSTRAINT "shop_wordpress_categories_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_wordpress_categories" ADD CONSTRAINT "shop_wordpress_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shop_wordpress_categories_category_key" ON "shop_wordpress_categories" USING btree ("category_id");