import { findMentions } from "@StryveForms/forms/mentions";
import { describe, expect, test } from "bun:test";

import { withEmailField } from "./email-address-value";

const field = { id: "KqLO_524", name: "Email" };

describe("withEmailField", () => {
	test("a single address is replaced by the field", () => {
		const next = withEmailField("owner@example.com", field, false);
		expect(next).not.toContain("owner@example.com");
		expect(findMentions(next).map((m) => m.fieldId)).toEqual(["KqLO_524"]);
	});

	test("a list gets the field appended after a comma", () => {
		const next = withEmailField("<p>owner@example.com</p>", field, true);
		expect(next.startsWith("owner@example.com, <span")).toBe(true);
	});

	test("an empty list becomes just the field", () => {
		expect(findMentions(withEmailField("", field, true))).toHaveLength(1);
	});

	test("the same field isn't added twice", () => {
		const once = withEmailField("", field, true);
		expect(withEmailField(once, field, true)).toBe(once);
	});
});
