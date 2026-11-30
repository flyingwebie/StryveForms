ALTER TABLE "form" ADD COLUMN "allowed_origins" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "lock_field_ids" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "submit_key_hash" text;--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "submit_key_hint" text;--> statement-breakpoint
ALTER TABLE "form_submission" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "form_submission_idempotency_unique" ON "form_submission" ("form_id","idempotency_key");