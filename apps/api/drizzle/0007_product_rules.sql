-- Product rules: any text version may hold the title (B2C no longer must),
-- prices may be unset (null: shown but not buyable), and short descriptions
-- become HTML like the long ones.
ALTER TABLE "products" ALTER COLUMN "name_b2c" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price_b2c" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price_b2b" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price_edu" DROP NOT NULL;--> statement-breakpoint
-- Today's short descriptions are plain text: escape it and wrap it in a
-- paragraph (line breaks become <br>), as the editor would save it.
UPDATE "products" SET
  "short_description_b2c" = CASE WHEN "short_description_b2c" = '' THEN '' ELSE '<p>' || regexp_replace(replace(replace(replace("short_description_b2c", '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\\r?\\n', '<br>', 'g') || '</p>' END,
  "short_description_b2b" = CASE WHEN "short_description_b2b" = '' THEN '' ELSE '<p>' || regexp_replace(replace(replace(replace("short_description_b2b", '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\\r?\\n', '<br>', 'g') || '</p>' END,
  "short_description_edu" = CASE WHEN "short_description_edu" = '' THEN '' ELSE '<p>' || regexp_replace(replace(replace(replace("short_description_edu", '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), E'\\r?\\n', '<br>', 'g') || '</p>' END;
