import type { FormField } from "@StryveForms/forms/types";
import { describe, expect, test } from "bun:test";

import {
	buildField,
	buildFields,
	FieldTypeChangeError,
	formSpecSchema,
	InvalidBlockError,
	mergeFields,
} from "./form-spec";

describe("form-spec -> FormField conversion", () => {
	test("builds a plain text field with catalogue defaults", () => {
		const field = buildField({ blockId: "text", name: "Full name" });
		expect(field.type).toBe("text");
		expect(field.name).toBe("Full name");
		expect(typeof field.id).toBe("string");
		expect(field.id.length).toBeGreaterThan(0);
	});

	test("applies required, width, help and placeholder overrides", () => {
		const field = buildField({
			blockId: "email",
			help: "We never share this",
			name: "Work email",
			placeholder: "you@company.com",
			required: true,
			width: "1/2",
		});
		expect(field.required).toBe(true);
		expect(field.width).toBe("1/2");
		expect(field.help).toBe("We never share this");
		expect(field.placeholder).toBe("you@company.com");
	});

	test("builds select options from plain strings", () => {
		const field = buildField({
			blockId: "select",
			name: "Favourite colour",
			options: ["Red", "Green", "Blue"],
		});
		expect(field.select).toEqual({
			options: [
				{ id: "Red", name: "Red" },
				{ id: "Green", name: "Green" },
				{ id: "Blue", name: "Blue" },
			],
		});
	});

	test("radio stores options the same way as select, with without_dropdown", () => {
		const field = buildField({
			blockId: "radio",
			name: "Size",
			options: ["S", "M", "L"],
		});
		expect(field.without_dropdown).toBe(true);
		expect(field.select?.options).toHaveLength(3);
	});

	test("multi_select stores options under multi_select, not select", () => {
		const field = buildField({
			blockId: "multi_select",
			name: "Toppings",
			options: ["Cheese", "Pepperoni"],
		});
		expect(field.multi_select?.options).toHaveLength(2);
		expect(field.select).toBeUndefined();
	});

	test("every generated field id is unique", () => {
		const fields = buildFields([
			{ blockId: "text", name: "A" },
			{ blockId: "text", name: "B" },
			{ blockId: "text", name: "C" },
		]);
		const ids = new Set(fields.map((f) => f.id));
		expect(ids.size).toBe(3);
	});

	test("throws a clear error for an unknown block id", () => {
		expect(() =>
			buildField({ blockId: "not-a-real-block", name: "X" })
		).toThrow(InvalidBlockError);
	});

	test("formSpecSchema rejects an empty field list", () => {
		const result = formSpecSchema.safeParse({ fields: [], title: "Empty" });
		expect(result.success).toBe(false);
	});

	test("formSpecSchema accepts a valid spec", () => {
		const result = formSpecSchema.safeParse({
			fields: [{ blockId: "text", name: "Name" }],
			title: "Signup",
		});
		expect(result.success).toBe(true);
	});
});

describe("mergeFields (update_form_fields)", () => {
	const existing: FormField[] = [
		{
			help: "As on your passport",
			id: "jf_10_first",
			name: "Full Name \u2014 First Name",
			required: true,
			type: "text",
			width: "1/2",
		},
		{
			help: "Please insert your country code",
			id: "jf_27",
			multi_lines: false,
			name: "Phone Number",
			type: "text",
		},
		{
			id: "jf_28",
			name: "House",
			select: {
				options: [
					{ id: "opt-a", name: "1 Anglesea Place" },
					{ id: "opt-b", name: "2 Pine Street" },
				],
			},
			type: "select",
		},
		{ content: "<p>Read me</p>", id: "jf_15", name: "Intro", type: "nf-text" },
	];

	test("a field sent with its id keeps the id and every setting not named", () => {
		const [first, , , intro] = mergeFields(existing, [
			{ blockId: "text", id: "jf_10_first", name: "First Name" },
			{ blockId: "text", id: "jf_27", name: "Phone Number" },
			{ blockId: "select", id: "jf_28", name: "House" },
			{ blockId: "nf-text", id: "jf_15", name: "Intro" },
		]);
		expect(first).toEqual({
			...(existing[0] as FormField),
			name: "First Name",
		});
		expect(intro?.content).toBe("<p>Read me</p>");
	});

	test("turns a text field into the phone picker, keeping id, help and required", () => {
		const [, phone] = mergeFields(existing, [
			{ blockId: "text", id: "jf_10_first", name: "First Name" },
			{ blockId: "phone_number", id: "jf_27", name: "Phone Number" },
		]);
		expect(phone?.id).toBe("jf_27");
		expect(phone?.type).toBe("phone_number");
		expect(phone?.help).toBe("Please insert your country code");
		expect(phone?.multi_lines).toBeUndefined();
		expect(phone?.use_simple_text_input).toBeUndefined();
	});

	test("keeps existing option ids when the option names are sent back", () => {
		const [house] = mergeFields(existing, [
			{
				blockId: "select",
				id: "jf_28",
				name: "House",
				options: ["2 Pine Street", "1 Anglesea Place", "3 New Road"],
			},
		]);
		expect(house?.select?.options).toEqual([
			{ id: "opt-b", name: "2 Pine Street" },
			{ id: "opt-a", name: "1 Anglesea Place" },
			{ id: "3 New Road", name: "3 New Road" },
		]);
	});

	test("a spec without a known id is a new field", () => {
		const [fresh] = mergeFields(existing, [
			{ blockId: "email", id: "made-up", name: "Email" },
		]);
		expect(fresh?.id).not.toBe("made-up");
		expect(fresh?.type).toBe("email");
	});

	test("refuses a type change outside the text family", () => {
		expect(() =>
			mergeFields(existing, [{ blockId: "text", id: "jf_28", name: "House" }])
		).toThrow(FieldTypeChangeError);
	});

	test("refuses the same id twice", () => {
		expect(() =>
			mergeFields(existing, [
				{ blockId: "text", id: "jf_27", name: "A" },
				{ blockId: "text", id: "jf_27", name: "B" },
			])
		).toThrow();
	});
});
