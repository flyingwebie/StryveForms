import { describe, expect, it } from "bun:test";

import { openSecret, sealSecret } from "../../lib/secret-box";
import { mergeServerOnlyData, parseIncomingBody } from "./incoming";

const SECRET = "a-long-enough-server-secret-for-tests";

describe("mergeServerOnlyData", () => {
	it("keeps the token and sample the server wrote, whatever the browser sends", () => {
		const merged = mergeServerOnlyData(
			{
				has_token: true,
				mapping: { a: "email" },
				token_sealed: "forged",
				url: "https://example.com",
			},
			{ last_payload: { email: "x" }, token_hint: "abcd", token_sealed: "real" }
		);
		expect(merged).toEqual({
			last_payload: { email: "x" },
			mapping: { a: "email" },
			token_hint: "abcd",
			token_sealed: "real",
		});
	});
});

describe("parseIncomingBody", () => {
	it("reads JSON objects and wraps arrays", () => {
		expect(parseIncomingBody("application/json", '{"a":1}')).toEqual({ a: 1 });
		expect(parseIncomingBody("application/json", "[1]")).toEqual({
			items: [1],
		});
		expect(parseIncomingBody("application/json", "nope")).toBeNull();
	});

	it("reads form fields, repeating keys as lists", () => {
		expect(
			parseIncomingBody(
				"application/x-www-form-urlencoded",
				"name=Ada&tag=a&tag=b"
			)
		).toEqual({ name: "Ada", tag: ["a", "b"] });
	});
});

describe("secret-box", () => {
	it("round-trips and keeps purposes apart", () => {
		const sealed = sealSecret(SECRET, "incoming-webhook-token", "sfh_x");
		expect(openSecret(SECRET, "incoming-webhook-token", sealed)).toBe("sfh_x");
		expect(() => openSecret(SECRET, "import-source-key", sealed)).toThrow();
	});
});
