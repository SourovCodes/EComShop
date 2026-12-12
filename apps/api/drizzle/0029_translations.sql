CREATE TABLE "category_translations" (
	"category_id" uuid NOT NULL,
	"language" text NOT NULL,
	"name" text NOT NULL,
	"source_name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_translations_category_id_language_pk" PRIMARY KEY("category_id","language"),
	CONSTRAINT "category_translations_language_check" CHECK ("category_translations"."language" in ('fr', 'it', 'en'))
);
--> statement-breakpoint
CREATE TABLE "product_translations" (
	"product_id" uuid NOT NULL,
	"language" text NOT NULL,
	"name_b2c" text DEFAULT '' NOT NULL,
	"name_b2b" text DEFAULT '' NOT NULL,
	"name_edu" text DEFAULT '' NOT NULL,
	"short_description_b2c" text DEFAULT '' NOT NULL,
	"short_description_b2b" text DEFAULT '' NOT NULL,
	"short_description_edu" text DEFAULT '' NOT NULL,
	"long_description_b2c" text DEFAULT '' NOT NULL,
	"long_description_b2b" text DEFAULT '' NOT NULL,
	"long_description_edu" text DEFAULT '' NOT NULL,
	"source_hash" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_translations_product_id_language_pk" PRIMARY KEY("product_id","language"),
	CONSTRAINT "product_translations_language_check" CHECK ("product_translations"."language" in ('fr', 'it', 'en'))
);
--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_translations" ADD CONSTRAINT "product_translations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;