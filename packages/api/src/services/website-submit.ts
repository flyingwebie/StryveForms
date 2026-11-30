/**
 * Submissions sent from a form on someone else's website, through
 * `/api/v1/forms/:slug` (apps/server/src/website-api.ts is the HTTP side).
 *
 * The website draws the form; StryveForms validates, stores and notifies.
 * Field ids are the contract between the two.
 *
 * Who may submit depends on the form's website access (off by default):
 *   - `server`: only a server holding the submit key. It is trusted to name the
 *     visitor (IP address, browser, referring page) and needs no captcha.
 *   - `browser`: also pages on an allowed website. `Origin` is easy to fake
 *     outside a browser, so a verified captcha is always required as well.
 */
import type { Database } from "@StryveForms/db";
import {
	formAvailability,
	isPastClosing,
} from "@StryveForms/forms/availability";
import { isInputType } from "@StryveForms/forms/blocks";
import { type FormField, fieldOptions } from "@StryveForms/forms/types";
import {
	isOriginAllowed,
	isValidIdempotencyKey,
} from "@StryveForms/forms/website";
import { isIP } from "node:net";
import { TRPCError } from "@trpc/server";

import type { AppConfig, Services } from "../context";
import { checkFormPassword } from "../lib/form-password";
import type { FormRow } from "../lib/serialize";
import { submitKeyMatches } from "../lib/submit-key";
import { canEnforceCaptcha, verifyCaptcha } from "./captcha";
import { completedCount, submitForm } from "./submissions";

const MAX_HEADER_VALUE = 2048;
const MAX_COMPLETION_SECONDS = 60 * 60 * 24 * 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WebsiteErrorCode =
	| "captcha_failed"
	| "captcha_required"
	| "form_closed"
	| "form_full"
	| "invalid_request"
	| "invalid_key"
	| "not_found"
	| "origin_not_allowed"
	| "password_locked"
	| "password_required"
	| "rate_limited"
	| "server_error"
	| "validation_failed";

export interface WebsiteError {
	code: WebsiteErrorCode;
	/** Messages per field id, for `validation_failed`. */
	fields?: Record<string, string>;
	message: string;
	status: number;
}

export function websiteError(
	status: number,
	code: WebsiteErrorCode,
	message: string,
	fields?: Record<string, string>
): WebsiteError {
	return fields ? { code, fields, message, status } : { code, message, status };
}

/* --------------------------------- Origins -------------------------------- */

function originOf(url: string): string | null {
	try {
		return new URL(url).origin;
	} catch {
		return null;
	}
}

/**
 * Whether a browser on `origin` may use this form's endpoint. Browsers always
 * send `Origin` on a POST, so a request without one is refused.
 */
export function websiteOriginAllowed(
	row: Pick<FormRow, "allowedOrigins" | "websiteAccess">,
	origin: string | null,
	config: Pick<AppConfig, "appUrl" | "serverUrl">
): boolean {
	if (!origin || row.websiteAccess !== "browser") {
		return false;
	}
	const own = [originOf(config.appUrl), originOf(config.serverUrl)];
	return own.includes(origin) || isOriginAllowed(origin, row.allowedOrigins);
}

/* ------------------------------ Form description -------------------------- */

/** What a website needs to build its own form: field ids, types and options. */
export async function describeWebsiteForm(
	db: Database,
	row: FormRow,
	config: AppConfig
) {
	const completed =
		row.maxSubmissionsCount === null ? 0 : await completedCount(db, row.id);
	const passwordRequired = row.passwordHash !== null;
	const fields = (row.properties as FormField[])
		.filter((field) => isInputType(field.type))
		.map((field) => {
			const options = fieldOptions(field).map((option) => option.name);
			return {
				hidden: Boolean(field.hidden),
				id: field.id,
				name: field.name,
				required: Boolean(field.required),
				type: field.type,
				...(options.length > 0 ? { options } : {}),
			};
		});
	return {
		availability: formAvailability({ ...row, completedCount: completed }),
		captcha: row.useCaptcha
			? { provider: row.captchaProvider, siteKey: siteKeyFor(config, row) }
			: null,
		// A password-protected form keeps its questions private, like the hosted page.
		fields: passwordRequired ? [] : fields,
		partialSubmissions: row.enablePartialSubmissions,
		passwordRequired,
		slug: row.slug,
		title: row.title,
	};
}

function siteKeyFor(config: AppConfig, row: FormRow): string | null {
	switch (row.captchaProvider) {
		case "hcaptcha":
			return config.captcha.hcaptchaSiteKey ?? null;
		case "recaptcha":
			return config.captcha.recaptchaSiteKey ?? null;
		case "turnstile":
			return config.captcha.turnstileSiteKey ?? null;
		default:
			return null;
	}
}

/* ------------------------------- Request body ----------------------------- */

export interface WebsiteSubmitBody {
	captchaToken?: string | undefined;
	completionTime?: number | undefined;
	data: Record<string, unknown>;
	/** A filled honeypot means a bot: the request is accepted and thrown away. */
	honeypot: boolean;
	partial: boolean;
	password?: string | undefined;
	submissionId?: string | undefined;
	tracking?: Record<string, unknown> | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown, max: number): string | undefined {
	return typeof value === "string" && value.length > 0 && value.length <= max
		? value
		: undefined;
}

/** Reads the JSON body: `{ data, partial?, submissionId?, captchaToken?, … }`. */
export function parseJsonBody(raw: unknown): WebsiteSubmitBody | WebsiteError {
	if (!(isRecord(raw) && isRecord(raw.data))) {
		return websiteError(
			400,
			"invalid_request",
			'Send a JSON object with a "data" object of answers keyed by field id.'
		);
	}
	const submissionId = optionalString(raw.submissionId, 64);
	if (submissionId && !UUID.test(submissionId)) {
		return websiteError(400, "invalid_request", "submissionId is not valid.");
	}
	const completionTime =
		typeof raw.completionTime === "number" &&
		Number.isInteger(raw.completionTime) &&
		raw.completionTime >= 0 &&
		raw.completionTime <= MAX_COMPLETION_SECONDS
			? raw.completionTime
			: undefined;
	return {
		captchaToken: optionalString(raw.captchaToken, 5000),
		completionTime,
		data: raw.data,
		honeypot: typeof raw.honeypot === "string" && raw.honeypot.trim() !== "",
		partial: raw.partial === true,
		password: optionalString(raw.password, 200),
		submissionId,
		tracking: isRecord(raw.tracking) ? raw.tracking : undefined,
	};
}

/** A repeated input name (checkbox group, multi-select) becomes a list. */
function asList(previous: unknown): unknown[] {
	if (previous === undefined) {
		return [];
	}
	return Array.isArray(previous) ? previous : [previous];
}

const CAPTCHA_FIELDS = [
	"cf-turnstile-response",
	"h-captcha-response",
	"g-recaptcha-response",
];
const ARRAY_SUFFIX = /\[\]$/;
const CHECKED = new Set(["on", "true", "1", "yes"]);

/**
 * Reads a plain HTML form post (`<form method="post">`, no JavaScript). Input
 * names are field ids; names starting with `_` are instructions, not answers:
 * `_gotcha` (honeypot), `_redirect` (where to send the visitor afterwards),
 * `_password`.
 */
export function parseFormPost(
	entries: Iterable<[string, unknown]>,
	fields: FormField[]
): { body: WebsiteSubmitBody; redirect: string | undefined } | WebsiteError {
	const byId = new Map(fields.map((field) => [field.id, field]));
	const data: Record<string, unknown> = {};
	const control = new Map<string, string>();
	for (const [rawName, value] of entries) {
		if (typeof value !== "string") {
			return websiteError(
				400,
				"invalid_request",
				"File uploads aren't supported on this endpoint."
			);
		}
		if (rawName.startsWith("_") || CAPTCHA_FIELDS.includes(rawName)) {
			control.set(rawName, value);
			continue;
		}
		const name = rawName.replace(ARRAY_SUFFIX, "");
		const field = byId.get(name);
		if (field?.type === "checkbox") {
			data[name] = CHECKED.has(value.toLowerCase());
		} else if (name in data || field?.type === "multi_select") {
			data[name] = [...asList(data[name]), value];
		} else {
			data[name] = value;
		}
	}
	const captchaToken = CAPTCHA_FIELDS.map((name) => control.get(name)).find(
		Boolean
	);
	return {
		body: {
			captchaToken: optionalString(captchaToken, 5000),
			data,
			honeypot: Boolean(control.get("_gotcha")?.trim()),
			partial: false,
			password: optionalString(control.get("_password"), 200),
		},
		redirect: optionalString(control.get("_redirect"), 2000),
	};
}

/* --------------------------------- Submit --------------------------------- */

/** Who the visitor is, as far as this request can be trusted to say. */
export interface WebsiteVisitor {
	ip: string | null;
	referrer: string | undefined;
	userAgent: string | undefined;
}

/**
 * Picks the visitor's details. A server holding the submit key speaks for its
 * visitor through the `X-Respondent-*` headers; anyone else is described by
 * the connection itself, so those headers are ignored.
 */
export function resolveVisitor(input: {
	connectionIp: string | null;
	headers: Headers;
	trusted: boolean;
}): WebsiteVisitor {
	const { connectionIp, headers, trusted } = input;
	const header = (name: string) =>
		headers.get(name)?.slice(0, MAX_HEADER_VALUE) || undefined;
	if (!trusted) {
		return {
			ip: connectionIp,
			referrer: header("referer"),
			userAgent: header("user-agent"),
		};
	}
	const claimedIp = header("x-respondent-ip")?.trim();
	return {
		// The server's own address says nothing about the visitor, so without a
		// valid one the submission records none.
		ip: claimedIp && isIP(claimedIp) !== 0 ? claimedIp : null,
		referrer: header("x-respondent-referer"),
		userAgent: header("x-respondent-user-agent"),
	};
}

export interface WebsiteSubmitInput {
	body: WebsiteSubmitBody;
	idempotencyKey: string | undefined;
	/** True when the request carried this form's submit key. */
	trusted: boolean;
	visitor: WebsiteVisitor;
}

export interface WebsiteSubmitSuccess {
	ok: true;
	redirectUrl: string | null;
	replayed: boolean;
	status: "completed" | "partial";
	submissionId: string | null;
}

function fromTrpcError(error: TRPCError): WebsiteError {
	const cause = error.cause as { fieldErrors?: unknown } | undefined;
	const fields = isRecord(cause?.fieldErrors)
		? (cause.fieldErrors as Record<string, string>)
		: undefined;
	switch (error.code) {
		case "BAD_REQUEST":
			return fields
				? websiteError(422, "validation_failed", error.message, fields)
				: websiteError(400, "invalid_request", error.message);
		case "FORBIDDEN":
			return websiteError(403, "form_full", error.message);
		case "NOT_FOUND":
			return websiteError(404, "not_found", error.message);
		default:
			return websiteError(500, "server_error", "Could not save submission.");
	}
}

/** True when `bearer` is this form's submit key. */
export function isTrustedServer(row: FormRow, bearer: string | null): boolean {
	return submitKeyMatches(row, bearer);
}

/**
 * A browser submission always needs a captcha this instance can verify. It
 * fails closed: no captcha on the form, or no secret key, means no submission.
 * Drafts are refused because a captcha token only covers one request.
 */
async function checkBrowserCaptcha(
	services: Services,
	row: FormRow,
	{ body, visitor }: WebsiteSubmitInput
): Promise<WebsiteError | null> {
	if (
		!(row.useCaptcha && canEnforceCaptcha(services.config, row.captchaProvider))
	) {
		return websiteError(
			403,
			"captcha_required",
			"Sending from the browser needs a captcha turned on and configured for this form."
		);
	}
	if (body.partial) {
		return websiteError(
			400,
			"invalid_request",
			"Partial submissions need the submit key."
		);
	}
	const passed = await verifyCaptcha(
		services.config,
		row.captchaProvider as "hcaptcha" | "recaptcha" | "turnstile",
		body.captchaToken,
		visitor.ip
	);
	return passed
		? null
		: websiteError(400, "captcha_failed", "Please complete the captcha.");
}

/** Checks access (availability, password, captcha), then stores the answers. */
export async function submitFromWebsite(
	db: Database,
	services: Services,
	row: FormRow,
	input: WebsiteSubmitInput
): Promise<WebsiteError | WebsiteSubmitSuccess> {
	const { body, trusted, visitor } = input;
	if (
		input.idempotencyKey !== undefined &&
		!isValidIdempotencyKey(input.idempotencyKey)
	) {
		return websiteError(
			400,
			"invalid_request",
			"Idempotency-Key must be 16 to 200 letters, digits, or . _ : - characters."
		);
	}
	if (row.visibility === "draft") {
		return websiteError(404, "not_found", "Form not found.");
	}
	if (isPastClosing(row)) {
		return websiteError(403, "form_closed", "This form is closed.");
	}
	const passwordCheck = await checkFormPassword({
		ip: visitor.ip,
		isMember: false,
		password: body.password,
		row,
	});
	if (passwordCheck === "locked") {
		return websiteError(
			429,
			"password_locked",
			"Too many wrong passwords. Try again in a few minutes."
		);
	}
	if (passwordCheck === "wrong") {
		return websiteError(
			401,
			"password_required",
			"This form is protected by a password."
		);
	}
	if (body.honeypot) {
		return {
			ok: true,
			redirectUrl: null,
			replayed: false,
			status: "completed",
			submissionId: null,
		};
	}
	if (!trusted) {
		const refused = await checkBrowserCaptcha(services, row, input);
		if (refused) {
			return refused;
		}
	}
	try {
		const result = await submitForm(db, services, row, {
			completionTime: body.completionTime,
			data: body.data,
			idempotencyKey: input.idempotencyKey,
			ip: visitor.ip,
			isPartial: body.partial,
			referrer: visitor.referrer,
			rejectUnknownFields: true,
			submissionId: body.submissionId,
			tracking: body.tracking,
			userAgent: visitor.userAgent,
		});
		return {
			ok: true,
			redirectUrl: result.redirectUrl,
			replayed: result.replayed === true,
			status: result.status,
			submissionId: result.submissionId,
		};
	} catch (error) {
		if (error instanceof TRPCError) {
			return fromTrpcError(error);
		}
		console.error("[website-submit]", error);
		return websiteError(500, "server_error", "Could not save submission.");
	}
}
