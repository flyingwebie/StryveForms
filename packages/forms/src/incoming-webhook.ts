/**
 * Turning a lead sent by another tool (Meta Lead Ads, Zapier, Make, a CRM,
 * a website…) into a submission. The sender's payload is flattened into
 * plain keys (`lead.email`, `phone`), then each form field takes the key the
 * owner mapped to it, or, when nothing is mapped, the key that matches the
 * field's name. Owners think in field names ("Email"), never in field ids.
 */
import { isInputType } from "./blocks";
import type { FormField } from "./types";

/** `field id → payload key`. An empty string means "leave this field empty". */
export type IncomingMapping = Record<string, string>;

const MAX_DEPTH = 6;
const MAX_KEYS = 500;
const NOT_KEY_CHARS = /[^\p{L}\p{N}]+/gu;
const TRUE_WORDS = new Set(["1", "true", "yes", "y", "on", "checked"]);
const FALSE_WORDS = new Set(["0", "false", "no", "n", "off", ""]);
const LIST_SEPARATOR = /\s*[,;|]\s*/;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** "First Name", "first_name" and "firstName" all become "firstname". */
export function normalizeKey(key: string): string {
	return key.toLowerCase().replace(NOT_KEY_CHARS, "");
}

/**
 * The name and value of a `{ name, value }`-style entry, the shape many lead
 * tools use for their answers: Meta (`field_data: [{ name, values }]`),
 * Google Ads (`user_column_data: [{ column_id, string_value }]`), Typeform…
 */
function namedEntry(item: unknown): [string, unknown] | null {
	if (!isRecord(item)) {
		return null;
	}
	const name = [
		item.name,
		item.key,
		item.column_name,
		item.column_id,
		item.label,
	].find((v) => typeof v === "string" && v.length > 0) as string | undefined;
	if (!name) {
		return null;
	}
	for (const key of ["values", "value", "string_value", "answer"]) {
		if (key in item) {
			const value = item[key];
			return [
				name,
				Array.isArray(value) && value.length === 1 ? value[0] : value,
			];
		}
	}
	return null;
}

class Flattener {
	readonly out: Record<string, unknown> = {};

	visit(value: unknown, path: string, depth: number) {
		if (Object.keys(this.out).length >= MAX_KEYS) {
			return;
		}
		if (Array.isArray(value)) {
			this.visitList(value, path, depth);
		} else if (isRecord(value)) {
			this.visitObject(value, path, depth);
		} else if (path) {
			this.out[path] = value;
		}
	}

	private visitObject(
		value: Record<string, unknown>,
		path: string,
		depth: number
	) {
		if (depth >= MAX_DEPTH) {
			return;
		}
		for (const [key, child] of Object.entries(value)) {
			this.visit(child, path ? `${path}.${key}` : key, depth + 1);
		}
	}

	private visitList(value: unknown[], path: string, depth: number) {
		const entries = value.map(namedEntry);
		if (entries.length > 0 && entries.every(Boolean)) {
			for (const [name, answer] of entries as [string, unknown][]) {
				if (!(name in this.out)) {
					this.out[name] = answer;
				}
			}
			return;
		}
		const scalars = value.every(
			(item) => !(isRecord(item) || Array.isArray(item))
		);
		if (scalars) {
			if (path) {
				this.out[path] = value;
			}
			return;
		}
		if (depth < MAX_DEPTH) {
			for (const [index, item] of value.entries()) {
				this.visit(item, path ? `${path}.${index}` : String(index), depth + 1);
			}
		}
	}
}

/**
 * Every value in the payload under a dotted key: `{ lead: { email } }` gives
 * `lead.email`. Lists of `{ name, value }` entries are also listed by name, so
 * Meta's `field_data` answers show up as `email`, `full_name`…
 */
export function flattenPayload(payload: unknown): Record<string, unknown> {
	const flattener = new Flattener();
	flattener.visit(payload, "", 0);
	return flattener.out;
}

/** The form fields a payload can fill: inputs other than files, signatures and payments. */
export function mappableFields(fields: FormField[]): FormField[] {
	return fields.filter(
		(field) =>
			isInputType(field.type) &&
			!["files", "signature", "payment"].includes(field.type)
	);
}

/** The payload key whose name matches the field's name or id, if any. */
export function autoMatchKey(
	field: FormField,
	keys: string[]
): string | undefined {
	const wanted = new Set([normalizeKey(field.name), normalizeKey(field.id)]);
	wanted.delete("");
	return (
		keys.find((key) => wanted.has(normalizeKey(key))) ??
		keys.find((key) => wanted.has(normalizeKey(key.split(".").at(-1) ?? "")))
	);
}

function asText(value: unknown): string {
	if (Array.isArray(value)) {
		return value.map(asText).join(", ");
	}
	if (isRecord(value)) {
		return JSON.stringify(value);
	}
	return value === null || value === undefined ? "" : String(value);
}

/** Converts a sent value into what the field stores. */
export function coerceValue(field: FormField, value: unknown): unknown {
	if (value === null || value === undefined) {
		return;
	}
	switch (field.type) {
		case "checkbox": {
			const word = asText(value).trim().toLowerCase();
			if (TRUE_WORDS.has(word)) {
				return true;
			}
			return FALSE_WORDS.has(word) ? false : value;
		}
		case "multi_select":
			if (Array.isArray(value)) {
				return value.map(asText);
			}
			return asText(value).split(LIST_SEPARATOR).filter(Boolean);
		case "number":
		case "rating":
		case "scale":
		case "slider": {
			const n = Number(asText(value).trim());
			return asText(value).trim() !== "" && Number.isFinite(n) ? n : value;
		}
		case "matrix":
			return value;
		default:
			return asText(value);
	}
}

export interface MappedLead {
	/** Answers by field id, ready for validation. */
	data: Record<string, unknown>;
	/** Which payload key filled each field, by field id. */
	sources: Record<string, string>;
	/** Payload keys no field used. */
	unusedKeys: string[];
}

/** Applies the owner's mapping (falling back to matching names) to a payload. */
export function mapIncomingPayload(
	fields: FormField[],
	payload: unknown,
	mapping: IncomingMapping
): MappedLead {
	const flat = flattenPayload(payload);
	const keys = Object.keys(flat);
	const data: Record<string, unknown> = {};
	const sources: Record<string, string> = {};
	for (const field of mappableFields(fields)) {
		const chosen =
			field.id in mapping ? mapping[field.id] : autoMatchKey(field, keys);
		if (!(chosen && chosen in flat)) {
			continue;
		}
		const value = coerceValue(field, flat[chosen]);
		if (value !== undefined && value !== "") {
			data[field.id] = value;
			sources[field.id] = chosen;
		}
	}
	const used = new Set(Object.values(sources));
	return {
		data,
		sources,
		unusedKeys: keys.filter((key) => !used.has(key)),
	};
}
