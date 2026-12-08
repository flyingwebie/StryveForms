/**
 * Options fetched from a URL for select, multi-select, radio and checkbox
 * fields. The server fetches the URL (never the respondent's browser) and the
 * result is saved into the field's normal option list, so the public form,
 * submission checks, logic and exports keep working off the stored options.
 * `options_source` only remembers where they came from, for "Refresh".
 *
 * Everything here is pure: it parses text the server already downloaded.
 * The download itself (SSRF checks, size and time limits) lives in
 * packages/api/src/services/option-source.ts.
 */

import type { SelectOption } from "./types";

export const OPTION_SOURCE_AUTH_TYPES = ["bearer", "header", "basic"] as const;
export type OptionSourceAuthType = (typeof OPTION_SOURCE_AUTH_TYPES)[number];

/**
 * How the server signs in to the URL. The secret is encrypted by the server
 * and tied to this form and the URL's origin, so it never reaches the browser
 * and stops working if someone points the URL at another site.
 */
export interface OptionSourceAuth {
	/** For `header`: the header carrying the key, e.g. `X-API-Key`. */
	header_name?: string;
	/** The last 4 characters, to recognise the saved key. */
	hint?: string;
	secret_encrypted: string;
	type: OptionSourceAuthType;
	/** For `basic`. */
	username?: string;
}

const HEADER_NAME = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const RESERVED_HEADERS = new Set([
	"accept-encoding",
	"connection",
	"content-length",
	"cookie",
	"host",
	"keep-alive",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
]);

/** A header name the owner may set for an API key (no hop-by-hop or host headers). */
export function isAllowedAuthHeader(name: string): boolean {
	const lower = name.toLowerCase();
	return (
		HEADER_NAME.test(name) &&
		!RESERVED_HEADERS.has(lower) &&
		!lower.startsWith("proxy-") &&
		!lower.startsWith("sec-")
	);
}

/** Saved on the field as `options_source`. Removed from the public form. */
export interface OptionSource {
	auth?: OptionSourceAuth;
	/** When the options were last fetched (ISO date). */
	fetched_at?: string;
	/** For a list of objects: the key holding each option's image URL. */
	image_key?: string;
	/** For a list of objects: the key holding each option's text. */
	label_key?: string;
	/** Dot path to the list inside a JSON object, e.g. `data.items`. */
	path?: string;
	url: string;
}

export interface FetchedOption {
	image?: string;
	name: string;
}

export interface ParsedOptions {
	options: FetchedOption[];
	/** Entries left out: empty, not text, or a repeat of an earlier option. */
	skipped: number;
	/** True when the list was cut at `MAX_FETCHED_OPTIONS`. */
	truncated: boolean;
}

export const MAX_FETCHED_OPTIONS = 1000;
export const MAX_OPTION_NAME_LENGTH = 200;
export const MAX_OPTION_SOURCE_URL_LENGTH = 2048;
const MAX_IMAGE_URL_LENGTH = 2048;
const MAX_PATH_SEGMENTS = 10;
const DEFAULT_LABEL_KEYS = ["name", "label", "title", "text", "value"];
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CONTROL_CHARS = /\p{Cc}+/gu;
const SPACES = /\s+/g;
const LINE_BREAK = /\r?\n/;

/** A message safe to show the form owner. */
export class OptionSourceError extends Error {}

/** Trims, drops control characters and caps the length of one option's text. */
export function cleanOptionName(raw: unknown): string {
	if (
		typeof raw !== "string" &&
		typeof raw !== "number" &&
		typeof raw !== "boolean"
	) {
		return "";
	}
	return String(raw)
		.normalize("NFC")
		.replace(CONTROL_CHARS, " ")
		.replace(SPACES, " ")
		.trim()
		.slice(0, MAX_OPTION_NAME_LENGTH);
}

/** Only absolute https image links are kept: no `javascript:`, `data:` or http. */
function cleanImageUrl(raw: unknown): string | undefined {
	if (typeof raw !== "string" || raw.length > MAX_IMAGE_URL_LENGTH) {
		return;
	}
	try {
		const url = new URL(raw.trim());
		return url.protocol === "https:" && !url.username && !url.password
			? url.toString()
			: undefined;
	} catch {
		// Not a URL: the option is kept without an image.
	}
}

function ownValue(value: unknown, key: string): unknown {
	if (
		value === null ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		BLOCKED_KEYS.has(key) ||
		!Object.hasOwn(value, key)
	) {
		return;
	}
	return (value as Record<string, unknown>)[key];
}

function followPath(root: unknown, path: string | undefined): unknown {
	const segments = (path ?? "")
		.split(".")
		.map((s) => s.trim())
		.filter(Boolean);
	if (segments.length > MAX_PATH_SEGMENTS) {
		throw new OptionSourceError("The path to the list is too long.");
	}
	let current = root;
	for (const segment of segments) {
		current = Array.isArray(current)
			? current[Number(segment)]
			: ownValue(current, segment);
		if (current === undefined) {
			throw new OptionSourceError(
				`Nothing found at "${segments.join(".")}" in the response.`
			);
		}
	}
	return current;
}

/** With no path, an object holding exactly one list is read as that list. */
function findList(value: unknown, path: string | undefined): unknown[] {
	const target = followPath(value, path);
	if (Array.isArray(target)) {
		return target;
	}
	if (target && typeof target === "object" && !path?.trim()) {
		const lists = Object.values(target).filter(Array.isArray);
		if (lists.length === 1 && lists[0]) {
			return lists[0];
		}
	}
	throw new OptionSourceError(
		"The response isn't a list. Set the path to the list, e.g. data.items."
	);
}

function labelOf(item: unknown, labelKey: string | undefined): unknown {
	if (item === null || typeof item !== "object") {
		return item;
	}
	if (labelKey?.trim()) {
		return ownValue(item, labelKey.trim());
	}
	for (const key of DEFAULT_LABEL_KEYS) {
		const value = ownValue(item, key);
		if (typeof value === "string" || typeof value === "number") {
			return value;
		}
	}
}

function collect(
	items: unknown[],
	source: Pick<OptionSource, "image_key" | "label_key">
): ParsedOptions {
	const options: FetchedOption[] = [];
	const seen = new Set<string>();
	let skipped = 0;
	let truncated = false;
	for (const item of items) {
		const name = cleanOptionName(labelOf(item, source.label_key));
		if (!name || seen.has(name)) {
			skipped += 1;
			continue;
		}
		if (options.length >= MAX_FETCHED_OPTIONS) {
			truncated = true;
			break;
		}
		seen.add(name);
		const image = source.image_key?.trim()
			? cleanImageUrl(ownValue(item, source.image_key.trim()))
			: undefined;
		options.push(image ? { image, name } : { name });
	}
	return { options, skipped, truncated };
}

function looksLikeJson(body: string, contentType: string): boolean {
	const [start] = body.trimStart();
	return contentType.includes("json") || start === "[" || start === "{";
}

/**
 * Turns a downloaded response into options. JSON may be a list of text, a list
 * of objects (text read from `label_key`, or name/label/title/text/value), or
 * an object holding the list (`path`). Anything else is one option per line.
 */
export function parseOptionSource(
	body: string,
	contentType: string,
	source: Pick<OptionSource, "image_key" | "label_key" | "path">
): ParsedOptions {
	let parsed: ParsedOptions;
	if (looksLikeJson(body, contentType.toLowerCase())) {
		let json: unknown;
		try {
			json = JSON.parse(body);
		} catch (error) {
			throw new OptionSourceError("The response isn't valid JSON.", {
				cause: error,
			});
		}
		parsed = collect(findList(json, source.path), source);
	} else {
		parsed = collect(body.split(LINE_BREAK), {});
	}
	if (parsed.options.length === 0) {
		throw new OptionSourceError("No options found in the response.");
	}
	return parsed;
}

/**
 * Replaces a field's options with fetched ones. An option whose text is
 * unchanged keeps its id (and its image, unless the source sends one), so
 * existing logic, prefills and answers still match.
 */
export function mergeFetchedOptions(
	existing: SelectOption[],
	fetched: FetchedOption[],
	newId: () => string
): SelectOption[] {
	const byName = new Map(existing.map((o) => [o.name, o]));
	return fetched.map((option) => {
		const previous = byName.get(option.name);
		const image = option.image ?? previous?.image ?? null;
		return {
			id: previous?.id ?? newId(),
			name: option.name,
			...(image ? { image } : {}),
		};
	});
}

/** The field without `options_source`, for anything a respondent can see. */
export function withoutOptionSource<T extends Record<string, unknown>>(
	field: T
): T {
	if (!("options_source" in field)) {
		return field;
	}
	const { options_source: _source, ...rest } = field;
	return rest as T;
}

/** A list found in a response, offered to the owner as "use this list". */
export interface DetectedList {
	count: number;
	/** Keys of the list's objects that hold text or numbers (empty for a list of text). */
	keys: string[];
	/** Dot path to the list; "" is the response itself. */
	path: string;
	/** Up to 3 example entries, as short text. */
	sample: string[];
}

const MAX_DETECTED_LISTS = 20;
const MAX_DETECT_DEPTH = 4;
const KEY_SAMPLE_ITEMS = 20;
const SAMPLE_ITEMS = 3;
const SAMPLE_LENGTH = 60;

function sampleText(item: unknown): string {
	const text =
		item !== null && typeof item === "object"
			? JSON.stringify(item)
			: String(item);
	return text.length > SAMPLE_LENGTH
		? `${text.slice(0, SAMPLE_LENGTH)}…`
		: text;
}

function describeList(path: string, list: unknown[]): DetectedList {
	const keys = new Set<string>();
	for (const item of list.slice(0, KEY_SAMPLE_ITEMS)) {
		if (item === null || typeof item !== "object" || Array.isArray(item)) {
			continue;
		}
		for (const [key, value] of Object.entries(item)) {
			if (typeof value === "string" || typeof value === "number") {
				keys.add(key);
			}
		}
	}
	return {
		count: list.length,
		keys: [...keys],
		path,
		sample: list.slice(0, SAMPLE_ITEMS).map(sampleText),
	};
}

function walkLists(
	value: unknown,
	path: string,
	depth: number,
	found: DetectedList[]
) {
	if (found.length >= MAX_DETECTED_LISTS || depth > MAX_DETECT_DEPTH) {
		return;
	}
	if (Array.isArray(value)) {
		found.push(describeList(path, value));
		return;
	}
	if (value === null || typeof value !== "object") {
		return;
	}
	for (const [key, child] of Object.entries(value)) {
		if (!BLOCKED_KEYS.has(key)) {
			walkLists(child, path ? `${path}.${key}` : key, depth + 1, found);
		}
	}
}

/**
 * The lists in a response, so the owner can pick one instead of writing a
 * path by hand. Plain text is one list of lines. Invalid JSON finds nothing.
 */
export function detectOptionLists(
	body: string,
	contentType: string
): DetectedList[] {
	if (!looksLikeJson(body, contentType.toLowerCase())) {
		const lines = body.split(LINE_BREAK).filter((line) => line.trim());
		return lines.length > 0 ? [describeList("", lines)] : [];
	}
	let json: unknown;
	try {
		json = JSON.parse(body);
	} catch {
		return [];
	}
	const found: DetectedList[] = [];
	walkLists(json, "", 0, found);
	return found;
}

/** Indented JSON (or the text as-is), cut to `limit` characters for display. */
export function formatResponsePreview(
	body: string,
	contentType: string,
	limit = 20_000
): { text: string; truncated: boolean } {
	let text = body;
	if (looksLikeJson(body, contentType.toLowerCase())) {
		try {
			text = JSON.stringify(JSON.parse(body), null, 2);
		} catch {
			// Shown as received, so the owner can see why it isn't valid JSON.
		}
	}
	return text.length > limit
		? { text: text.slice(0, limit), truncated: true }
		: { text, truncated: false };
}
