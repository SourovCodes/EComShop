-- Payment methods become Stripe (was "card") and invoice; TWINT is dropped.
-- Shops keep their order of methods; one left with none (TWINT only) gets invoice.
ALTER TABLE "shops" ALTER COLUMN "payment_methods" SET DATA TYPE text[] USING "payment_methods"::text[];--> statement-breakpoint
UPDATE "shops" SET "payment_methods" = array_replace(array_remove("payment_methods", 'twint'), 'card', 'stripe');--> statement-breakpoint
UPDATE "shops" SET "payment_methods" = ARRAY['invoice'] WHERE cardinality("payment_methods") = 0;--> statement-breakpoint
DROP TYPE "public"."payment_method";--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('stripe', 'invoice');--> statement-breakpoint
ALTER TABLE "shops" ALTER COLUMN "payment_methods" SET DATA TYPE "public"."payment_method"[] USING "payment_methods"::"public"."payment_method"[];
