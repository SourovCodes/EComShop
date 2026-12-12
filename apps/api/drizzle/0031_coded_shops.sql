-- Shops are written in code from now on (SHOPS in shared); the API adds
-- each one's row when it starts. The shops made in the admin until now go,
-- with their categories and their managers' links (the user's choice).
DELETE FROM "product_categories";--> statement-breakpoint
DELETE FROM "category_translations";--> statement-breakpoint
DELETE FROM "kontor_category_backups";--> statement-breakpoint
DELETE FROM "admin_user_shops";--> statement-breakpoint
DELETE FROM "categories";--> statement-breakpoint
DELETE FROM "shops";--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "key" text NOT NULL;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "shops_key_key" ON "shops" USING btree ("key");