/**
 * Downloads the options for a select / multi-select field from a URL the form
 * owner gave. The response is shown back to the owner as options, so this is
 * a "read" request on the owner's behalf and must not become a way to read
 * the server's own network (SSRF):
 *
 * - https only (http too when ALLOW_PRIVATE_WEBHOOKS=true, for local setups);
 *   no usernames or passwords in the URL.
 * - Every address the host name resolves to is checked when the connection is
 *   made (the `lookup` hook), so DNS rebinding can't swap in a private address
 *   after the check. IP literals are checked up front.
 * - Redirects are followed by hand (at most 3) and each hop is checked again.
 * - 10 s time limit, 1 MB size limit, no compression, no cookies, nothing of
 *   the owner's session is sent. Error messages never repeat the response; a
 *   successful response is returned to the owner so they can see what the URL
 *   sends and pick the list and keys.
 * - Sign-in headers (API key, token) go only to the URL's own origin, never to
 *   a redirect on another site.
 * - Each user can fetch 20 times a minute.
 */

import {
	MAX_OPTION_SOURCE_URL_LENGTH,
	type OptionSource,
	OptionSourceError,
	type ParsedOptions,
	parseOptionSource,
} from "@StryveForms/forms/option-source";
import { lookup as dnsLookup } from "node:dns/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";

import { isPrivateAddress } from "./integrations/ssrf";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ACCEPTED_TYPES = ["json", "text/plain", "text/csv"];

const PRIVATE_MESSAGE =
	"That address isn't allowed: it points to a private or local network.";

function allowPrivate(): boolean {
	return process.env.ALLOW_PRIVATE_WEBHOOKS === "true";
}

/** Checks the URL itself; the host's addresses are checked on connect. */
export function checkOptionSourceUrl(raw: string): URL {
	if (raw.length > MAX_OPTION_SOURCE_URL_LENGTH) {
		throw new OptionSourceError("That URL is too long.");
	}
	let url: URL;
	try {
		url = new URL(raw.trim());
	} catch (error) {
		throw new OptionSourceError("That isn't a valid URL.", { cause: error });
	}
	const httpAllowed = allowPrivate() && url.protocol === "http:";
	if (url.protocol !== "https:" && !httpAllowed) {
		throw new OptionSourceError("Use an https:// URL.");
	}
	if (url.username || url.password) {
		throw new OptionSourceError(
			"Remove the username and password from the URL."
		);
	}
	const host = url.hostname.replace(/^\[|\]$/g, "");
	const blocked =
		!allowPrivate() &&
		(host === "localhost" ||
			host.endsWith(".localhost") ||
			(isIP(host) !== 0 && isPrivateAddress(host)));
	if (blocked) {
		throw new OptionSourceError(PRIVATE_MESSAGE);
	}
	url.hash = "";
	return url;
}

class BlockedAddressError extends Error {}

/** Resolves the host and refuses to connect when any address is private. */
export const guardedLookup = ((hostname, options, callback) => {
	const family = typeof options === "object" ? (options.family ?? 0) : 0;
	const wantsAll = typeof options === "object" && options.all === true;
	dnsLookup(hostname, { all: true, family: family as 0 | 4 | 6 }).then(
		(addresses) => {
			const unsafe =
				addresses.length === 0 ||
				(!allowPrivate() && addresses.some((a) => isPrivateAddress(a.address)));
			const [first] = addresses;
			if (unsafe || !first) {
				callback(new BlockedAddressError(PRIVATE_MESSAGE), "", 4);
				return;
			}
			if (wantsAll) {
				(callback as unknown as (e: null, a: typeof addresses) => void)(
					null,
					addresses
				);
				return;
			}
			callback(null, first.address, first.family);
		},
		(error: NodeJS.ErrnoException) => callback(error, "", 4)
	);
}) as LookupFunction;

type Hop =
	| { kind: "redirect"; location: URL }
	| { body: string; contentType: string; kind: "done" };

function readBody(response: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		const declared = Number(response.headers["content-length"] ?? 0);
		if (declared > MAX_BYTES) {
			response.destroy();
			reject(new OptionSourceError("The response is larger than 1 MB."));
			return;
		}
		const chunks: Buffer[] = [];
		let size = 0;
		response.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > MAX_BYTES) {
				response.destroy();
				reject(new OptionSourceError("The response is larger than 1 MB."));
				return;
			}
			chunks.push(chunk);
		});
		response.on("end", () =>
			resolve(new TextDecoder("utf-8").decode(Buffer.concat(chunks)))
		);
		response.on("error", reject);
	});
}

// Async so a throw becomes a rejection instead of escaping the response callback.
async function handleResponse(
	response: IncomingMessage,
	url: URL
): Promise<Hop> {
	const status = response.statusCode ?? 0;
	const { location } = response.headers;
	if (REDIRECT_STATUSES.has(status) && location) {
		response.resume();
		let next: URL;
		try {
			next = new URL(location, url);
		} catch (error) {
			throw new OptionSourceError("The URL redirected to an invalid address.", {
				cause: error,
			});
		}
		return { kind: "redirect", location: next };
	}
	if (status < 200 || status >= 300) {
		response.resume();
		throw new OptionSourceError(`The URL answered with HTTP ${status}.`);
	}
	const contentType = String(response.headers["content-type"] ?? "");
	const lower = contentType.toLowerCase();
	if (lower && !ACCEPTED_TYPES.some((type) => lower.includes(type))) {
		response.resume();
		throw new OptionSourceError(
			"The URL must return JSON or plain text (one option per line)."
		);
	}
	const body = await readBody(response);
	return { body, contentType, kind: "done" };
}

function requestOnce(
	url: URL,
	deadline: number,
	extraHeaders: Record<string, string>
): Promise<Hop> {
	const remaining = deadline - Date.now();
	if (remaining <= 0) {
		return Promise.reject(
			new OptionSourceError("The URL took too long to answer.")
		);
	}
	const client = url.protocol === "https:" ? https : http;
	return new Promise<Hop>((resolve, reject) => {
		const request = client.request(
			url,
			{
				agent: false,
				headers: {
					accept: "application/json, text/plain;q=0.9, text/csv;q=0.8",
					"accept-encoding": "identity",
					"user-agent": "StryveForms-OptionFetcher/1.0",
					...extraHeaders,
				},
				lookup: guardedLookup,
				method: "GET",
			},
			(response) => {
				handleResponse(response, url).then(resolve, reject);
			}
		);
		const timer = setTimeout(() => {
			request.destroy(
				new OptionSourceError("The URL took too long to answer.")
			);
		}, remaining);
		request.on("close", () => clearTimeout(timer));
		request.on("error", (error) => {
			clearTimeout(timer);
			if (error instanceof OptionSourceError) {
				reject(error);
			} else if (error instanceof BlockedAddressError) {
				reject(new OptionSourceError(PRIVATE_MESSAGE));
			} else {
				reject(
					new OptionSourceError("Couldn't reach that URL.", { cause: error })
				);
			}
		});
		request.end();
	});
}

export interface OptionSourceResponse {
	body: string;
	contentType: string;
}

/**
 * Downloads `url` (following checked redirects). `authHeaders` are sent only
 * while the request stays on the first URL's origin.
 */
export async function downloadOptionSource(
	rawUrl: string,
	authHeaders: Record<string, string> = {}
): Promise<OptionSourceResponse> {
	const deadline = Date.now() + TIMEOUT_MS;
	let url = checkOptionSourceUrl(rawUrl);
	const { origin } = url;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
		const headers = url.origin === origin ? authHeaders : {};
		// biome-ignore lint/performance/noAwaitInLoops: each redirect hop depends on the previous answer.
		const result = await requestOnce(url, deadline, headers);
		if (result.kind === "done") {
			return { body: result.body, contentType: result.contentType };
		}
		url = checkOptionSourceUrl(result.location.toString());
	}
	throw new OptionSourceError("The URL redirected too many times.");
}

/** Downloads `source.url` and parses the options. */
export async function fetchOptionSource(
	source: OptionSource,
	authHeaders: Record<string, string> = {}
): Promise<ParsedOptions> {
	const { body, contentType } = await downloadOptionSource(
		source.url,
		authHeaders
	);
	return parseOptionSource(body, contentType, source);
}

const attempts = new Map<string, { count: number; resetAt: number }>();

/** In-memory per-user limit, like the other limiters on a single server. */
export function takeOptionFetchSlot(userId: string): boolean {
	const now = Date.now();
	for (const [key, bucket] of attempts) {
		if (bucket.resetAt <= now) {
			attempts.delete(key);
		}
	}
	const bucket = attempts.get(userId);
	if (!bucket) {
		attempts.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS });
		return true;
	}
	bucket.count += 1;
	return bucket.count <= RATE_LIMIT;
}
