import { describe, expect, it } from "bun:test";

import {
	flattenPayload,
	mapIncomingPayload,
	normalizeKey,
} from "./incoming-webhook";
import type { FormField } from "./types";

const fields = [
	{ id: "QyEO_CXIpxdxXqb_vwycT", name: "Full name", type: "text" },
	{ id: "a1", name: "Email", type: "email" },
	{ id: "a2", name: "Budget", type: "number" },
	{ id: "a3", name: "Services", type: "multi_select" },
	{ id: "a4", name: "Newsletter", type: "checkbox" },
	{ id: "a5", name: "Intro", type: "nf-text" },
] as FormField[];

describe("normalizeKey", () => {
	it("ignores case, spaces and punctuation", () => {
		expect(normalizeKey("Full Name")).toBe(normalizeKey("full_name"));
		expect(normalizeKey("fullName")).toBe("fullname");
	});
});

describe("flattenPayload", () => {
	it("gives nested values dotted keys", () => {
		expect(flattenPayload({ lead: { email: "a@b.co", tags: ["x"] } })).toEqual({
			"lead.email": "a@b.co",
			"lead.tags": ["x"],
		});
	});

	it("lists Meta-style field_data entries by name", () => {
		const flat = flattenPayload({
			field_data: [
				{ name: "full_name", values: ["Ada Lovelace"] },
				{ name: "email", values: ["ada@example.com"] },
			],
		});
		expect(flat.full_name).toBe("Ada Lovelace");
		expect(flat.email).toBe("ada@example.com");
	});

	it("reads Google Ads user_column_data", () => {
		const flat = flattenPayload({
			user_column_data: [{ column_id: "EMAIL", string_value: "g@example.com" }],
		});
		expect(flat.EMAIL).toBe("g@example.com");
	});
});

describe("mapIncomingPayload", () => {
	it("matches keys to field names when nothing is mapped", () => {
		const result = mapIncomingPayload(
			fields,
			{
				budget: "1500",
				email: "ada@example.com",
				full_name: "Ada",
				newsletter: "yes",
				services: "SEO, Ads",
				utm: "x",
			},
			{}
		);
		expect(result.data).toEqual({
			QyEO_CXIpxdxXqb_vwycT: "Ada",
			a1: "ada@example.com",
			a2: 1500,
			a3: ["SEO", "Ads"],
			a4: true,
		});
		expect(result.unusedKeys).toEqual(["utm"]);
	});

	it("uses the owner's mapping before name matching", () => {
		const result = mapIncomingPayload(
			fields,
			{ contact: { mail: "x@example.com" }, email: "other@example.com" },
			{ a1: "contact.mail" }
		);
		expect(result.data.a1).toBe("x@example.com");
		expect(result.sources.a1).toBe("contact.mail");
	});

	it("leaves a field empty when mapped to nothing", () => {
		const result = mapIncomingPayload(
			fields,
			{ email: "x@example.com" },
			{
				a1: "",
			}
		);
		expect(result.data.a1).toBeUndefined();
	});
});
