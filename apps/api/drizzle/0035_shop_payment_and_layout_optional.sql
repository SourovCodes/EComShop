-- Shops no longer have payment methods or header/footer variants in the code.
-- This only lets new rows leave payment_methods out, so the server still
-- running during the deploy (which reads and writes these columns) keeps
-- working. A later migration drops the three columns and the enum.
ALTER TABLE "shops" ALTER COLUMN "payment_methods" SET DEFAULT '{}';
