import { OptionSourceError } from "@StryveForms/forms/option-source";
import { describe, expect, it } from "bun:test";

import { resolveOptionSourceAuth } from "./option-source-auth";

const SECRET = "test-signing-secret-at-least-32-chars";
const url = new URL("https://api.example.com/v1/items");

describe("resolveOptionSourceAuth", () => {
	it("sends nothing for a public URL", () => {
		expect(
			resolveOptionSourceAuth(SECRET, { type: "none" }, { formId: "f1", url })
		).toEqual({ headers: {}, saved: null });
	});

	it("builds the header and seals the key without returning it", () => {
		const { headers, saved } = resolveOptionSourceAuth(
			SECRET,
			{
				header_name: "X-API-Key",
				secret: "sk_live_1234567890",
				type: "header",
			},
			{ formId: "f1", url }
		);
		expect(headers).toEqual({ "x-api-key": "sk_live_1234567890" });
		expect(saved?.hint).toBe("7890");
		expect(JSON.stringify(saved)).not.toContain("sk_live_1234567890");
	});

	it("reuses a saved key for the same form and site only", () => {
		const { saved } = resolveOptionSourceAuth(
			SECRET,
			{ secret: "token-abc", type: "bearer" },
			{ formId: "f1", url }
		);
		const again = resolveOptionSourceAuth(
			SECRET,
			{ secret_encrypted: saved?.secret_encrypted, type: "bearer" },
			{ formId: "f1", url: new URL("https://api.example.com/other") }
		);
		expect(again.headers).toEqual({ authorization: "Bearer token-abc" });
		expect(() =>
			resolveOptionSourceAuth(
				SECRET,
				{ secret_encrypted: saved?.secret_encrypted, type: "bearer" },
				{ formId: "f1", url: new URL("https://evil.example.net/") }
			)
		).toThrow(OptionSourceError);
		expect(() =>
			resolveOptionSourceAuth(
				SECRET,
				{ secret_encrypted: saved?.secret_encrypted, type: "bearer" },
				{ formId: "f2", url }
			)
		).toThrow(OptionSourceError);
	});

	it("encodes basic auth and refuses reserved headers", () => {
		expect(
			resolveOptionSourceAuth(
				SECRET,
				{ secret: "pw", type: "basic", username: "me" },
				{ formId: "f1", url }
			).headers
		).toEqual({ authorization: `Basic ${btoa("me:pw")}` });
		expect(() =>
			resolveOptionSourceAuth(
				SECRET,
				{ header_name: "Host", secret: "x", type: "header" },
				{ formId: "f1", url }
			)
		).toThrow(OptionSourceError);
	});
});
