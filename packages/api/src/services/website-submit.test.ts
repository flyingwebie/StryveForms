import type { FormField } from "@StryveForms/forms/types";
import { describe, expect, test } from "bun:test";

import { assertFieldIdsKept, assertSlugKept } from "../lib/field-lock";
import { generateSubmitKey, submitKeyMatches } from "../lib/submit-key";
import {
	parseFormPost,
	parseJsonBody,
	resolveVisitor,
	websiteOriginAllowed,
} from "./website-submit";

const config = {
	appUrl: "https://forms.example.com",
	serverUrl: "https://forms.example.com",
};

const fields = [
	{ id: "name", name: "Name", type: "text" },
	{ id: "agree", name: "Agree", type: "checkbox" },
	{ id: "tags", name: "Tags", type: "multi_select" },
	{ id: "intro", name: "Intro", type: "nf-text" },
] as FormField[];

describe("submit key", () => {
	test("only the generated key matches its hash", () => {
		const { hash, hint, key } = generateSubmitKey();
		expect(key.startsWith("sfk_")).toBe(true);
		expect(key.endsWith(hint)).toBe(true);
		expect(submitKeyMatches({ submitKeyHash: hash }, key)).toBe(true);
		expect(submitKeyMatches({ submitKeyHash: hash }, `${key}x`)).toBe(false);
		expect(submitKeyMatches({ submitKeyHash: hash }, null)).toBe(false);
		expect(submitKeyMatches({ submitKeyHash: null }, key)).toBe(false);
	});
});

describe("websiteOriginAllowed", () => {
	const row = {
		allowedOrigins: ["https://example.com"],
		websiteAccess: "browser" as const,
	};

	test("a request without an Origin header is refused", () => {
		expect(websiteOriginAllowed(row, null, config)).toBe(false);
	});

	test("no origin passes unless browser access is on", () => {
		for (const websiteAccess of ["off", "server"] as const) {
			expect(
				websiteOriginAllowed(
					{ ...row, websiteAccess },
					"https://example.com",
					config
				)
			).toBe(false);
		}
	});

	test("listed websites and the instance itself pass, others don't", () => {
		expect(websiteOriginAllowed(row, "https://example.com", config)).toBe(true);
		expect(websiteOriginAllowed(row, "https://forms.example.com", config)).toBe(
			true
		);
		expect(websiteOriginAllowed(row, "https://evil.example", config)).toBe(
			false
		);
	});
});

describe("resolveVisitor", () => {
	const headers = new Headers({
		referer: "https://site.example/page",
		"user-agent": "ServerFetch/1.0",
		"x-respondent-ip": "203.0.113.9",
		"x-respondent-user-agent": "Mozilla/5.0",
	});

	test("an untrusted caller can't name another visitor", () => {
		expect(
			resolveVisitor({ connectionIp: "198.51.100.1", headers, trusted: false })
		).toEqual({
			ip: "198.51.100.1",
			referrer: "https://site.example/page",
			userAgent: "ServerFetch/1.0",
		});
	});

	test("a trusted server speaks for its visitor", () => {
		expect(
			resolveVisitor({ connectionIp: "198.51.100.1", headers, trusted: true })
		).toEqual({
			ip: "203.0.113.9",
			referrer: undefined,
			userAgent: "Mozilla/5.0",
		});
	});

	test("a trusted server's own address is never recorded as the visitor's", () => {
		const bad = new Headers({ "x-respondent-ip": "not-an-ip" });
		expect(
			resolveVisitor({
				connectionIp: "198.51.100.1",
				headers: bad,
				trusted: true,
			}).ip
		).toBeNull();
	});
});

describe("parseJsonBody", () => {
	test("needs a data object", () => {
		expect(parseJsonBody({ name: "Ada" })).toMatchObject({ status: 400 });
		expect(parseJsonBody(null)).toMatchObject({ status: 400 });
		expect(parseJsonBody({ data: [] })).toMatchObject({ status: 400 });
	});

	test("reads the options and flags a filled honeypot", () => {
		expect(
			parseJsonBody({ data: { name: "Ada" }, honeypot: "x", partial: true })
		).toMatchObject({ data: { name: "Ada" }, honeypot: true, partial: true });
	});

	test("rejects a malformed submissionId", () => {
		expect(parseJsonBody({ data: {}, submissionId: "1 OR 1=1" })).toMatchObject(
			{ status: 400 }
		);
	});
});

describe("parseFormPost", () => {
	test("maps inputs to field ids, with checkboxes and lists", () => {
		const parsed = parseFormPost(
			[
				["name", "Ada"],
				["agree", "on"],
				["tags[]", "a"],
				["tags[]", "b"],
				["_gotcha", ""],
				["_redirect", "https://example.com/thanks"],
				["cf-turnstile-response", "tok"],
			],
			fields
		);
		expect(parsed).toMatchObject({
			body: {
				captchaToken: "tok",
				data: { agree: true, name: "Ada", tags: ["a", "b"] },
				honeypot: false,
			},
			redirect: "https://example.com/thanks",
		});
	});

	test("a single multi-select value is still a list", () => {
		const parsed = parseFormPost([["tags", "a"]], fields);
		expect(parsed).toMatchObject({ body: { data: { tags: ["a"] } } });
	});

	test("refuses file parts", () => {
		expect(
			parseFormPost([["cv", new Blob(["x"]) as unknown]], fields)
		).toMatchObject({ status: 400 });
	});
});

describe("field lock", () => {
	const properties = fields;

	test("does nothing while unlocked", () => {
		expect(() =>
			assertFieldIdsKept({ lockFieldIds: false, properties }, [])
		).not.toThrow();
		expect(() => assertSlugKept({ lockFieldIds: false })).not.toThrow();
	});

	test("refuses to lose an answerable field, but not a layout block", () => {
		const locked = { lockFieldIds: true, properties };
		expect(() =>
			assertFieldIdsKept(locked, [
				{ id: "name" },
				{ id: "agree" },
				{ id: "tags" },
				{ id: "extra" },
			])
		).not.toThrow();
		expect(() =>
			assertFieldIdsKept(locked, [{ id: "name" }, { id: "agree" }])
		).toThrow("tags can't be renamed or removed");
		expect(() => assertSlugKept(locked)).toThrow("can't be changed");
	});
});
