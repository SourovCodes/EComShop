ALTER TABLE "kontor_sync_runs" ADD COLUMN "detail" text;--> statement-breakpoint
ALTER TABLE "kontor_sync_runs" ADD COLUMN "phase_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kontor_sync_runs" ADD COLUMN "step_started_at" timestamp with time zone;