import { mentionHtml } from "@StryveForms/forms/mentions";
import { describe, expect, test } from "bun:test";

import type { FormattedField } from "../integrations/payload";
import { toSharePointColumn } from "./sharepoint";
import {
	attachmentName,
	columnWrite,
	parseSharePointData,
	type ResolvedValue,
	resolveSource,
	type SharePointColumn,
	suggestMappings,
} from "./values";

const text = (value: string, raw: unknown = value): ResolvedValue => ({
	fileUrls: [],
	raw,
	text: value,
	values: value ? [value] : [],
});

const column = (
	type: SharePointColumn["type"],
	extra: Partial<SharePointColumn> = {}
): SharePointColumn => ({
	displayName: "Column",
	name: "Column",
	required: false,
	type,
	...extra,
});

describe("columnWrite", () => {
	test("skips empty answers instead of clearing the column", () => {
		expect(columnWrite(column("text"), text(""))).toEqual({ kind: "skip" });
	});

	test("cuts single-line text to SharePoint's 255 characters", () => {
		const write = columnWrite(column("text"), text("x".repeat(300)));
		expect(write).toEqual({ kind: "field", value: "x".repeat(255) });
	});

	test("keeps multi-line text whole", () => {
		const long = "line\n".repeat(100);
		expect(columnWrite(column("note"), text(long))).toEqual({
			kind: "field",
			value: long,
		});
	});

	test("numbers parse, and a non-number is skipped with a reason", () => {
		expect(columnWrite(column("number"), text("42.5"))).toEqual({
			kind: "field",
			value: 42.5,
		});
		const bad = columnWrite(column("number"), text("lots"));
		expect(bad.kind).toBe("skip");
	});

	test("yes/no accepts booleans and common words", () => {
		expect(columnWrite(column("boolean"), text("Yes", true))).toEqual({
			kind: "field",
			value: true,
		});
		expect(columnWrite(column("boolean"), text("No", false))).toEqual({
			kind: "field",
			value: false,
		});
		expect(columnWrite(column("boolean"), text("yes"))).toEqual({
			kind: "field",
			value: true,
		});
	});

	test("date-only columns get midday UTC so the day survives site time zones", () => {
		const write = columnWrite(
			column("dateTime", { dateOnly: true }),
			text("12/03/2026", "2026-03-12T23:30:00.000Z")
		);
		expect(write).toEqual({ kind: "field", value: "2026-03-12T12:00:00Z" });
	});

	test("date and time columns keep the full timestamp", () => {
		const write = columnWrite(
			column("dateTime"),
			text("12/03/2026 09:15", "2026-03-12T09:15:00.000Z")
		);
		expect(write).toEqual({ kind: "field", value: "2026-03-12T09:15:00.000Z" });
	});

	test("multi-choice sends every selected option", () => {
		const write = columnWrite(column("choice", { multiple: true }), {
			fileUrls: [],
			raw: ["Leak", "Heating"],
			text: "Leak, Heating",
			values: ["Leak", "Heating"],
		});
		expect(write).toEqual({ kind: "field", value: ["Leak", "Heating"] });
	});

	test("single lookups keep only the first value", () => {
		const write = columnWrite(
			column("lookup", { lookup: { columnName: "Title", listId: "x" } }),
			{ fileUrls: [], raw: [], text: "A, B", values: ["A", "B"] }
		);
		expect(write).toEqual({ kind: "lookup", values: ["A"] });
	});

	test("person columns pick out email addresses, even with a name around them", () => {
		expect(
			columnWrite(column("person"), text("Niamh <niamh@eazycity.com>; x"))
		).toEqual({ emails: ["niamh@eazycity.com"], kind: "person" });
		expect(columnWrite(column("person"), text("not an email")).kind).toBe(
			"skip"
		);
	});

	test("link columns prefer an uploaded file's link", () => {
		const write = columnWrite(column("hyperlink"), {
			fileUrls: ["https://forms.example.com/api/files/f/photo.jpg?sig=1"],
			raw: ["photo.jpg"],
			text: "https://forms.example.com/api/files/f/photo.jpg?sig=1",
			values: [],
		});
		expect(write.kind).toBe("hyperlink");
	});
});

describe("resolveSource", () => {
	const fields: FormattedField[] = [
		{
			display: "Ada",
			hidden: false,
			id: "name",
			name: "Name",
			raw: "Ada",
			type: "text",
		},
		{
			display: [{ name: "a.jpg", url: "https://x/a.jpg" }],
			hidden: false,
			id: "photo",
			name: "Photo",
			raw: ["a_uuid.jpg"],
			type: "files",
		},
	];
	const context = {
		editLink: null,
		fields,
		formTitle: "Maintenance",
		mentions: {
			computed: { "sf:form_title": "Maintenance" },
			values: { last: "Lovelace", name: "Ada" },
		},
		submissionId: "sub_1",
		submittedAt: new Date("2026-03-12T09:00:00Z"),
	};

	test("reads a field's display text and raw answer", () => {
		expect(resolveSource({ id: "name", kind: "field" }, context)).toMatchObject(
			{
				raw: "Ada",
				text: "Ada",
			}
		);
	});

	test("file answers expose their links", () => {
		expect(
			resolveSource({ id: "photo", kind: "field" }, context).fileUrls
		).toEqual(["https://x/a.jpg"]);
	});

	test("system values and fixed text", () => {
		expect(
			resolveSource({ key: "submission_id", kind: "system" }, context).text
		).toBe("sub_1");
		expect(
			resolveSource({ kind: "text", value: "Web form" }, context).text
		).toBe("Web form");
	});

	test("templates combine answers, variables and text", () => {
		const value = [
			"<p>",
			mentionHtml({ id: "name", name: "First Name" }),
			" ",
			mentionHtml({ id: "last", name: "Last Name" }),
			" &amp; co, ",
			mentionHtml({ id: "sf:form_title", name: "Form title" }),
			"</p>",
		].join("");
		expect(resolveSource({ kind: "template", value }, context).text).toBe(
			"Ada Lovelace & co, Maintenance"
		);
	});

	test("a template whose mentions are all empty resolves to nothing", () => {
		const value = `<p>${mentionHtml({ id: "missing", name: "Missing" })}</p>`;
		expect(resolveSource({ kind: "template", value }, context)).toMatchObject({
			text: "",
			values: [],
		});
	});
});

describe("choice columns", () => {
	const status = column("choice", {
		choices: ["New Request", "Done"],
		displayName: "Status",
	});

	test("answers take the column's spelling", () => {
		expect(columnWrite(status, text("new request"))).toEqual({
			kind: "field",
			value: "New Request",
		});
	});

	test("an answer that isn't a choice is left empty with a reason", () => {
		const write = columnWrite(status, text("Maybe"));
		expect(write).toEqual({
			kind: "skip",
			reason: `"Maybe" is not one of Status's choices`,
		});
	});

	test("columns that allow fill-in values keep any answer", () => {
		expect(columnWrite({ ...status, fillIn: true }, text("Maybe"))).toEqual({
			kind: "field",
			value: "Maybe",
		});
	});

	test("multi-choice keeps the known options and drops the rest", () => {
		const write = columnWrite(
			column("choice", { choices: ["Leak", "Heating"], multiple: true }),
			{
				fileUrls: [],
				raw: [],
				text: "Leak, Other",
				values: ["leak", "Other"],
			}
		);
		expect(write).toEqual({ kind: "field", value: ["Leak"] });
	});
});

describe("parseSharePointData", () => {
	test("keeps valid mappings, drops malformed ones, and attaches files by default", () => {
		const data = parseSharePointData({
			list_id: "l",
			mappings: [
				{ column: "Title", source: { id: "name", kind: "field" } },
				{ column: "", source: { id: "x", kind: "field" } },
				{ column: "Status", source: { key: "nope", kind: "system" } },
				{ column: "Channel", source: { kind: "text", value: "Web" } },
				{ column: "Name", source: { kind: "template", value: "<p>x</p>" } },
			],
			site_id: "s",
		});
		expect(data.mappings.map((m) => m.column)).toEqual([
			"Title",
			"Channel",
			"Name",
		]);
		expect(data.attachFiles).toBe(true);
	});
});

describe("suggestMappings", () => {
	test("matches column names to field labels loosely", () => {
		expect(
			suggestMappings(
				[
					{ displayName: "Full Name", name: "FullName", type: "text" },
					{ displayName: "E-mail", name: "Email0", type: "text" },
					{ displayName: "Notes", name: "Notes", type: "note" },
				],
				[
					{ id: "f1", name: "Full name" },
					{ id: "f2", name: "Email" },
				]
			)
		).toEqual([
			{ column: "FullName", source: { id: "f1", kind: "field" } },
			{ column: "Email0", source: { id: "f2", kind: "field" } },
		]);
	});

	test("a creation date column gets the submission date", () => {
		expect(
			suggestMappings(
				[
					{ displayName: "Creation Date", name: "field_0", type: "dateTime" },
					{ displayName: "Due date", name: "Due", type: "dateTime" },
				],
				[]
			)
		).toEqual([
			{ column: "field_0", source: { key: "submitted_at", kind: "system" } },
		]);
	});
});

describe("attachmentName", () => {
	test("removes characters SharePoint rejects and keeps names unique", () => {
		const taken = new Set<string>();
		expect(attachmentName("photo#1.jpg", taken)).toBe("photo_1.jpg");
		expect(attachmentName("photo#1.jpg", taken)).toBe("photo_1 (2).jpg");
		expect(attachmentName("PHOTO_1.JPG", taken)).toBe("PHOTO_1 (3).JPG");
	});
});

describe("toSharePointColumn", () => {
	test("skips read-only, hidden and system columns", () => {
		expect(
			toSharePointColumn({
				displayName: "ID",
				name: "ID",
				readOnly: true,
				number: {},
			})
		).toBeNull();
		expect(
			toSharePointColumn({
				displayName: "Content Type",
				name: "ContentType",
				text: {},
			})
		).toBeNull();
	});

	test("reads lookups, multi-choice and date-only columns", () => {
		expect(
			toSharePointColumn({
				displayName: "Property",
				lookup: {
					allowMultipleValues: false,
					columnName: "Title",
					listId: "6f1c2a3b-0000-4000-8000-000000000001",
				},
				name: "Property",
			})
		).toMatchObject({
			lookup: { columnName: "Title" },
			multiple: false,
			type: "lookup",
		});
		expect(
			toSharePointColumn({
				choice: { choices: ["A", "B"], displayAs: "checkBoxes" },
				displayName: "Issues",
				name: "Issues",
			})
		).toMatchObject({ multiple: true, type: "choice" });
		expect(
			toSharePointColumn({
				dateTime: { format: "dateOnly" },
				displayName: "Visit",
				name: "Visit",
			})
		).toMatchObject({ dateOnly: true, type: "dateTime" });
	});
});
