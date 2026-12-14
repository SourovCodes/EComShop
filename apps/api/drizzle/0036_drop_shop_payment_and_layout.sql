ALTER TABLE "shops" DROP COLUMN "payment_methods";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN "header_variant";--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN "footer_variant";--> statement-breakpoint
DROP TYPE "public"."payment_method";