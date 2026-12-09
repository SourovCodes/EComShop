-- Title, short and long description in three versions (B2C, B2B, Edu).
-- Today's texts become the B2C version; B2B and Edu start empty, which
-- means they show the B2C text.
ALTER TABLE "products" ADD COLUMN "name_b2b" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "name_edu" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "short_description_b2b" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "short_description_edu" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "long_description_b2b" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "long_description_edu" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" RENAME COLUMN "name" TO "name_b2c";--> statement-breakpoint
ALTER TABLE "products" RENAME COLUMN "short_description" TO "short_description_b2c";--> statement-breakpoint
ALTER TABLE "products" RENAME COLUMN "long_description" TO "long_description_b2c";
