/**
 * Turning a submission's answers into SharePoint list column values. Pure:
 * no network, so every column type's rules are unit-tested on their own.
 */
import { resolveMentions } from "@StryveForms/forms/mentions";
import { displayValueToText } from "@StryveForms/forms/values";

import type { FormattedField } from "../integrations/payload";

/** The column kinds the SharePoint integration can write to. */
export type SharePointColumnType =
	| "boolean"
	| "choice"
	| "currency"
	| "dateTime"
	| "hyperlink"
	| "lookup"
	| "note"
	| "number"
	| "person"
	| "text";

export interface SharePointColumn {
	/** Choice options, for choice columns. */
	choices?: string[];
	/** Date-only columns get a time-zone-safe midday timestamp. */
	dateOnly?: boolean;
	displayName: string;
	/** Choice columns that accept values outside `choices` ("Can add values manually"). */
	fillIn?: boolean;
	/** Lookup target: the list and the column whose text is matched. */
	lookup?: { columnName: string; listId: string };
	/** Multi-select choice / lookup / person columns. */
	multiple?: boolean;
	/** Internal name, the key Microsoft Graph expects. */
	name: string;
	required: boolean;
	type: SharePointColumnType;
}

export const SYSTEM_SOURCES = [
	{ key: "submission_id", label: "Submission ID" },
	{ key: "submitted_at", label: "Submitted at" },
	{ key: "form_title", label: "Form title" },
	{ key: "edit_link", label: "Edit submission link" },
] as const;
export type SystemSourceKey = (typeof SYSTEM_SOURCES)[number]["key"];

export type MappingSource =
	| { id: string; kind: "field" }
	| { key: SystemSourceKey; kind: "system" }
	/** The same value on every item, e.g. a choice like "New Request". */
	| { kind: "text"; value: string }
	/** Text with "@" mentions of fields and variables, e.g. "{First Name} {Last Name}". */
	| { kind: "template"; value: string };

export interface ColumnMapping {
	/** Internal name of the SharePoint column. */
	column: string;
	source: MappingSource;
}

/** The SharePoint integration's saved `data`. */
export interface SharePointIntegrationData {
	/** Upload each answer's files as attachments on the new item. */
	attachFiles: boolean;
	/** PDF template rendered and attached to the item, if any. */
	attachPdfTemplateId: string | null;
	listId: string;
	listName: string;
	mappings: ColumnMapping[];
	siteId: string;
	siteName: string;
	siteUrl: string;
}

const str = (value: unknown) => (typeof value === "string" ? value : "");

function parseSource(raw: unknown): MappingSource | null {
	if (!raw || typeof raw !== "object") {
		return null;
	}
	const source = raw as Record<string, unknown>;
	if (source.kind === "field" && str(source.id)) {
		return { id: str(source.id), kind: "field" };
	}
	if (
		source.kind === "system" &&
		SYSTEM_SOURCES.some((s) => s.key === source.key)
	) {
		return { key: source.key as SystemSourceKey, kind: "system" };
	}
	if (
		(source.kind === "text" || source.kind === "template") &&
		typeof source.value === "string"
	) {
		return { kind: source.kind, value: source.value };
	}
	return null;
}

/** Reads an integration's saved data, dropping anything malformed. */
export function parseSharePointData(
	raw: Record<string, unknown>
): SharePointIntegrationData {
	const mappings: ColumnMapping[] = [];
	for (const item of Array.isArray(raw.mappings) ? raw.mappings : []) {
		const mapping = item as Record<string, unknown> | null;
		const source = parseSource(mapping?.source);
		if (mapping && str(mapping.column) && source) {
			mappings.push({ column: str(mapping.column), source });
		}
	}
	return {
		attachFiles: raw.attach_files !== false,
		attachPdfTemplateId: str(raw.attach_pdf_template_id) || null,
		listId: str(raw.list_id),
		listName: str(raw.list_name),
		mappings,
		siteId: str(raw.site_id),
		siteName: str(raw.site_name),
		siteUrl: str(raw.site_url),
	};
}

/** An answer (or system/fixed value) ready to be shaped for one column. */
export interface ResolvedValue {
	/** File links, when the answer is an upload. */
	fileUrls: string[];
	/** The stored answer, for numbers, dates and yes/no. */
	raw: unknown;
	/** Human-readable text: choices, names, formatted dates. */
	text: string;
	/** One entry per selected option, for multi-select answers. */
	values: string[];
}

export interface SourceContext {
	editLink: string | null;
	fields: FormattedField[];
	formTitle: string;
	/**
	 * What "@" mentions in a template resolve to: answers by field id, then
	 * computed and system variables (ids as in `SYSTEM_VARIABLES`).
	 */
	mentions: {
		computed: Record<string, unknown>;
		values: Record<string, unknown>;
	};
	submissionId: string;
	submittedAt: Date;
}

function fromText(text: string, raw: unknown = text): ResolvedValue {
	return { fileUrls: [], raw, text, values: text ? [text] : [] };
}

export function resolveSource(
	source: MappingSource,
	context: SourceContext
): ResolvedValue {
	if (source.kind === "text") {
		return fromText(source.value);
	}
	if (source.kind === "template") {
		return fromText(
			resolveMentions(source.value, context.mentions.values, {
				computed: context.mentions.computed,
				mode: "text",
			}).trim()
		);
	}
	if (source.kind === "system") {
		switch (source.key) {
			case "submission_id":
				return fromText(context.submissionId);
			case "submitted_at":
				return fromText(
					context.submittedAt.toISOString(),
					context.submittedAt.toISOString()
				);
			case "form_title":
				return fromText(context.formTitle);
			default:
				return fromText(context.editLink ?? "");
		}
	}
	const field = context.fields.find((f) => f.id === source.id);
	if (!field) {
		return fromText("", null);
	}
	const { display } = field;
	const fileUrls =
		Array.isArray(display) && display.some((d) => typeof d !== "string")
			? (display as { url: string }[]).map((d) => d.url)
			: [];
	let values: string[] = [];
	if (Array.isArray(display)) {
		values = display.map((d) => (typeof d === "string" ? d : d.url));
	} else if (display) {
		values = [display];
	}
	return {
		fileUrls,
		raw: field.raw,
		text: displayValueToText(display),
		values,
	};
}

/** What to do with one column, once its value is shaped. */
export type ColumnWrite =
	/** Sent as-is in the Graph `fields` body. */
	| { kind: "field"; value: unknown }
	/** Looked up in the target list (by text, or used directly when numeric). */
	| { kind: "lookup"; values: string[] }
	/** Resolved to SharePoint user ids from email addresses. */
	| { emails: string[]; kind: "person" }
	/** Graph can't write link columns; set through SharePoint after creating the item. */
	| { description: string; kind: "hyperlink"; url: string }
	| { kind: "skip"; reason?: string };

const SINGLE_LINE_MAX = 255;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const EMAIL_SPLIT = /[\s,;<>]+/;
const URL_START = /^https?:\/\//i;

function toNumber(value: ResolvedValue): number | null {
	const candidate =
		typeof value.raw === "number" ? value.raw : Number(value.text.trim());
	return value.text.trim() !== "" && Number.isFinite(candidate)
		? candidate
		: null;
}

function toBoolean(value: ResolvedValue): boolean {
	if (typeof value.raw === "boolean") {
		return value.raw;
	}
	return ["1", "true", "yes", "y", "on"].includes(
		value.text.trim().toLowerCase()
	);
}

/**
 * ISO timestamp for a date column. Date-only columns get 12:00 UTC so the
 * day stays the same in every site time zone from UTC-11 to UTC+11.
 */
function toDate(value: ResolvedValue, dateOnly: boolean): string | null {
	const first = Array.isArray(value.raw) ? value.raw[0] : value.raw;
	const date = new Date(
		typeof first === "string" || typeof first === "number" ? first : value.text
	);
	if (Number.isNaN(date.getTime())) {
		return null;
	}
	if (dateOnly) {
		return `${date.toISOString().slice(0, 10)}T12:00:00Z`;
	}
	return date.toISOString();
}

/**
 * Choice values spelled the way the column spells them ("yes" → "Yes").
 * Values that aren't choices are dropped unless the column accepts
 * fill-in values, so one unexpected answer can't make SharePoint reject
 * the whole item.
 */
function choiceWrite(
	column: SharePointColumn,
	value: ResolvedValue
): ColumnWrite {
	const choices = column.choices ?? [];
	const canonical = new Map(choices.map((c) => [c.trim().toLowerCase(), c]));
	const answers = (value.values.length > 0 ? value.values : [value.text])
		.map((v) => v.trim())
		.filter(Boolean);
	const matched: string[] = [];
	const unknown: string[] = [];
	for (const answer of answers) {
		const choice = canonical.get(answer.toLowerCase());
		if (choice) {
			matched.push(choice);
		} else if (column.fillIn || choices.length === 0) {
			matched.push(answer);
		} else {
			unknown.push(answer);
		}
	}
	const kept = column.multiple ? matched : matched.slice(0, 1);
	if (kept.length === 0) {
		return {
			kind: "skip",
			reason: `"${unknown.join(", ")}" is not one of ${column.displayName}'s choices`,
		};
	}
	return { kind: "field", value: column.multiple ? kept : kept[0] };
}

/** Shapes one resolved value for one column. Empty answers are skipped. */
export function columnWrite(
	column: SharePointColumn,
	value: ResolvedValue
): ColumnWrite {
	if (value.text.trim() === "" && value.values.length === 0) {
		return { kind: "skip" };
	}
	switch (column.type) {
		case "text":
			return {
				kind: "field",
				value: value.text.slice(0, SINGLE_LINE_MAX),
			};
		case "note":
			return { kind: "field", value: value.text };
		case "number":
		case "currency": {
			const number = toNumber(value);
			return number === null
				? { kind: "skip", reason: `"${value.text}" is not a number` }
				: { kind: "field", value: number };
		}
		case "boolean":
			return { kind: "field", value: toBoolean(value) };
		case "dateTime": {
			const date = toDate(value, Boolean(column.dateOnly));
			return date === null
				? { kind: "skip", reason: `"${value.text}" is not a date` }
				: { kind: "field", value: date };
		}
		case "choice":
			return choiceWrite(column, value);
		case "lookup": {
			const values = column.multiple ? value.values : value.values.slice(0, 1);
			return { kind: "lookup", values };
		}
		case "person": {
			const emails = value.text
				.split(EMAIL_SPLIT)
				.filter((part) => EMAIL.test(part));
			if (emails.length === 0) {
				return { kind: "skip", reason: `"${value.text}" is not an email` };
			}
			return {
				emails: column.multiple ? emails : emails.slice(0, 1),
				kind: "person",
			};
		}
		case "hyperlink": {
			const url = value.fileUrls[0] ?? value.text.trim();
			return URL_START.test(url)
				? { description: url.slice(0, SINGLE_LINE_MAX), kind: "hyperlink", url }
				: { kind: "skip", reason: `"${value.text}" is not a link` };
		}
		default:
			return { kind: "skip" };
	}
}

/** Lowercase letters and digits only, for matching a field label to a column name. */
function looseName(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const CREATED_COLUMN = /created|creation|submitted|submission|received/;

/**
 * Suggests a mapping: each column gets the form field with the same name, if
 * any. A date column named like "Created" or "Submission date" gets the
 * submission's date when no field has its name.
 */
export function suggestMappings(
	columns: Pick<SharePointColumn, "displayName" | "name" | "type">[],
	fields: { id: string; name: string }[]
): ColumnMapping[] {
	const byName = new Map(fields.map((f) => [looseName(f.name), f.id]));
	const mappings: ColumnMapping[] = [];
	for (const column of columns) {
		const id =
			byName.get(looseName(column.displayName)) ??
			byName.get(looseName(column.name));
		if (id) {
			mappings.push({ column: column.name, source: { id, kind: "field" } });
		} else if (
			column.type === "dateTime" &&
			CREATED_COLUMN.test(looseName(column.displayName))
		) {
			mappings.push({
				column: column.name,
				source: { key: "submitted_at", kind: "system" },
			});
		}
	}
	return mappings;
}

const INVALID_FILE_CHARS = /["*:<>?/\\|#%~&{}]+/g;

/** A SharePoint-safe attachment name, unique within `taken`. */
export function attachmentName(name: string, taken: Set<string>): string {
	const cleaned = name.replace(INVALID_FILE_CHARS, "_").trim() || "file";
	const dot = cleaned.lastIndexOf(".");
	const base = dot > 0 ? cleaned.slice(0, dot) : cleaned;
	const ext = dot > 0 ? cleaned.slice(dot) : "";
	let candidate = cleaned;
	for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) {
		candidate = `${base} (${n})${ext}`;
	}
	taken.add(candidate.toLowerCase());
	return candidate;
}
