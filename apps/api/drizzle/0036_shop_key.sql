ALTER TABLE "shops" ADD COLUMN "key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "shops_key_key" ON "shops" USING btree ("key");