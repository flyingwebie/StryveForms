CREATE TABLE "import_source" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"source" text NOT NULL,
	"source_url" text NOT NULL,
	"label" text NOT NULL,
	"credential_sealed" text NOT NULL,
	"credential_hint" text,
	"connect_options" jsonb DEFAULT '{}' NOT NULL,
	"runs" jsonb DEFAULT '[]' NOT NULL,
	"schedule" text DEFAULT 'off' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_job_id" text,
	"last_error" text,
	"next_sync_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "import_source_unique" ON "import_source" ("user_id","source","source_url");--> statement-breakpoint
CREATE INDEX "import_source_next_sync_idx" ON "import_source" ("next_sync_at");--> statement-breakpoint
ALTER TABLE "import_source" ADD CONSTRAINT "import_source_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;