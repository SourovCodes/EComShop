-- Skipped Kontor files now keep why they were skipped. The old lists had
-- no reasons, and the limits changed (20 MB, 100 million pixels), so they
-- are cleared: the next sync tries every file again.
ALTER TABLE "products" ALTER COLUMN "kontor_image_skips" SET DATA TYPE jsonb USING NULL;
