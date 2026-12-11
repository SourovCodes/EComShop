-- SVGs are now turned into PNGs and too-big images scaled down: clear the
-- skips for those (the reasons said "SVG" or "pixels"), so the next sync
-- tries them again. Other skips (404s, broken files) stay.
UPDATE "products" SET "kontor_image_skips" = NULL WHERE "kontor_image_skips"::text ~ '(SVG|pixels)';
