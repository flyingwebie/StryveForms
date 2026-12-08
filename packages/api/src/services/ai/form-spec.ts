/**
 * Converts the simplified field spec the AI agent writes (from a plain
 * English request) into real `FormField[]` objects, using the same block
 * catalogue and defaults the form editor uses
 * (packages/forms/src/blocks.ts). Keeping this as a pure, testable function
 * is what lets `create_form` and `update_form_fields` stay small.
 */
import { getBlock } from "@StryveForms/forms/blocks";
import type { FormField, SelectOption } from "@StryveForms/forms/types";
import { z } from "zod";

import { newId } from "../../lib/ids";

const MAX_FIELDS = 100;
const MAX_OPTIONS = 50;

export const fieldWidthSchema = z.enum([
	"full",
	"1/2",
	"1/3",
	"2/3",
	"1/4",
	"3/4",
]);

/** What the AI agent can specify for one field; everything else keeps the block's default. */
export const fieldSpecSchema = z.object({
	/** Catalogue id, e.g. "text", "email", "select", "radio", "multi_select", "nf-page-break". */
	blockId: z.string().min(1).max(50),
	help: z.string().max(500).optional(),
	/**
	 * An existing field's id (from get_form). On update_form_fields the field
	 * keeps that id, its answers and every setting the spec doesn't name.
	 * Ignored by create_form.
	 */
	id: z.string().min(1).max(100).optional(),
	name: z.string().min(1).max(200),
	/** Choices for select / radio / multi_select fields. */
	options: z.array(z.string().min(1).max(200)).max(MAX_OPTIONS).optional(),
	placeholder: z.string().max(200).optional(),
	required: z.boolean().optional(),
	width: fieldWidthSchema.optional(),
});
export type FieldSpec = z.infer<typeof fieldSpecSchema>;

export const formSpecSchema = z.object({
	fields: z.array(fieldSpecSchema).min(1).max(MAX_FIELDS),
	title: z.string().min(1).max(255),
});
export type FormSpec = z.infer<typeof formSpecSchema>;

export class InvalidBlockError extends Error {
	constructor(blockId: string) {
		super(
			`Unknown field type "${blockId}". Call list_forms or get_form first, or use a supported block id (text, rich_text, email, phone_number, url, number, date, select, radio, multi_select, checkbox, toggle_switch, rating, scale, slider, matrix, files, signature, nf-page-break, nf-divider, nf-text).`
		);
	}
}

function toOptions(values: string[]): { options: SelectOption[] } {
	return { options: values.map((name) => ({ id: name, name })) };
}

/** Builds one `FormField` from a spec, seeded with the catalogue block's defaults. */
export function buildField(spec: FieldSpec): FormField {
	const block = getBlock(spec.blockId);
	if (!block) {
		throw new InvalidBlockError(spec.blockId);
	}
	const field: FormField = {
		id: newId(),
		name: spec.name,
		type: block.type,
		...(structuredClone(block.defaultValues) as Record<string, unknown>),
	};
	if (spec.required !== undefined) {
		field.required = spec.required;
	}
	if (spec.width) {
		field.width = spec.width;
	}
	if (spec.help) {
		field.help = spec.help;
	}
	if (spec.placeholder) {
		field.placeholder = spec.placeholder;
	}
	if (block.isInput && spec.options && spec.options.length > 0) {
		if (block.id === "multi_select") {
			field.multi_select = toOptions(spec.options);
		} else if (block.id === "select" || block.id === "radio") {
			field.select = toOptions(spec.options);
		}
	}
	return field;
}

/** Builds a full field list from an AI-authored spec, in order. */
export function buildFields(specs: readonly FieldSpec[]): FormField[] {
	return specs.map(buildField);
}

/** Single-line text blocks whose answers are plain strings, so one can become another. */
const TEXT_FAMILY = new Set(["text", "email", "url", "phone_number"]);

export class FieldTypeChangeError extends Error {
	constructor(field: FormField, blockId: string) {
		super(
			`Field "${field.name}" (${field.id}) is a "${field.type}" field and can't become "${blockId}" here. Only text, email, url and phone_number can be switched into each other; change other types in the form editor.`
		);
	}
}

/** Rewrites an existing field as another block of the text family. */
function retypeField(field: FormField, blockId: string): FormField {
	const block = getBlock(blockId);
	if (!block) {
		throw new InvalidBlockError(blockId);
	}
	if (block.type === field.type) {
		return field;
	}
	if (!(TEXT_FAMILY.has(field.type) && TEXT_FAMILY.has(block.type))) {
		throw new FieldTypeChangeError(field, blockId);
	}
	const next: FormField = { ...field, type: block.type };
	// Settings that only mean something on the old type.
	for (const key of [
		"multi_lines",
		"secret_input",
		"max_char_limit",
		"show_char_limit",
		"input_mask",
		"generates_uuid",
		"generates_auto_increment_id",
		"use_simple_text_input",
		"unavailable_countries",
	]) {
		delete next[key];
	}
	for (const [key, value] of Object.entries(
		structuredClone(block.defaultValues) as Record<string, unknown>
	)) {
		if (key === "placeholder" && field.placeholder) {
			continue;
		}
		next[key] = value;
	}
	return next;
}

/** Puts back a choice field's options, reusing each existing option by name. */
function mergeOptions(field: FormField, names: readonly string[]) {
	let key: "multi_select" | "select" | null = null;
	if (field.type === "multi_select") {
		key = "multi_select";
	} else if (field.type === "select") {
		key = "select";
	}
	if (!key) {
		return;
	}
	// Keep each existing option: its id is what answers and logic use.
	const old = new Map(
		(field[key]?.options ?? []).map((o) => [o.name, o] as const)
	);
	field[key] = {
		...field[key],
		options: names.map((name) => old.get(name) ?? { id: name, name }),
	};
}

/** Edits an existing field with what the spec names, leaving the rest. */
function editField(current: FormField, spec: FieldSpec): FormField {
	const field = retypeField(structuredClone(current), spec.blockId);
	field.name = spec.name;
	if (spec.required !== undefined) {
		field.required = spec.required;
	}
	if (spec.width) {
		field.width = spec.width;
	}
	if (spec.help !== undefined) {
		field.help = spec.help;
	}
	if (spec.placeholder !== undefined) {
		field.placeholder = spec.placeholder;
	}
	if (spec.options && spec.options.length > 0) {
		mergeOptions(field, spec.options);
	}
	return field;
}

/**
 * Applies a spec list to a form's current fields. A spec carrying the id of
 * an existing field edits that field in place: same id (so its answers,
 * mentions in emails and logic keep working) and every setting the spec
 * doesn't name. A spec without a known id is a new field.
 */
export function mergeFields(
	existing: readonly FormField[],
	specs: readonly FieldSpec[]
): FormField[] {
	const byId = new Map(existing.map((field) => [field.id, field]));
	const seen = new Set<string>();
	return specs.map((spec) => {
		const current = spec.id ? byId.get(spec.id) : undefined;
		if (!(current && spec.id)) {
			return buildField(spec);
		}
		if (seen.has(spec.id)) {
			throw new Error(`Field id "${spec.id}" appears twice in the list.`);
		}
		seen.add(spec.id);
		return editField(current, spec);
	});
}
