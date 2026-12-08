/**
 * "Send test": runs one integration's real handler against a sample
 * submission built from the form's fields, through the same SSRF guard and
 * handler code path as a real delivery — so what the user sees in the
 * result panel is what a real submission would actually do.
 */
import type { Database } from "@StryveForms/db";
import { formSubmission, workspace } from "@StryveForms/db/schema/forms";
import { and, desc, eq } from "drizzle-orm";

import type { Services } from "../../context";
import type { FormRow } from "../../lib/serialize";
import { emailBranding } from "../instance";
import { workspaceMailer } from "../mail";
import { buildRequest, type ChatMessage, HANDLERS } from "./handlers";
import type { SubmissionRow } from "./payload";
import { buildSampleSubmission } from "./sample";

export interface IntegrationTestResult {
	/** Wall-clock time the handler took, in milliseconds. */
	durationMs: number;
	/** Set when the handler threw. */
	error?: string;
	ok: boolean;
	/** First 1000 chars of the receiver's response body, when available. */
	response?: string;
	/** HTTP status code, when the handler's transport reports one. */
	status?: number;
}

const STATUS_FROM_ERROR = /^HTTP (\d+):/;

/** Runs one integration's handler with a sample payload, never throwing. */
export async function sendIntegrationTest(
	db: Database,
	services: Services,
	form: FormRow,
	integrationId: string,
	data: Record<string, unknown>,
	settings: Record<string, unknown> = {},
	source: PreviewSource = "sample"
): Promise<IntegrationTestResult> {
	const handler = HANDLERS[integrationId];
	if (!handler) {
		return {
			durationMs: 0,
			error: `Unknown integration "${integrationId}"`,
			ok: false,
		};
	}
	const { submission } = await previewSubmission(db, form, source);
	const [ws] = await db
		.select()
		.from(workspace)
		.where(eq(workspace.id, form.workspaceId));
	const { mailer, senderAddress } = workspaceMailer(
		services,
		ws?.settings ?? {}
	);
	const branding = await emailBranding(db, services.config, {
		workspaceId: form.workspaceId,
	});
	const started = Date.now();
	try {
		const result = await handler({
			branding,
			config: services.config,
			data,
			db,
			form,
			integrationId,
			mailer,
			senderAddress,
			services,
			settings,
			storage: services.storage,
			submission,
			test: true,
			workspaceSettings: ws?.settings ?? null,
		});
		const status =
			typeof result?.status === "number" ? result.status : undefined;
		const response =
			typeof result?.response === "string" ? result.response : undefined;
		return { durationMs: Date.now() - started, ok: true, response, status };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const statusMatch = STATUS_FROM_ERROR.exec(message);
		return {
			durationMs: Date.now() - started,
			error: message,
			ok: false,
			status: statusMatch ? Number(statusMatch[1]) : undefined,
		};
	}
}

/** Which answers a preview or test uses. */
export type PreviewSource = "latest" | "sample";

/** The form's newest completed submission, or sample answers when asked for (or none exist). */
async function previewSubmission(
	db: Database,
	form: FormRow,
	source: PreviewSource
): Promise<{ source: PreviewSource; submission: SubmissionRow }> {
	if (source === "latest") {
		const [latest] = await db
			.select()
			.from(formSubmission)
			.where(
				and(
					eq(formSubmission.formId, form.id),
					eq(formSubmission.status, "completed")
				)
			)
			.orderBy(desc(formSubmission.createdAt))
			.limit(1);
		if (latest) {
			return { source, submission: latest };
		}
	}
	return { source: "sample", submission: buildSampleSubmission(form) };
}

export interface IntegrationPreview {
	body: unknown;
	/** Header names and values, with anything secret hidden. */
	headers: Record<string, string>;
	message: ChatMessage | null;
	/** What was used: "sample" when a real submission was asked for but none exists. */
	source: PreviewSource;
}

const HIDDEN = "••••••";

/**
 * What a real delivery would send, built by the same code but never sent.
 * Header values are hidden: they can hold tokens and signatures.
 */
export async function previewIntegration(
	db: Database,
	services: Services,
	form: FormRow,
	input: {
		data: Record<string, unknown>;
		integrationId: string;
		settings: Record<string, unknown>;
		source: PreviewSource;
	}
): Promise<IntegrationPreview | null> {
	const { source, submission } = await previewSubmission(
		db,
		form,
		input.source
	);
	const request = buildRequest(input.integrationId, {
		branding: await emailBranding(db, services.config, {
			workspaceId: form.workspaceId,
		}),
		config: services.config,
		data: input.data,
		form,
		integrationId: input.integrationId,
		mailer: services.mailer,
		settings: input.settings,
		submission,
	});
	if (!request) {
		return null;
	}
	return {
		body: request.body,
		headers: {
			"Content-Type": "application/json",
			...Object.fromEntries(
				Object.keys(request.headers ?? {}).map((name) => [name, HIDDEN])
			),
		},
		message: request.message ?? null,
		source,
	};
}
