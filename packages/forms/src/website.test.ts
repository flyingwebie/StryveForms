import { describe, expect, test } from "bun:test";

import {
	isOriginAllowed,
	isValidIdempotencyKey,
	missingFieldIds,
	normalizeOrigin,
	normalizeOrigins,
} from "./website";

describe("normalizeOrigin", () => {
	test("adds https and drops the path", () => {
		expect(normalizeOrigin("example.com/contact")).toBe("https://example.com");
		expect(normalizeOrigin(" https://Example.com/ ")).toBe(
			"https://example.com"
		);
	});

	test("keeps http and the port for local development", () => {
		expect(normalizeOrigin("http://localhost:3001")).toBe(
			"http://localhost:3001"
		);
	});

	test("keeps a subdomain wildcard", () => {
		expect(normalizeOrigin("https://*.example.com")).toBe(
			"https://*.example.com"
		);
		expect(normalizeOrigin("*.example.com")).toBe("https://*.example.com");
	});

	test("rejects what isn't a web origin", () => {
		expect(normalizeOrigin("")).toBeNull();
		expect(normalizeOrigin("ftp://example.com")).toBeNull();
		expect(normalizeOrigin("https://user:pw@example.com")).toBeNull();
		expect(normalizeOrigin("https://*.com")).toBeNull();
		expect(normalizeOrigin("*")).toBeNull();
		expect(normalizeOrigin("https://exa mple.com")).toBeNull();
	});

	test("a list loses invalid entries and repeats", () => {
		expect(
			normalizeOrigins(["example.com", "https://example.com/", "nope://x"])
		).toEqual(["https://example.com"]);
	});
});

describe("isOriginAllowed", () => {
	const allowed = ["https://example.com", "https://*.preview.dev"];

	test("matches an exact origin only", () => {
		expect(isOriginAllowed("https://example.com", allowed)).toBe(true);
		expect(isOriginAllowed("http://example.com", allowed)).toBe(false);
		expect(isOriginAllowed("https://example.com:8443", allowed)).toBe(false);
		expect(isOriginAllowed("https://www.example.com", allowed)).toBe(false);
	});

	test("a wildcard covers subdomains, not the bare domain or lookalikes", () => {
		expect(isOriginAllowed("https://a.preview.dev", allowed)).toBe(true);
		expect(isOriginAllowed("https://a.b.preview.dev", allowed)).toBe(true);
		expect(isOriginAllowed("https://preview.dev", allowed)).toBe(false);
		expect(isOriginAllowed("https://evilpreview.dev", allowed)).toBe(false);
		expect(isOriginAllowed("http://a.preview.dev", allowed)).toBe(false);
	});

	test("nothing matches an empty list or a broken origin", () => {
		expect(isOriginAllowed("https://example.com", [])).toBe(false);
		expect(isOriginAllowed("null", allowed)).toBe(false);
	});
});

describe("isValidIdempotencyKey", () => {
	test("accepts a UUID, rejects short or odd keys", () => {
		expect(isValidIdempotencyKey(crypto.randomUUID())).toBe(true);
		expect(isValidIdempotencyKey("short")).toBe(false);
		expect(isValidIdempotencyKey("has spaces in it, long enough")).toBe(false);
		expect(isValidIdempotencyKey("a".repeat(201))).toBe(false);
	});
});

describe("missingFieldIds", () => {
	test("lists ids that were renamed or removed", () => {
		expect(
			missingFieldIds(["name", "email"], [{ id: "email" }, { id: "phone" }])
		).toEqual(["name"]);
		expect(missingFieldIds(["name"], [{ id: "name" }])).toEqual([]);
	});
});
