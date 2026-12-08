/**
 * How form fields fit SharePoint columns: which fields suit a column's type,
 * and what will happen to the answers of the field a column is mapped to.
 * Mirrors the delivery rules in packages/api/src/services/microsoft/values.ts.
 */
import { blockForField } from "@StryveForms/forms/blocks";
import { type FormField, fieldOptions } from "@StryveForms/forms/types";

export interface Column {
	choices?: string[];
	dateOnly?: boolean;
	displayName: string;
	fillIn?: boolean;
	lookup?: { columnName: string; listId: string };
	multiple?: boolean;
	name: string;
	required: boolean;
	type: string;
}

/** Kept in sync with SYSTEM_SOURCES in packages/api/src/services/microsoft/values.ts. */
export const SYSTEM_SOURCES = [
	{ key: "submission_id", label: "Submission ID", suits: ["text", "note"] },
	{ key: "submitted_at", label: "Submitted at", suits: ["dateTime"] },
	{ key: "form_title", label: "Form title", suits: ["text", "note"] },
	{
		key: "edit_link",
		label: "Edit submission link",
		suits: ["hyperlink", "note"],
	},
] as const;

export const TYPE_LABELS: Record<string, string> = {
	boolean: "Yes/No",
	choice: "Choice",
	currency: "Currency",
	dateTime: "Date",
	hyperlink: "Link",
	lookup: "Lookup",
	note: "Multiple lines",
	number: "Number",
	person: "Person",
	text: "Text",
};

const TEXT_LIKE = [
	"text",
	"email",
	"phone_number",
	"url",
	"barcode",
	"select",
	"number",
	"date",
];

/** Form field types whose answers fit each column type without surprises. */
const SUITED: Record<string, string[]> = {
	boolean: ["checkbox"],
	choice: ["select", "multi_select"],
	currency: ["number", "slider", "payment"],
	dateTime: ["date"],
	hyperlink: ["url", "files", "signature"],
	lookup: ["select", "multi_select", "text"],
	note: [...TEXT_LIKE, "rich_text", "multi_select", "matrix", "checkbox"],
	number: ["number", "rating", "scale", "slider"],
	person: ["email"],
	text: TEXT_LIKE,
};

/** The kind of field, as the form editor names it ("Dropdown", "Single choice"…). */
export function fieldKind(field: FormField): string {
	return blockForField(field)?.title ?? field.type;
}

export function suitsColumn(column: Column, field: FormField): boolean {
	return (SUITED[column.type] ?? []).includes(field.type);
}

/** Choice and yes/no columns take one of a few values; others take free text. */
export function hasFixedValues(column: Column): boolean {
	return column.type === "choice" || column.type === "boolean";
}

export function fixedValues(column: Column): string[] {
	return column.type === "boolean" ? ["Yes", "No"] : (column.choices ?? []);
}

export interface MappingCheck {
	message: string;
	tone: "ok" | "warn";
}

const list = (values: string[], max = 4) =>
	values.length > max
		? `${values.slice(0, max).join(", ")} and ${values.length - max} more`
		: values.join(", ");

function choiceCheck(column: Column, field: FormField): MappingCheck | null {
	const choices = column.choices ?? [];
	const options = fieldOptions(field).map((o) => o.name);
	const isOptionField =
		field.type === "select" || field.type === "multi_select";
	if (!isOptionField) {
		if (column.fillIn) {
			return null;
		}
		return {
			message: `Answers must be one of: ${list(choices, 6)}. Anything else is left empty.`,
			tone: "warn",
		};
	}
	if (field.type === "multi_select" && !column.multiple) {
		return {
			message:
				"This column takes one choice: only the first selected option is kept.",
			tone: "warn",
		};
	}
	if (column.fillIn) {
		return {
			message: "The column accepts values outside its choices.",
			tone: "ok",
		};
	}
	const known = new Set(choices.map((c) => c.trim().toLowerCase()));
	const missing = options.filter((o) => !known.has(o.trim().toLowerCase()));
	if (missing.length === 0) {
		return {
			message: `All ${options.length} options match the column's choices.`,
			tone: "ok",
		};
	}
	return {
		message: `Not choices in SharePoint: ${list(missing)}. Those answers are left empty; add them to the column or rename the options.`,
		tone: "warn",
	};
}

/** What will happen to a field's answers in this column, when it isn't obvious. */
export function fieldCheck(
	column: Column,
	field: FormField
): MappingCheck | null {
	const kind = fieldKind(field);
	switch (column.type) {
		case "choice":
			return choiceCheck(column, field);
		case "dateTime":
			return field.type === "date"
				? null
				: {
						message: `${kind} isn't a date field: answers that aren't dates are left empty.`,
						tone: "warn",
					};
		case "number":
		case "currency":
			return suitsColumn(column, field)
				? null
				: {
						message: `${kind} isn't a number field: answers that aren't numbers are left empty.`,
						tone: "warn",
					};
		case "person":
			return field.type === "email"
				? null
				: {
						message:
							"Needs an email address of someone in your organisation; other answers are left empty.",
						tone: "warn",
					};
		case "boolean":
			return field.type === "checkbox"
				? null
				: {
						message: `"Yes", "true" or "1" become Yes; anything else becomes No.`,
						tone: "warn",
					};
		case "lookup": {
			const target = column.lookup?.columnName ?? "Title";
			return {
				message: `Each answer must match a "${target}" in the linked list (or be an item ID); no match leaves it empty.`,
				tone: field.type === "text" ? "warn" : "ok",
			};
		}
		case "text":
			if (field.type === "files" || field.type === "signature") {
				return {
					message:
						"File links expire after 7 days: attach the files to the item instead.",
					tone: "warn",
				};
			}
			if (field.type === "rich_text" || field.multi_lines) {
				return {
					message:
						"Single line of text: answers longer than 255 characters are cut.",
					tone: "warn",
				};
			}
			return null;
		default:
			return null;
	}
}
