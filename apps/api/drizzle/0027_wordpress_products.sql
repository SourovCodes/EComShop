CREATE TABLE "shop_wordpress_images" (
	"shop_id" uuid NOT NULL,
	"site_url" text NOT NULL,
	"image_id" uuid NOT NULL,
	"woo_media_id" integer NOT NULL,
	CONSTRAINT "shop_wordpress_images_shop_id_site_url_image_id_pk" PRIMARY KEY("shop_id","site_url","image_id")
);
--> statement-breakpoint
CREATE TABLE "shop_wordpress_products" (
	"shop_id" uuid NOT NULL,
	"site_url" text NOT NULL,
	"woo_id" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"sent_hash" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_wordpress_products_shop_id_site_url_woo_id_pk" PRIMARY KEY("shop_id","site_url","woo_id")
);
--> statement-breakpoint
CREATE TABLE "wordpress_product_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"site_url" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"phase" text DEFAULT 'reading' NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shop_wordpress_categories" ADD COLUMN "image_key" text;--> statement-breakpoint
ALTER TABLE "shop_wordpress_images" ADD CONSTRAINT "shop_wordpress_images_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_wordpress_images" ADD CONSTRAINT "shop_wordpress_images_image_id_product_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."product_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_wordpress_products" ADD CONSTRAINT "shop_wordpress_products_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_wordpress_products" ADD CONSTRAINT "shop_wordpress_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wordpress_product_runs" ADD CONSTRAINT "wordpress_product_runs_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shop_wordpress_products_product_key" ON "shop_wordpress_products" USING btree ("shop_id","site_url","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wordpress_product_runs_one_running" ON "wordpress_product_runs" USING btree ("shop_id") WHERE "wordpress_product_runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "wordpress_product_runs_shop_started_idx" ON "wordpress_product_runs" USING btree ("shop_id","started_at");