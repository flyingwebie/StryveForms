import { describe, expect, test } from "bun:test";
import {
	canConvertField,
	conversionTargets,
	convertField,
	convertFieldInForm,
} from "./field-conversion";
import { conditionsMet } from "./logic";
import { defaultFormSettings } from "./settings";
import type { FormField } from "./types";
import { formatFieldValue, isCheckedAnswer } from "./values";

const OPTIONS = [
	{ id: "Cork", name: "Cork" },
	{ id: "Dublin", name: "Dublin" },
];

const dropdown: FormField = {
	id: "city",
	name: "City",
	placeholder: "Select an option",
	required: true,
	select: { options: OPTIONS },
	type: "select",
};

const radio: FormField = {
	id: "city",
	name: "City",
	required: true,
	select: { options: OPTIONS },
	type: "select",
	without_dropdown: true,
};

const checkboxes: FormField = {
	id: "city",
	max_selection: 2,
	min_selection: 1,
	multi_select: { options: OPTIONS },
	name: "City",
	placeholder: "Select options",
	type: "multi_select",
	without_dropdown: true,
};

const ids = (field: FormField) => conversionTargets(field).map((b) => b.id);

describe("conversionTargets", () => {
	test("choice fields can swap between dropdown, radios and multiple choice", () => {
		expect(ids(dropdown)).toEqual(["radio", "multi_select"]);
		expect(ids(radio)).toEqual(["select", "multi_select"]);
		expect(ids(checkboxes)).toEqual(["select", "radio"]);
	});

	test("text-like fields swap among themselves", () => {
		const text: FormField = { id: "t", name: "T", type: "text" };
		expect(ids(text)).toEqual(["email", "url", "phone_number", "password"]);
		expect(ids({ ...text, secret_input: true })).toContain("text");
	});

	test("a field with no related kinds has no targets", () => {
		expect(ids({ id: "d", name: "D", type: "date" })).toEqual([]);
		expect(canConvertField(dropdown, "email")).toBe(false);
	});
});

describe("convertField", () => {
	test("dropdown → radio keeps options and shared settings", () => {
		const next = convertField(dropdown, "radio");
		expect(next.type).toBe("select");
		expect(next.without_dropdown).toBe(true);
		expect(next.select?.options).toEqual(OPTIONS);
		expect(next.required).toBe(true);
		expect(next.id).toBe("city");
	});

	test("radio → multiple choice moves options and shows checkboxes", () => {
		const next = convertField(radio, "multi_select");
		expect(next.type).toBe("multi_select");
		expect(next.multi_select?.options).toEqual(OPTIONS);
		expect(next.select).toBeUndefined();
		expect(next.without_dropdown).toBe(true);
		expect(next.placeholder).toBe("Select options");
	});

	test("dropdown → multiple choice stays a dropdown with the matching stock placeholder", () => {
		const next = convertField(dropdown, "multi_select");
		expect(next.without_dropdown).toBeFalsy();
		expect(next.placeholder).toBe("Select options");
	});

	test("multiple choice → dropdown drops selection limits and unwraps prefill", () => {
		const next = convertField({ ...checkboxes, prefill: ["Cork"] }, "select");
		expect(next.type).toBe("select");
		expect(next.select?.options).toEqual(OPTIONS);
		expect(next.multi_select).toBeUndefined();
		expect(next.without_dropdown).toBe(false);
		expect(next.min_selection).toBeUndefined();
		expect(next.max_selection).toBeUndefined();
		expect(next.prefill).toBe("Cork");
		expect(next.placeholder).toBe("Select an option");
	});

	test("a hand-written placeholder survives", () => {
		const next = convertField(
			{ ...dropdown, placeholder: "Pick a city" },
			"multi_select"
		);
		expect(next.placeholder).toBe("Pick a city");
	});

	test("password → short text is no longer masked", () => {
		const next = convertField(
			{ id: "p", name: "P", secret_input: true, type: "text" },
			"text"
		);
		expect(next.secret_input).toBeUndefined();
		expect(convertField(next, "password").secret_input).toBe(true);
	});

	test("checkbox ↔ toggle switch", () => {
		const checkbox: FormField = { id: "c", name: "C", type: "checkbox" };
		const toggle = convertField(checkbox, "toggle_switch");
		expect(toggle.use_toggle_switch).toBe(true);
		expect(convertField(toggle, "checkbox").use_toggle_switch).toBeUndefined();
	});

	test("refuses an unrelated kind", () => {
		expect(() => convertField(dropdown, "date")).toThrow();
	});
});

describe("convertFieldInForm", () => {
	const dependent: FormField = {
		id: "hotel",
		logic: {
			actions: ["show-block"],
			conditions: {
				children: [
					{
						identifier: "city",
						value: {
							operator: "equals",
							property_meta: { id: "city", type: "select" },
							value: "Cork",
						},
					},
				],
				operatorIdentifier: "and",
			},
		},
		name: "Hotel",
		type: "text",
	};

	test("rewrites other fields' conditions to the new type's operators", () => {
		const settings = {
			...defaultFormSettings(),
			properties: [dropdown, dependent],
		};
		const next = convertFieldInForm(settings, "city", "multi_select");
		const hotel = next.properties[1] as FormField;
		const leaf = hotel.logic?.conditions;
		expect(leaf && "children" in leaf ? leaf.children[0] : null).toEqual({
			identifier: "city",
			value: {
				operator: "contains",
				property_meta: { id: "city", type: "multi_select" },
				value: "Cork",
			},
		});
		expect(
			conditionsMet(hotel.logic?.conditions ?? null, { city: ["Cork"] })
		).toBe(true);

		const back = convertFieldInForm(next, "city", "select");
		const backLeaf = (back.properties[1] as FormField).logic?.conditions;
		const backChild =
			backLeaf && "children" in backLeaf ? backLeaf.children[0] : undefined;
		expect(
			backChild && "value" in backChild ? backChild.value?.operator : null
		).toBe("equals");
	});

	test("an old single-choice condition still matches a list answer", () => {
		expect(
			conditionsMet(dependent.logic?.conditions ?? null, {
				city: ["Dublin", "Cork"],
			})
		).toBe(true);
	});
});

describe("single-option choice → checkbox", () => {
	const consent: FormField = {
		id: "privacy",
		name: "I accept the Privacy Policy",
		option_layout: "list",
		required: true,
		select: { options: [{ id: "Yes", name: "Yes" }] },
		type: "select",
		without_dropdown: true,
	};

	test("is offered only when the choice has exactly one typed-in option", () => {
		expect(ids(consent)).toEqual([
			"select",
			"multi_select",
			"checkbox",
			"toggle_switch",
		]);
		expect(ids(radio)).not.toContain("checkbox");
		expect(
			ids({
				...consent,
				options_source: {
					kind: "url",
				} as unknown as FormField["options_source"],
			})
		).not.toContain("checkbox");
	});

	test("drops the options and keeps label, id and required", () => {
		const next = convertField({ ...consent, prefill: "Yes" }, "checkbox");
		expect(next).toEqual({
			id: "privacy",
			name: "I accept the Privacy Policy",
			prefill: true,
			required: true,
			type: "checkbox",
		});
		expect(convertField(consent, "toggle_switch").use_toggle_switch).toBe(true);
	});

	test("earlier answers read as ticked", () => {
		const checkbox = convertField(consent, "checkbox");
		expect(formatFieldValue(checkbox, "Yes")).toBe("Yes");
		expect(formatFieldValue(checkbox, ["Yes"])).toBe("Yes");
		expect(formatFieldValue(checkbox, false)).toBe("No");
		expect(isCheckedAnswer("false")).toBe(false);
		expect(isCheckedAnswer([])).toBe(false);
	});

	test("conditions on it become checked / not checked", () => {
		const banner: FormField = {
			id: "banner",
			logic: {
				actions: ["show-block"],
				conditions: {
					identifier: "privacy",
					value: {
						operator: "does_not_equal",
						property_meta: { id: "privacy", type: "select" },
						value: "Yes",
					},
				},
			},
			name: "Banner",
			type: "nf-text",
		};
		const next = convertFieldInForm(
			{ ...defaultFormSettings(), properties: [consent, banner] },
			"privacy",
			"checkbox"
		);
		const conditions = (next.properties[1] as FormField).logic?.conditions;
		expect(
			conditions && "value" in conditions ? conditions.value?.operator : null
		).toBe("is_not_checked");
		expect(conditionsMet(conditions ?? null, { privacy: true })).toBe(false);
		expect(conditionsMet(conditions ?? null, { privacy: "Yes" })).toBe(false);
		expect(conditionsMet(conditions ?? null, { privacy: false })).toBe(true);
	});
});
