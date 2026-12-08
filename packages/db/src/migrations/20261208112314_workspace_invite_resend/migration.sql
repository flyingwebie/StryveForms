ALTER TABLE "workspace_invite" ADD COLUMN "send_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_invite" ADD COLUMN "last_sent_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "workspace_invite" SET "last_sent_at" = "created_at";--> statement-breakpoint
-- Resending used to add a new pending row each time. Keep the newest pending
-- invite per person, count the older ones as earlier sends, and cancel them.
WITH "ranked" AS (
	SELECT "id",
		row_number() OVER (PARTITION BY "workspace_id", "email" ORDER BY "created_at" DESC, "id" DESC) AS "rank",
		count(*) OVER (PARTITION BY "workspace_id", "email") AS "total"
	FROM "workspace_invite"
	WHERE "status" = 'pending'
)
UPDATE "workspace_invite" AS "invite"
SET "send_count" = "ranked"."total"
FROM "ranked"
WHERE "invite"."id" = "ranked"."id" AND "ranked"."rank" = 1;--> statement-breakpoint
WITH "ranked" AS (
	SELECT "id",
		row_number() OVER (PARTITION BY "workspace_id", "email" ORDER BY "created_at" DESC, "id" DESC) AS "rank"
	FROM "workspace_invite"
	WHERE "status" = 'pending'
)
UPDATE "workspace_invite" AS "invite"
SET "status" = 'cancelled'
FROM "ranked"
WHERE "invite"."id" = "ranked"."id" AND "ranked"."rank" > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_invite_pending_email_unique" ON "workspace_invite" ("workspace_id","email") WHERE "status" = 'pending';
