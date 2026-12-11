CREATE TABLE "kontor_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"auto_sync_hours" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kontor_sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"trigger" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"phase" text DEFAULT 'manufacturers' NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cursor" text,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "products_sku_key";--> statement-breakpoint
ALTER TABLE "product_images" ADD COLUMN "kontor_file" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "ean" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "mpn" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "min_quantity" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "quantity_step" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "in_kontor" boolean;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "kontor_updated_at" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "kontor_images" text[];--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "kontor_image_skips" text[];--> statement-breakpoint
CREATE UNIQUE INDEX "kontor_sync_runs_one_running" ON "kontor_sync_runs" USING btree ("status") WHERE "kontor_sync_runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "kontor_sync_runs_started_idx" ON "kontor_sync_runs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "products_sku_lower_key" ON "products" USING btree (lower("sku"));