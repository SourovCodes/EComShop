CREATE TYPE "public"."payment_method" AS ENUM('card', 'twint', 'invoice');--> statement-breakpoint
CREATE TYPE "public"."shop_type" AS ENUM('b2c', 'b2b', 'edu');--> statement-breakpoint
CREATE TABLE "product_shops" (
	"product_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	CONSTRAINT "product_shops_product_id_shop_id_pk" PRIMARY KEY("product_id","shop_id")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price_b2c" integer NOT NULL,
	"price_b2b" integer NOT NULL,
	"price_edu" integer NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "products_prices_not_negative" CHECK ("products"."price_b2c" >= 0 and "products"."price_b2b" >= 0 and "products"."price_edu" >= 0)
);
--> statement-breakpoint
CREATE TABLE "shops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" "shop_type" NOT NULL,
	"domain" text NOT NULL,
	"payment_methods" "payment_method"[] NOT NULL,
	"header_variant" text DEFAULT 'default' NOT NULL,
	"footer_variant" text DEFAULT 'default' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "product_shops" ADD CONSTRAINT "product_shops_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_shops" ADD CONSTRAINT "product_shops_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_shops_shop_id_idx" ON "product_shops" USING btree ("shop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_sku_key" ON "products" USING btree ("sku") WHERE "products"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "shops_domain_key" ON "shops" USING btree ("domain") WHERE "shops"."archived_at" is null;