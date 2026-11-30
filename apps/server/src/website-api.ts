/**
 * `/api/v1/forms/:slug` — the endpoint a website calls when it draws its own
 * form and lets StryveForms store, validate and notify.
 *
 *   GET  /api/v1/forms/:slug               field ids, types and options
 *   POST /api/v1/forms/:slug/submissions   send answers
 *
 * The rules (who may call, what a submit key allows) live in
 * `@StryveForms/api/services/website-submit`; this file is only HTTP: CORS,
 * rate limits, reading JSON or a plain HTML form post, and shaping the answer.
 *
 * CORS here is per form and never allows credentials: these routes ignore
 * sign-in cookies entirely, so another site's script can't act as a signed-in
 * user through them.
 */
import { findPublicForm } from "@StryveForms/api/lib/public-form";
import type { FormRow } from "@StryveForms/api/lib/serialize";
import {
	describeWebsiteForm,
	isTrustedServer,
	parseFormPost,
	parseJsonBody,
	resolveVisitor,
	submitFromWebsite,
	type WebsiteError,
	type WebsiteSubmitBody,
	websiteError,
	websiteOriginAllowed,
} from "@StryveForms/api/services/website-submit";
import type { FormField } from "@StryveForms/forms/types";
import { isOriginAllowed } from "@StryveForms/forms/website";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { clientIp } from "./context";
import { createLimiter } from "./rate-limit";
import { db, services } from "./services";

const MINUTE_MS = 60_000;
const MAX_BODY_BYTES = 128 * 1024;
const MAX_SLUG = 200;
const BEARER = /^Bearer\s+(.+)$/i;
const FORM_POST = /^(application\/x-www-form-urlencoded|multipart\/form-data)/i;
const HTML_ESCAPES: Record<string, string> = {
	'"': "&quot;",
	"&": "&amp;",
	"'": "&#39;",
	"<": "&lt;",
	">": "&gt;",
};
const HTML_SPECIAL = /[&<>"']/g;

// Per visitor. A server with the submit key is limited per visitor it names,
// and per form when it names none.
const visitorLimit = createLimiter({ limit: 10, windowMs: MINUTE_MS });
const serverLimit = createLimiter({ limit: 600, windowMs: MINUTE_MS });
// Every request from one address, refused ones included. Generous, because a
// website's server sends all its visitors from one address.
const attemptLimit = createLimiter({ limit: 600, windowMs: MINUTE_MS });
const readLimit = createLimiter({ limit: 120, windowMs: MINUTE_MS });

function escapeHtml(text: string): string {
	return text.replace(HTML_SPECIAL, (char) => HTML_ESCAPES[char] ?? char);
}

function errorResponse(c: Context, error: WebsiteError) {
	return c.json(
		{
			error: {
				code: error.code,
				message: error.message,
				...(error.fields ? { fields: error.fields } : {}),
			},
			ok: false,
		},
		error.status as 400
	);
}

function tooMany(c: Context, retryAfter: number) {
	c.header("Retry-After", String(retryAfter));
	return errorResponse(
		c,
		websiteError(
			429,
			"rate_limited",
			"Too many requests. Please try again in a moment."
		)
	);
}

/** Adds the CORS headers when this origin may use this form. */
function allowOrigin(c: Context, row: FormRow | null): boolean {
	const origin = c.req.header("origin") ?? null;
	c.header("Vary", "Origin");
	if (!(origin && row && websiteOriginAllowed(row, origin, services.config))) {
		return false;
	}
	c.header("Access-Control-Allow-Origin", origin);
	return true;
}

async function loadForm(c: Context): Promise<FormRow | null> {
	const slug = c.req.param("slug") ?? "";
	if (!slug || slug.length > MAX_SLUG) {
		return null;
	}
	const row = await findPublicForm(db, slug);
	return row && row.websiteAccess !== "off" ? row : null;
}

const notFound = () => websiteError(404, "not_found", "Form not found.");
const originRefused = () =>
	websiteError(
		403,
		"origin_not_allowed",
		"This website isn't allowed to use this form. Add it under Share → Your own form."
	);

/** A small page for visitors who posted a plain HTML form (no JavaScript). */
function htmlPage(c: Context, status: number, title: string, text: string) {
	const referer = c.req.header("referer");
	const back = referer
		? `<p><a href="${escapeHtml(referer)}">Go back</a></p>`
		: "";
	return c.html(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#18181b}h1{font-size:1.5rem}@media(prefers-color-scheme:dark){body{background:#18181b;color:#fafafa}a{color:#a5b4fc}}</style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>${back}</body></html>`,
		status as 200
	);
}

/**
 * Where a plain form post may send the visitor: only back to a website on the
 * form's own list, so the endpoint can't be used to bounce people anywhere.
 */
function safeRedirect(row: FormRow, target: string | undefined): string | null {
	if (!target) {
		return null;
	}
	try {
		const url = new URL(target);
		return isOriginAllowed(url.origin, row.allowedOrigins) ? url.href : null;
	} catch {
		return null;
	}
}

type ParsedRequest =
	| { body: WebsiteSubmitBody; plainForm: false }
	| { body: WebsiteSubmitBody; plainForm: true; redirect: string | undefined }
	| { error: WebsiteError; plainForm: boolean };

async function readBody(c: Context, row: FormRow): Promise<ParsedRequest> {
	const contentType = c.req.header("content-type") ?? "";
	if (FORM_POST.test(contentType)) {
		const form = await c.req.formData().catch(() => null);
		if (!form) {
			return {
				error: websiteError(400, "invalid_request", "Could not read the form."),
				plainForm: true,
			};
		}
		const parsed = parseFormPost(
			form.entries() as Iterable<[string, unknown]>,
			row.properties as FormField[]
		);
		return "body" in parsed
			? { body: parsed.body, plainForm: true, redirect: parsed.redirect }
			: { error: parsed, plainForm: true };
	}
	const raw: unknown = await c.req.json().catch(() => null);
	const parsed = parseJsonBody(raw);
	return "data" in parsed
		? { body: parsed, plainForm: false }
		: { error: parsed, plainForm: false };
}

export const websiteApi = new Hono();

websiteApi.use(
	"/*",
	bodyLimit({
		maxSize: MAX_BODY_BYTES,
		onError: (c) =>
			errorResponse(
				c,
				websiteError(413, "invalid_request", "Request is too large.")
			),
	})
);

websiteApi.options("/forms/:slug/*", async (c) => preflight(c));
websiteApi.options("/forms/:slug", async (c) => preflight(c));

async function preflight(c: Context) {
	const row = await loadForm(c);
	if (!(row && allowOrigin(c, row))) {
		return c.body(null, 403);
	}
	c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
	c.header(
		"Access-Control-Allow-Headers",
		"Content-Type, Authorization, Idempotency-Key"
	);
	c.header("Access-Control-Max-Age", "600");
	return c.body(null, 204);
}

websiteApi.get("/forms/:slug", async (c) => {
	const limit = readLimit.check(clientIp(c) ?? "unknown");
	if (!limit.ok) {
		return tooMany(c, limit.retryAfter);
	}
	const row = await loadForm(c);
	if (!row || row.visibility === "draft") {
		return errorResponse(c, notFound());
	}
	const access = authorize(c, row);
	if ("code" in access) {
		return errorResponse(c, access);
	}
	c.header("Cache-Control", "no-store");
	return c.json(await describeWebsiteForm(db, row, services.config));
});

/** One rate-limit check: per visitor when known, per form for a trusted server that names none. */
function checkSubmitLimit(
	row: FormRow,
	visitorIp: string | null,
	trusted: boolean
) {
	if (trusted && !visitorIp) {
		return serverLimit.check(row.id);
	}
	return visitorLimit.check(`${row.id}:${visitorIp ?? "unknown"}`);
}

/** Answers a plain HTML form post: a redirect, or a small page. */
function plainFormResponse(
	c: Context,
	row: FormRow,
	result: Awaited<ReturnType<typeof submitFromWebsite>>,
	redirect: string | undefined
) {
	if (!("ok" in result)) {
		const details = Object.values(result.fields ?? {}).join(" ");
		return htmlPage(
			c,
			result.status,
			"Not sent",
			details ? `${result.message} ${details}` : result.message
		);
	}
	const target = safeRedirect(row, redirect) ?? result.redirectUrl;
	return target
		? c.redirect(target, 303)
		: htmlPage(c, 200, "Thank you", "Your answers have been sent.");
}

/** Who is calling: a server with the form's submit key, an allowed website, or neither. */
function authorize(
	c: Context,
	row: FormRow
): WebsiteError | { trusted: boolean } {
	const bearer = c.req.header("authorization")?.match(BEARER)?.[1] ?? null;
	const trusted = isTrustedServer(row, bearer);
	if (bearer && !trusted) {
		return websiteError(401, "invalid_key", "This submit key isn't valid.");
	}
	return allowOrigin(c, row) || trusted ? { trusted } : originRefused();
}

websiteApi.post("/forms/:slug/submissions", async (c) => {
	const attempt = attemptLimit.check(clientIp(c) ?? "unknown");
	if (!attempt.ok) {
		return tooMany(c, attempt.retryAfter);
	}
	const row = await loadForm(c);
	if (!row) {
		return errorResponse(c, notFound());
	}
	const access = authorize(c, row);
	if ("code" in access) {
		return errorResponse(c, access);
	}
	const { trusted } = access;
	const visitor = resolveVisitor({
		connectionIp: clientIp(c),
		headers: c.req.raw.headers,
		trusted,
	});
	const limit = checkSubmitLimit(row, visitor.ip, trusted);
	if (!limit.ok) {
		return tooMany(c, limit.retryAfter);
	}

	const request = await readBody(c, row);
	if ("error" in request) {
		return request.plainForm
			? htmlPage(c, request.error.status, "Not sent", request.error.message)
			: errorResponse(c, request.error);
	}
	const result = await submitFromWebsite(db, services, row, {
		body: request.body,
		idempotencyKey: c.req.header("idempotency-key") || undefined,
		trusted,
		visitor,
	});
	if (request.plainForm) {
		return plainFormResponse(c, row, result, request.redirect);
	}
	if (!("ok" in result)) {
		return errorResponse(c, result);
	}
	if (result.replayed) {
		c.header("Idempotent-Replay", "true");
	}
	return c.json(result, result.replayed ? 200 : 201);
});
