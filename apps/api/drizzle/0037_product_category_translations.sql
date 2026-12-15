CREATE TABLE "category_translations" (
	"category_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_translations_category_id_locale_pk" PRIMARY KEY("category_id","locale"),
	CONSTRAINT "category_translations_locale_check" CHECK ("category_translations"."locale" in ('fr', 'it', 'en'))
);
--> statement-breakpoint
CREATE TABLE "product_translations" (
	"product_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"name_b2c" text DEFAULT '' NOT NULL,
	"name_b2b" text DEFAULT '' NOT NULL,
	"name_edu" text DEFAULT '' NOT NULL,
	"short_description_b2c" text DEFAULT '' NOT NULL,
	"short_description_b2b" text DEFAULT '' NOT NULL,
	"short_description_edu" text DEFAULT '' NOT NULL,
	"long_description_b2c" text DEFAULT '' NOT NULL,
	"long_description_b2b" text DEFAULT '' NOT NULL,
	"long_description_edu" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_translations_product_id_locale_pk" PRIMARY KEY("product_id","locale"),
	CONSTRAINT "product_translations_locale_check" CHECK ("product_translations"."locale" in ('fr', 'it', 'en'))
);
--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_translations" ADD CONSTRAINT "product_translations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;