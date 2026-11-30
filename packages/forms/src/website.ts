/**
 * Rules for a form that is filled in on someone else's website and sent to
 * `POST /api/v1/forms/:slug/submissions`, instead of on the hosted form page.
 *
 * A browser on another site may only submit when its origin is on the form's
 * list. Entries are origins (`https://example.com`), optionally with a
 * `*.` prefix for every subdomain (`https://*.example.com`).
 */

/**
 * Who may send answers to a form's website endpoint.
 *   off      nobody (default)
 *   server   only a server holding the submit key; the hosted page is closed too
 *   browser  allowed websites, always with a captcha (or the submit key)
 */
export const WEBSITE_ACCESS = ["off", "server", "browser"] as const;
export type WebsiteAccess = (typeof WEBSITE_ACCESS)[number];

export const MAX_ALLOWED_ORIGINS = 20;
export const IDEMPOTENCY_KEY_MIN = 16;
export const IDEMPOTENCY_KEY_MAX = 200;

const WILDCARD_PREFIX = "*.";
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const HOSTNAME =
	/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const IDEMPOTENCY_KEY = /^[\w.:-]+$/;

/**
 * Cleans up what an owner typed into "Allowed websites": adds `https://` when
 * missing, drops any path, lowercases the host. Returns null when it isn't a
 * web origin.
 */
export function normalizeOrigin(input: string): string | null {
	const trimmed = input.trim();
	if (!trimmed) {
		return null;
	}
	const withScheme = HAS_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
	const schemeEnd = withScheme.indexOf("://") + 3;
	const rest = withScheme.slice(schemeEnd);
	const wildcard = rest.startsWith(WILDCARD_PREFIX);
	let url: URL;
	try {
		url = new URL(
			withScheme.slice(0, schemeEnd) +
				(wildcard ? rest.slice(WILDCARD_PREFIX.length) : rest)
		);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return null;
	}
	if (url.username || url.password || !HOSTNAME.test(url.hostname)) {
		return null;
	}
	// A wildcard needs a real domain under it: `*.com` would allow everything.
	if (wildcard && !url.hostname.includes(".")) {
		return null;
	}
	return `${url.protocol}//${wildcard ? WILDCARD_PREFIX : ""}${url.host}`;
}

/** Normalises a list, dropping invalid entries and repeats. */
export function normalizeOrigins(inputs: readonly string[]): string[] {
	const out = new Set<string>();
	for (const input of inputs) {
		const origin = normalizeOrigin(input);
		if (origin) {
			out.add(origin);
		}
	}
	return [...out];
}

/** True when a browser `Origin` header matches one of the form's entries. */
export function isOriginAllowed(
	origin: string,
	allowed: readonly string[]
): boolean {
	let url: URL;
	try {
		url = new URL(origin);
	} catch {
		return false;
	}
	const exact = `${url.protocol}//${url.host}`;
	for (const entry of allowed) {
		if (entry === exact) {
			return true;
		}
		const marker = `//${WILDCARD_PREFIX}`;
		const at = entry.indexOf(marker);
		if (at === -1) {
			continue;
		}
		const scheme = entry.slice(0, at + 2);
		const base = entry.slice(at + marker.length);
		if (exact.startsWith(scheme) && url.host.endsWith(`.${base}`)) {
			return true;
		}
	}
	return false;
}

/** A retry key a website sends so the same submission is never stored twice. */
export function isValidIdempotencyKey(key: string): boolean {
	return (
		key.length >= IDEMPOTENCY_KEY_MIN &&
		key.length <= IDEMPOTENCY_KEY_MAX &&
		IDEMPOTENCY_KEY.test(key)
	);
}

/**
 * Field ids a website depends on that a new field list no longer has. Layout
 * blocks have no answers, so only `inputIds` (the form's answerable fields)
 * count.
 */
export function missingFieldIds(
	inputIds: readonly string[],
	next: readonly { id: string }[]
): string[] {
	const kept = new Set(next.map((field) => field.id));
	return inputIds.filter((id) => !kept.has(id));
}
