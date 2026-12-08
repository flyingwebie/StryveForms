import type { FormField } from "@StryveForms/forms/types";
import { describe, expect, test } from "bun:test";

import {
	type Column,
	fieldCheck,
	fieldKind,
	suitsColumn,
} from "./sharepoint-mapping";

const column = (type: string, extra: Partial<Column> = {}): Column => ({
	displayName: "Column",
	name: "Column",
	required: false,
	type,
	...extra,
});

const radio: FormField = {
	id: "share",
	name: "Share photos?",
	select: {
		options: [
			{ id: "Yes", name: "Yes" },
			{ id: "No", name: "No" },
		],
	},
	type: "select",
	without_dropdown: true,
} as FormField;

describe("fieldKind", () => {
	test("names variants the way the editor does", () => {
		expect(fieldKind(radio)).toBe("Single choice");
		expect(fieldKind({ id: "d", name: "D", type: "date" } as FormField)).toBe(
			"Date"
		);
	});
});

describe("suitsColumn", () => {
	test("date columns suit date fields only", () => {
		const date = { id: "d", name: "When", type: "date" } as FormField;
		const text = { id: "t", name: "Name", type: "text" } as FormField;
		expect(suitsColumn(column("dateTime"), date)).toBe(true);
		expect(suitsColumn(column("dateTime"), text)).toBe(false);
	});

	test("choice columns suit dropdowns, single and multiple choice", () => {
		expect(suitsColumn(column("choice"), radio)).toBe(true);
	});
});

describe("fieldCheck", () => {
	test("options that match the column's choices are confirmed", () => {
		const check = fieldCheck(
			column("choice", { choices: ["yes", "No"] }),
			radio
		);
		expect(check?.tone).toBe("ok");
	});

	test("options missing from the column's choices are named", () => {
		const check = fieldCheck(column("choice", { choices: ["Yes"] }), radio);
		expect(check).toEqual({
			message:
				"Not choices in SharePoint: No. Those answers are left empty; add them to the column or rename the options.",
			tone: "warn",
		});
	});

	test("a multiple-choice field in a single choice column keeps the first option", () => {
		const multi = {
			id: "m",
			multi_select: { options: [{ id: "A", name: "A" }] },
			name: "Issues",
			type: "multi_select",
		} as FormField;
		const check = fieldCheck(column("choice", { choices: ["A"] }), multi);
		expect(check?.tone).toBe("warn");
	});

	test("non-date fields in a date column warn", () => {
		const text = { id: "t", name: "Name", type: "text" } as FormField;
		expect(fieldCheck(column("dateTime"), text)?.tone).toBe("warn");
	});
});
