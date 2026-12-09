-- Products: a short description, the old description becomes the long one
-- (now HTML), and one "active" switch replaces the per-shop links: a product
-- linked to any shop becomes active, the others inactive.
ALTER TABLE "products" ADD COLUMN "short_description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "products" SET "active" = EXISTS (SELECT 1 FROM "product_shops" WHERE "product_shops"."product_id" = "products"."id");--> statement-breakpoint
-- Plain text to HTML: escape it, blank lines start a paragraph, other line breaks stay.
UPDATE "products" SET "description" = '<p>' || replace(replace(replace(replace(replace(replace(trim("description", E' \t\r\n'), E'\r\n', E'\n'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\n\n', '</p><p>'), E'\n', '<br />') || '</p>' WHERE trim("description", E' \t\r\n') <> '';--> statement-breakpoint
UPDATE "products" SET "description" = '' WHERE trim("description", E' \t\r\n') = '';--> statement-breakpoint
ALTER TABLE "products" RENAME COLUMN "description" TO "long_description";--> statement-breakpoint
DROP TABLE "product_shops";
