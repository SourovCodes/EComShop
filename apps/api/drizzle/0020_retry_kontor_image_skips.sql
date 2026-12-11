-- SVGs are now turned into PNGs and too-big images scaled down, so files
-- skipped for that can be taken: clear every skip, and the next sync tries
-- them all again (the ones still unusable are skipped again, with why).
UPDATE "products" SET "kontor_image_skips" = NULL WHERE "kontor_image_skips" IS NOT NULL;
