// biome-ignore-all lint/performance/noAwaitInLoops: syncs run one at a time to respect the sources' rate limits
/**
 * Keeping a migration in sync. After an import, the source's credential is
 * kept (encrypted) with what was imported, so the user can sync again, by
 * hand or on a schedule, while they still collect on the old platform. A
 * sync adds new forms and new submissions; what was imported before is left
 * as it is here. The user disconnects the source once the move is done,
 * which deletes the credential.
 */
import type { Database } from "@StryveForms/db";
import { importJob, importSource } from "@StryveForms/db/schema/forms";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNotNull, lte, ne } from "drizzle-orm";

import type { Services } from "../../context";
import { newId } from "../../lib/ids";
import { type ImportLogEntry, jobNotices } from "../../lib/import-notices";
import { ACTIVE_JOB_STATUSES } from "../../lib/job-lifecycle";
import { openSecret, sealSecret } from "../../lib/secret-box";
import { SOURCE_NAMES } from "./jobs";
import {
	connectJotform,
	getJotformConnection,
	type JotformSelection,
	startJotformImport,
} from "./jotform";
import {
	connectOpnform,
	getConnection,
	type ImportOptions,
	type ImportSelection,
	startImport,
} from "./opnform";

export const SYNC_SCHEDULES = ["off", "hourly", "daily"] as const;
export type SyncSchedule = (typeof SYNC_SCHEDULES)[number];

const HOUR_MS = 3_600_000;
const SCHEDULE_MS: Record<Exclude<SyncSchedule, "off">, number> = {
	daily: 24 * HOUR_MS,
	hourly: HOUR_MS,
};
const SCHEDULER_TICK_MS = 5 * 60_000;
const SCHEDULER_FIRST_TICK_MS = 60_000;
const HINT_LENGTH = 4;

type SourceRow = typeof importSource.$inferSelect;

interface OpnformRun {
	options: ImportOptions;
	selections: ImportSelection[];
}

type JotformRun = Pick<
	JotformSelection,
	"formIds" | "options" | "targetWorkspaceId"
>;

function nextSync(schedule: SyncSchedule, from = new Date()): Date | null {
	return schedule === "off"
		? null
		: new Date(from.getTime() + SCHEDULE_MS[schedule]);
}

/* ------------------------------- Remembering ------------------------------ */

/** Adds this import's forms to what the source already syncs. */
export function mergeOpnformRuns(
	previous: OpnformRun[],
	next: OpnformRun
): OpnformRun[] {
	const base = previous[0] ?? { options: next.options, selections: [] };
	const byWorkspace = new Map(
		base.selections.map((s) => [s.sourceWorkspaceId, { ...s }])
	);
	for (const selection of next.selections) {
		const current = byWorkspace.get(selection.sourceWorkspaceId);
		byWorkspace.set(selection.sourceWorkspaceId, {
			...selection,
			formIds: [
				...new Set([...(current?.formIds ?? []), ...selection.formIds]),
			],
		});
	}
	return [{ options: next.options, selections: [...byWorkspace.values()] }];
}

/** One run per target workspace, each with every form imported into it. */
export function mergeJotformRuns(
	previous: JotformRun[],
	next: JotformRun
): JotformRun[] {
	const runs = previous.map((run) => ({ ...run }));
	const same = runs.find(
		(run) => run.targetWorkspaceId === next.targetWorkspaceId
	);
	if (same) {
		same.formIds = [...new Set([...same.formIds, ...next.formIds])];
		same.options = next.options;
	} else {
		runs.push(next);
	}
	// A form lives in one workspace: the latest import decides which.
	for (const run of runs) {
		if (run !== (same ?? runs.at(-1))) {
			run.formIds = run.formIds.filter((id) => !next.formIds.includes(id));
		}
	}
	return runs.filter((run) => run.formIds.length > 0);
}

export async function rememberSource(
	db: Database,
	services: Services,
	input: {
		connectOptions?: Record<string, unknown>;
		credential: string;
		label: string;
		run: OpnformRun | JotformRun;
		source: "opnform" | "jotform";
		sourceUrl: string;
		userId: string;
	}
) {
	const [existing] = await db
		.select()
		.from(importSource)
		.where(
			and(
				eq(importSource.userId, input.userId),
				eq(importSource.source, input.source),
				eq(importSource.sourceUrl, input.sourceUrl)
			)
		);
	const runs =
		input.source === "opnform"
			? mergeOpnformRuns(
					(existing?.runs ?? []) as unknown as OpnformRun[],
					input.run as OpnformRun
				)
			: mergeJotformRuns(
					(existing?.runs ?? []) as unknown as JotformRun[],
					input.run as JotformRun
				);
	const values = {
		connectOptions: input.connectOptions ?? {},
		credentialHint: input.credential.slice(-HINT_LENGTH),
		credentialSealed: sealSecret(
			services.config.signingSecret,
			"import-source-key",
			input.credential
		),
		label: input.label,
		lastError: null,
		runs: runs as unknown as Record<string, unknown>[],
	};
	if (existing) {
		await db
			.update(importSource)
			.set(values)
			.where(eq(importSource.id, existing.id));
		return existing.id;
	}
	const id = newId();
	await db.insert(importSource).values({
		...values,
		id,
		source: input.source,
		sourceUrl: input.sourceUrl,
		userId: input.userId,
	});
	return id;
}

/* --------------------------------- Listing -------------------------------- */

function formCount(row: SourceRow): number {
	return (
		row.runs as { formIds?: unknown[]; selections?: { formIds: unknown[] }[] }[]
	).flatMap(
		(run) => run.selections?.flatMap((s) => s.formIds) ?? run.formIds ?? []
	).length;
}

export async function listSources(db: Database, userId: string) {
	const rows = await db
		.select({ job: importJob, source: importSource })
		.from(importSource)
		.leftJoin(importJob, eq(importJob.id, importSource.lastJobId))
		.where(eq(importSource.userId, userId))
		.orderBy(asc(importSource.createdAt));
	return rows.map(({ job, source }) => ({
		createdAt: source.createdAt.toISOString(),
		credentialHint: source.credentialHint,
		formCount: formCount(source),
		id: source.id,
		label: source.label,
		lastError: source.lastError,
		lastJob: job
			? {
					finishedAt: job.finishedAt?.toISOString() ?? null,
					id: job.id,
					notices: jobNotices(job.log as ImportLogEntry[]),
					status: job.status,
				}
			: null,
		lastSyncAt: source.lastSyncAt?.toISOString() ?? null,
		nextSyncAt: source.nextSyncAt?.toISOString() ?? null,
		schedule: source.schedule,
		source: source.source,
		sourceName: SOURCE_NAMES[source.source],
		sourceUrl: source.sourceUrl,
	}));
}

async function ownSource(db: Database, userId: string, id: string) {
	const [row] = await db
		.select()
		.from(importSource)
		.where(and(eq(importSource.id, id), eq(importSource.userId, userId)));
	if (!row) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Source not found" });
	}
	return row;
}

export async function setSyncSchedule(
	db: Database,
	userId: string,
	id: string,
	schedule: SyncSchedule
) {
	await ownSource(db, userId, id);
	await db
		.update(importSource)
		.set({ nextSyncAt: nextSync(schedule), schedule })
		.where(eq(importSource.id, id));
	return { ok: true };
}

/** Forgets the source and its credential. What was imported stays. */
export async function disconnectSource(
	db: Database,
	userId: string,
	id: string
) {
	await ownSource(db, userId, id);
	await db.delete(importSource).where(eq(importSource.id, id));
	return { ok: true };
}

/* --------------------------------- Syncing -------------------------------- */

async function hasActiveJob(db: Database, row: SourceRow): Promise<boolean> {
	const [active] = await db
		.select({ id: importJob.id })
		.from(importJob)
		.where(
			and(
				eq(importJob.userId, row.userId),
				eq(importJob.sourceUrl, row.sourceUrl),
				inArray(importJob.status, [...ACTIVE_JOB_STATUSES])
			)
		)
		.limit(1);
	return Boolean(active);
}

async function runOpnformSync(
	db: Database,
	services: Services,
	row: SourceRow,
	credential: string
): Promise<string[]> {
	const { connectionId } = await connectOpnform(
		services,
		row.userId,
		row.sourceUrl,
		credential
	);
	const connection = getConnection(connectionId, row.userId);
	if (!connection) {
		throw new Error("Could not connect to OpnForm.");
	}
	const jobIds: string[] = [];
	for (const run of row.runs as unknown as OpnformRun[]) {
		const { jobId } = await startImport(
			db,
			services,
			connection,
			run.selections,
			{
				...run.options,
				sync: true,
			}
		);
		jobIds.push(jobId);
	}
	return jobIds;
}

async function runJotformSync(
	db: Database,
	services: Services,
	row: SourceRow,
	credential: string
): Promise<string[]> {
	const endpoint = (row.connectOptions.endpoint ?? "auto") as Parameters<
		typeof connectJotform
	>[2]["endpoint"];
	const { connectionId } = await connectJotform(db, row.userId, {
		apiKey: credential,
		endpoint,
	});
	const connection = getJotformConnection(connectionId, row.userId);
	if (!connection) {
		throw new Error("Could not connect to JotForm.");
	}
	const jobIds: string[] = [];
	for (const run of row.runs as unknown as JotformRun[]) {
		// Forms deleted at the source since are dropped from the run.
		const available = new Set(connection.forms.map((f) => f.id));
		const formIds = run.formIds.filter((id) => available.has(id));
		if (formIds.length === 0) {
			continue;
		}
		const { jobId } = await startJotformImport(db, services, connection, {
			...run,
			formIds,
			options: { ...run.options, sync: true },
		});
		jobIds.push(jobId);
	}
	return jobIds;
}

/**
 * Starts a sync of one source. Returns the job ids, which run in the
 * background like any import.
 */
export async function syncSource(
	db: Database,
	services: Services,
	userId: string,
	id: string
): Promise<{ jobIds: string[] }> {
	const row = await ownSource(db, userId, id);
	if (await hasActiveJob(db, row)) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "A sync or import from this source is already running.",
		});
	}
	const now = new Date();
	try {
		const credential = openSecret(
			services.config.signingSecret,
			"import-source-key",
			row.credentialSealed
		);
		const jobIds =
			row.source === "opnform"
				? await runOpnformSync(db, services, row, credential)
				: await runJotformSync(db, services, row, credential);
		await db
			.update(importSource)
			.set({
				lastError: null,
				lastJobId: jobIds.at(-1) ?? row.lastJobId,
				lastSyncAt: now,
				nextSyncAt: nextSync(row.schedule, now),
			})
			.where(eq(importSource.id, id));
		return { jobIds };
	} catch (error) {
		const { message } = error as Error;
		await db
			.update(importSource)
			.set({ lastError: message, nextSyncAt: nextSync(row.schedule, now) })
			.where(eq(importSource.id, id));
		if (error instanceof TRPCError) {
			throw error;
		}
		// biome-ignore lint/style/useErrorCause: TRPCError takes the cause in its options object
		throw new TRPCError({
			cause: error,
			code: "BAD_REQUEST",
			message: `${SOURCE_NAMES[row.source]}: ${message}`,
		});
	}
}

/** Syncs every source whose scheduled time has come. */
export async function runDueSyncs(db: Database, services: Services) {
	const due = await db
		.select()
		.from(importSource)
		.where(
			and(
				ne(importSource.schedule, "off"),
				isNotNull(importSource.nextSyncAt),
				lte(importSource.nextSyncAt, new Date())
			)
		);
	for (const row of due) {
		try {
			await syncSource(db, services, row.userId, row.id);
		} catch (error) {
			// Already recorded on the source; the next run is scheduled.
			console.error("[import-sync]", row.id, (error as Error).message);
		}
	}
}

export function startImportSyncScheduler(
	db: Database,
	services: Services
): () => void {
	const tick = () => {
		runDueSyncs(db, services).catch((error: unknown) => {
			console.error("[import-sync]", error);
		});
	};
	const timer = setInterval(tick, SCHEDULER_TICK_MS);
	const first = setTimeout(tick, SCHEDULER_FIRST_TICK_MS);
	return () => {
		clearInterval(timer);
		clearTimeout(first);
	};
}
