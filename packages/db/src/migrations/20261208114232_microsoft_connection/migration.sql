CREATE TABLE "microsoft_connection" (
	"id" text PRIMARY KEY,
	"workspace_id" text NOT NULL,
	"tenant_id" text NOT NULL,
	"client_id" text NOT NULL,
	"encrypted_client_secret" text NOT NULL,
	"client_secret_expires_at" timestamp with time zone,
	"encrypted_refresh_token" text,
	"encrypted_pending_auth" text,
	"status" text DEFAULT 'not_connected' NOT NULL,
	"account_email" text,
	"account_name" text,
	"connected_by_id" text,
	"connected_at" timestamp with time zone,
	"last_refreshed_at" timestamp with time zone,
	"last_error" text,
	"lost_notified_at" timestamp with time zone,
	"expiry_reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "microsoft_connection_workspace_idx" ON "microsoft_connection" ("workspace_id");--> statement-breakpoint
ALTER TABLE "microsoft_connection" ADD CONSTRAINT "microsoft_connection_workspace_id_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "microsoft_connection" ADD CONSTRAINT "microsoft_connection_connected_by_id_user_id_fkey" FOREIGN KEY ("connected_by_id") REFERENCES "user"("id") ON DELETE SET NULL;