/**
 * Incoming webhook: another tool (Meta Lead Ads, Zapier, Make, a CRM…) posts
 * a lead to `POST /api/v1/hooks/:hookId` and it becomes a submission of the
 * form, with the same validation, notifications and outgoing integrations as
 * any other. The sender's own payload is accepted as is; the integration's
 * mapping (or matching field names) decides which value fills which field.
 *
 * The token is stored encrypted, so the owner can copy the URL again later.
 * It can travel as `Authorization: Bearer`, an `X-Webhook-Token` header or a
 * `?token=` query parameter (for tools that only take a URL). With "Require
 * a signature" on, the token is not sent at all: the request must carry
 * `X-Signature-256: sha256=<HMAC-SHA256 of the raw body, keyed with the token>`.
 */
import type { Database } from "@StryveForms/db";
import {
	form,
	formIntegration,
	formIntegrationEvent,
} from "@StryveForms/db/schema/forms";
import { formAvailability } from "@StryveForms/forms/availability";
import {
	flattenPayload,
	type IncomingMapping,
	mapIncomingPayload,
} from "@StryveForms/forms/incoming-webhook";
import type { FormField } from "@StryveForms/forms/types";
import { isValidIdempotencyKey } from "@StryveForms/forms/website";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";

import type { AppConfig, Services } from "../../context";
import { requireForm } from "../../lib/access";
import {
	openSecret,
	SecretUnreadableError,
	sealSecret,
} from "../../lib/secret-box";
import type { FormRow } from "../../lib/serialize";
import { completedCount, submitForm } from "../submissions";

export const INCOMING_WEBHOOK_ID = "incoming_webhook";
export const INCOMING_TOKEN_PREFIX = "sfh_";
const TOKEN_BYTES = 24;
const HINT_LENGTH = 4;
const SIGNATURE = /^sha256=([0-9a-f]{64})$/i;
const TRAILING_SLASH = /\/$/;
/** Payload kept on the integration so the mapping screen can list its keys. */
const MAX_SAMPLE_BYTES = 16 * 1024;
const MAX_SAMPLE_VALUE = 200;

/**
 * Keys in an incoming webhook's `data` that only the server writes. They are
 * dropped from what the browser sends and never sent back to it as is.
 */
export const SERVER_ONLY_DATA_KEYS = [
	"token_sealed",
	"token_hint",
	"last_payload",
	"last_payload_at",
] as const;

type IntegrationRow = typeof formIntegration.$inferSelect;

interface IncomingData {
	last_payload?: Record<string, unknown>;
	last_payload_at?: string;
	mapping?: IncomingMapping;
	token_hint?: string;
	token_sealed?: string;
}

interface IncomingSettings {
	require_signature?: boolean;
}

export function hookUrl(config: AppConfig, hookId: string): string {
	return `${config.serverUrl.replace(TRAILING_SLASH, "")}/api/v1/hooks/${hookId}`;
}

/** The integration's data as the browser may see it: no sealed token, a URL instead. */
export function publicIncomingData(
	config: AppConfig,
	row: Pick<IntegrationRow, "data" | "id">
): Record<string, unknown> {
	const { token_sealed: sealed, ...rest } = row.data as IncomingData &
		Record<string, unknown>;
	return { ...rest, has_token: Boolean(sealed), url: hookUrl(config, row.id) };
}

/** Keeps the server-only keys from `previous` and drops any the browser sent. */
export function mergeServerOnlyData(
	incoming: Record<string, unknown>,
	previous: Record<string, unknown>
): Record<string, unknown> {
	const dropped = new Set<string>([
		...SERVER_ONLY_DATA_KEYS,
		"url",
		"has_token",
	]);
	const merged = Object.fromEntries(
		Object.entries(incoming).filter(([key]) => !dropped.has(key))
	);
	for (const key of SERVER_ONLY_DATA_KEYS) {
		if (key in previous) {
			merged[key] = previous[key];
		}
	}
	return merged;
}

async function loadOwnIntegration(
	db: Database,
	formId: string,
	id: string,
	userId: string
): Promise<IntegrationRow> {
	await requireForm(db, formId, userId, "edit", "manage_integrations");
	const [row] = await db
		.select()
		.from(formIntegration)
		.where(
			and(
				eq(formIntegration.id, id),
				eq(formIntegration.formId, formId),
				eq(formIntegration.integrationId, INCOMING_WEBHOOK_ID),
				isNull(formIntegration.deletedAt)
			)
		);
	if (!row) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Webhook not found" });
	}
	return row;
}

/** Creates a new token (the old one stops working) and returns the full URL once. */
export async function rotateIncomingToken(
	db: Database,
	config: AppConfig,
	formId: string,
	id: string,
	userId: string
): Promise<{ token: string; url: string; urlWithToken: string }> {
	const row = await loadOwnIntegration(db, formId, id, userId);
	const token = `${INCOMING_TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString("base64url")}`;
	await db
		.update(formIntegration)
		.set({
			data: {
				...row.data,
				token_hint: token.slice(-HINT_LENGTH),
				token_sealed: sealSecret(
					config.signingSecret,
					"incoming-webhook-token",
					token
				),
			},
		})
		.where(eq(formIntegration.id, id));
	const url = hookUrl(config, id);
	return { token, url, urlWithToken: `${url}?token=${token}` };
}

/** The current token, for copying the URL again. */
export async function revealIncomingToken(
	db: Database,
	config: AppConfig,
	formId: string,
	id: string,
	userId: string
): Promise<{ token: string; url: string; urlWithToken: string }> {
	const row = await loadOwnIntegration(db, formId, id, userId);
	const sealed = (row.data as IncomingData).token_sealed;
	if (!sealed) {
		return rotateIncomingToken(db, config, formId, id, userId);
	}
	try {
		const token = openSecret(
			config.signingSecret,
			"incoming-webhook-token",
			sealed
		);
		const url = hookUrl(config, id);
		return { token, url, urlWithToken: `${url}?token=${token}` };
	} catch (error) {
		if (error instanceof SecretUnreadableError) {
			// biome-ignore lint/style/useErrorCause: TRPCError takes the cause in its options object
			throw new TRPCError({
				cause: error,
				code: "PRECONDITION_FAILED",
				message: error.message,
			});
		}
		throw error;
	}
}

/* ------------------------------- Receiving ------------------------------- */

export interface IncomingRequest {
	contentType: string;
	idempotencyKey: string | undefined;
	ip: string | null;
	/** Raw request body, needed to check a signature. */
	rawBody: string;
	signature: string | undefined;
	/** `?test=1`: record the payload for the mapping screen, store nothing. */
	test: boolean;
	token: string | undefined;
	userAgent: string | undefined;
}

export interface IncomingResult {
	body: Record<string, unknown>;
	status: number;
}

function reply(
	status: number,
	code: string,
	message: string,
	extra: Record<string, unknown> = {}
): IncomingResult {
	return {
		body: { error: { code, message, ...extra }, ok: false },
		status,
	};
}

function sameText(a: string, b: string): boolean {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}

function isAuthorized(
	config: AppConfig,
	row: IntegrationRow,
	request: IncomingRequest
): boolean {
	const sealed = (row.data as IncomingData).token_sealed;
	if (!sealed) {
		return false;
	}
	let token: string;
	try {
		token = openSecret(config.signingSecret, "incoming-webhook-token", sealed);
	} catch {
		return false;
	}
	if ((row.settings as IncomingSettings).require_signature) {
		const hex = request.signature?.match(SIGNATURE)?.[1]?.toLowerCase();
		const expected = createHmac("sha256", token)
			.update(request.rawBody)
			.digest("hex");
		return Boolean(hex && sameText(hex, expected));
	}
	return Boolean(request.token && sameText(request.token, token));
}

/** Reads JSON, or form-encoded fields, into a plain object. */
export function parseIncomingBody(
	contentType: string,
	rawBody: string
): Record<string, unknown> | null {
	if (contentType.includes("application/x-www-form-urlencoded")) {
		const out: Record<string, unknown> = {};
		for (const [key, value] of new URLSearchParams(rawBody)) {
			const existing = out[key];
			if (existing === undefined) {
				out[key] = value;
			} else {
				out[key] = Array.isArray(existing)
					? [...existing, value]
					: [existing, value];
			}
		}
		return out;
	}
	try {
		const parsed: unknown = JSON.parse(rawBody);
		if (Array.isArray(parsed)) {
			return { items: parsed };
		}
		return typeof parsed === "object" && parsed !== null
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

/** The received keys with short sample values, kept for the mapping screen. */
function samplePayload(payload: Record<string, unknown>) {
	const sample: Record<string, unknown> = {};
	let size = 0;
	for (const [key, value] of Object.entries(flattenPayload(payload))) {
		const text =
			typeof value === "string" ? value.slice(0, MAX_SAMPLE_VALUE) : value;
		size += key.length + JSON.stringify(text ?? null).length;
		if (size > MAX_SAMPLE_BYTES) {
			break;
		}
		sample[key] = text;
	}
	return sample;
}

async function recordEvent(
	db: Database,
	integrationId: string,
	type: "success" | "error",
	data: Record<string, unknown>
) {
	await db.insert(formIntegrationEvent).values({ data, integrationId, type });
}

/** Field errors keyed by field name, which is what the sender's owner knows. */
function errorsByName(
	fields: FormField[],
	errors: Record<string, string>
): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [id, message] of Object.entries(errors)) {
		out[fields.find((f) => f.id === id)?.name ?? id] = message;
	}
	return out;
}

async function loadHook(
	db: Database,
	hookId: string
): Promise<{ formRow: FormRow; row: IntegrationRow } | null> {
	const [found] = await db
		.select({ formRow: form, row: formIntegration })
		.from(formIntegration)
		.innerJoin(form, eq(form.id, formIntegration.formId))
		.where(
			and(
				eq(formIntegration.id, hookId),
				eq(formIntegration.integrationId, INCOMING_WEBHOOK_ID),
				isNull(formIntegration.deletedAt),
				isNull(form.deletedAt)
			)
		);
	return found ?? null;
}

async function saveLead(
	db: Database,
	services: Services,
	formRow: FormRow,
	row: IntegrationRow,
	request: IncomingRequest,
	payload: Record<string, unknown>
): Promise<IncomingResult> {
	const fields = formRow.properties as FormField[];
	const mapped = mapIncomingPayload(
		fields,
		payload,
		(row.data as IncomingData).mapping ?? {}
	);
	try {
		const result = await submitForm(db, services, formRow, {
			data: mapped.data,
			idempotencyKey: request.idempotencyKey,
			ip: request.ip,
			userAgent: request.userAgent,
		});
		await recordEvent(db, row.id, "success", {
			fieldsFilled: Object.keys(mapped.data).length,
			submissionId: result.submissionId,
			unusedKeys: mapped.unusedKeys.slice(0, 50),
		});
		return {
			body: {
				ok: true,
				replayed: result.replayed === true,
				submissionId: result.submissionId,
			},
			status: result.replayed ? 200 : 201,
		};
	} catch (error) {
		if (!(error instanceof TRPCError)) {
			throw error;
		}
		const cause = error.cause as
			| { fieldErrors?: Record<string, string> }
			| undefined;
		const fieldErrors = cause?.fieldErrors
			? errorsByName(fields, cause.fieldErrors)
			: undefined;
		await recordEvent(db, row.id, "error", {
			error: error.message,
			...(fieldErrors ? { fields: fieldErrors } : {}),
			received: Object.keys(flattenPayload(payload)).slice(0, 50),
		});
		const status = error.code === "FORBIDDEN" ? 403 : 422;
		return reply(
			status,
			status === 403 ? "form_full" : "validation_failed",
			error.message,
			fieldErrors ? { fields: fieldErrors } : {}
		);
	}
}

export async function receiveIncomingWebhook(
	db: Database,
	services: Services,
	hookId: string,
	request: IncomingRequest
): Promise<IncomingResult> {
	const found = await loadHook(db, hookId);
	if (!(found && isAuthorized(services.config, found.row, request))) {
		// The same answer for a wrong token and an unknown hook.
		return reply(401, "unauthorized", "Unknown webhook or wrong token.");
	}
	const { formRow, row } = found;
	if (row.status !== "active") {
		return reply(403, "inactive", "This webhook is turned off.");
	}
	if (
		request.idempotencyKey !== undefined &&
		!isValidIdempotencyKey(request.idempotencyKey)
	) {
		return reply(
			400,
			"invalid_request",
			"Idempotency-Key must be 16 to 200 letters, digits, or . _ : - characters."
		);
	}
	const payload = parseIncomingBody(request.contentType, request.rawBody);
	if (!payload) {
		return reply(400, "invalid_request", "Send a JSON object or form fields.");
	}

	await db
		.update(formIntegration)
		.set({
			data: {
				...row.data,
				last_payload: samplePayload(payload),
				last_payload_at: new Date().toISOString(),
			},
		})
		.where(eq(formIntegration.id, row.id));

	if (request.test) {
		const mapped = mapIncomingPayload(
			formRow.properties as FormField[],
			payload,
			(row.data as IncomingData).mapping ?? {}
		);
		return {
			body: { mapped: mapped.data, ok: true, test: true },
			status: 200,
		};
	}

	const availability = formAvailability({
		...formRow,
		completedCount: await completedCount(db, formRow.id),
	});
	if (availability !== "open") {
		await recordEvent(db, row.id, "error", {
			error: `The form is ${availability}.`,
		});
		return reply(403, `form_${availability}`, `This form is ${availability}.`);
	}
	return saveLead(db, services, formRow, row, request, payload);
}
