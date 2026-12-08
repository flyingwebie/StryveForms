/**
 * Changing a field into a related kind of field (e.g. a dropdown into
 * radio buttons or checkboxes, short text into an email field) without
 * losing its options, label, id or logic.
 *
 * Only blocks in the same family can be swapped: their answers have the
 * same shape (or one the renderer and logic engine already tolerate), so
 * earlier submissions keep displaying and conditions keep working.
 */

import { type BlockDefinition, blockForField, getBlock } from "./blocks";
import type { ConditionNode, FieldLogic, PropertyCondition } from "./logic";
import type { FormSettings } from "./settings";
import type { FormField } from "./types";
import { fieldOptions } from "./types";

/** Catalogue ids that can be converted into one another. */
const FAMILIES: readonly (readonly string[])[] = [
	["select", "radio", "multi_select"],
	["text", "email", "url", "phone_number", "password"],
	["checkbox", "toggle_switch"],
	["barcode", "qrcode"],
];

/**
 * Settings that only mean something for one catalogue entry. They're
 * dropped when a field leaves that entry, so e.g. an ex-password field
 * doesn't stay masked.
 */
const BLOCK_ONLY_KEYS: Readonly<Record<string, readonly string[]>> = {
	multi_select: ["min_selection", "max_selection"],
	password: ["secret_input"],
	phone_number: ["unavailable_countries", "use_simple_text_input"],
	text: ["multi_lines", "input_mask", "slot_char"],
	toggle_switch: ["use_toggle_switch"],
};

const CHOICE_TYPES = new Set(["select", "multi_select"]);

function familyOf(blockId: string): readonly string[] | undefined {
	return FAMILIES.find((family) => family.includes(blockId));
}

/** The other blocks this field can be turned into, in catalogue order. */
export function conversionTargets(field: FormField): BlockDefinition[] {
	const current = blockForField(field);
	if (!current) {
		return [];
	}
	return (familyOf(current.id) ?? [])
		.filter((id) => id !== current.id)
		.map((id) => getBlock(id))
		.filter((block): block is BlockDefinition => Boolean(block));
}

/** True when `targetBlockId` is a block `field` can be turned into. */
export function canConvertField(
	field: FormField,
	targetBlockId: string
): boolean {
	return conversionTargets(field).some((block) => block.id === targetBlockId);
}

function placeholderFor(
	field: FormField,
	from: BlockDefinition,
	to: BlockDefinition
): string | undefined {
	// Only swap the stock placeholder ("Select an option" → "Select options");
	// a placeholder the author wrote stays.
	const fromDefault = from.defaultValues.placeholder;
	if (field.placeholder !== undefined && field.placeholder !== fromDefault) {
		return field.placeholder;
	}
	const toDefault = to.defaultValues.placeholder;
	return typeof toDefault === "string" ? toDefault : undefined;
}

/** A single-choice prefill is one value; a multi-choice prefill is a list. */
function convertChoicePrefill(prefill: unknown, toMulti: boolean): unknown {
	if (prefill === undefined || prefill === null || prefill === "") {
		return prefill;
	}
	if (toMulti) {
		return Array.isArray(prefill) ? prefill : [prefill];
	}
	return Array.isArray(prefill) ? prefill[0] : prefill;
}

function convertChoiceField(
	field: FormField,
	next: FormField,
	to: BlockDefinition
): void {
	const options = fieldOptions(field);
	const toMulti = to.type === "multi_select";
	next.select = undefined;
	next.multi_select = undefined;
	if (toMulti) {
		next.multi_select = { options };
	} else {
		next.select = { options };
	}
	// Radios ↔ dropdown is the `without_dropdown` flag. Multiple choice keeps
	// whichever look the field had (radios become checkboxes, a dropdown
	// becomes a multi-select dropdown).
	if (to.id === "radio") {
		next.without_dropdown = true;
	} else if (to.id === "select") {
		next.without_dropdown = false;
	}
	if (field.prefill !== undefined) {
		next.prefill = convertChoicePrefill(field.prefill, toMulti);
	}
}

/**
 * Returns `field` as the `targetBlockId` block. Keeps its id, label,
 * options, logic and every shared setting; drops settings that only made
 * sense for the old block. Throws if the two blocks aren't in one family.
 */
export function convertField(
	field: FormField,
	targetBlockId: string
): FormField {
	const from = blockForField(field);
	const to = getBlock(targetBlockId);
	if (!(from && to && canConvertField(field, targetBlockId))) {
		throw new Error(
			`Can't turn a "${from?.id ?? field.type}" field into "${targetBlockId}".`
		);
	}
	const next: FormField = { ...field, type: to.type };
	for (const key of BLOCK_ONLY_KEYS[from.id] ?? []) {
		next[key] = undefined;
	}
	// Variant flags (`secret_input`, `use_toggle_switch`, `decoders`, …) of
	// the target block, e.g. a QR code is a barcode reading only QR codes.
	for (const [key, value] of Object.entries(to.defaultValues)) {
		if (BLOCK_ONLY_KEYS[to.id]?.includes(key) || key === "decoders") {
			next[key] = value;
		}
	}
	if (CHOICE_TYPES.has(field.type)) {
		convertChoiceField(field, next, to);
	}
	next.placeholder = placeholderFor(field, from, to);
	// Drop the cleared keys rather than storing `undefined`s.
	return Object.fromEntries(
		Object.entries(next).filter(([, value]) => value !== undefined)
	) as FormField;
}

/* -------------------------------------------------------------------------- */
/*                    Keeping conditions on the field working                 */
/* -------------------------------------------------------------------------- */

const SELECT_TO_MULTI: Readonly<Record<string, string>> = {
	does_not_equal: "does_not_contain",
	equals: "contains",
};

const MULTI_TO_SELECT: Readonly<Record<string, string>> = {
	contains: "equals",
	does_not_contain: "does_not_equal",
};

function convertCondition(
	condition: PropertyCondition,
	fromType: string,
	toType: string
): PropertyCondition {
	let { operator, value } = condition;
	if (fromType === "select" && toType === "multi_select") {
		operator = SELECT_TO_MULTI[operator] ?? operator;
	} else if (fromType === "multi_select" && toType === "select") {
		operator = MULTI_TO_SELECT[operator] ?? operator;
		// "Contains A" becomes "equals A"; a several-option "contains" has no
		// single-choice equivalent, so it keeps its list.
		if (Array.isArray(value) && value.length === 1) {
			[value] = value;
		}
	}
	return {
		...condition,
		operator,
		property_meta: { ...condition.property_meta, type: toType },
		value,
	};
}

function convertConditionNode(
	node: ConditionNode,
	fieldId: string,
	fromType: string,
	toType: string
): ConditionNode {
	if ("operatorIdentifier" in node) {
		return {
			...node,
			children: node.children.map((child) =>
				convertConditionNode(child, fieldId, fromType, toType)
			),
		};
	}
	if (!node.value || node.value.property_meta.id !== fieldId) {
		return node;
	}
	return { ...node, value: convertCondition(node.value, fromType, toType) };
}

function convertConditions(
	conditions: ConditionNode | null | undefined,
	fieldId: string,
	fromType: string,
	toType: string
): ConditionNode | null | undefined {
	return conditions
		? convertConditionNode(conditions, fieldId, fromType, toType)
		: conditions;
}

function convertFieldConditions(
	field: FormField,
	fieldId: string,
	fromType: string,
	toType: string
): FormField {
	let next = field;
	if (field.logic) {
		const logic: FieldLogic = {
			...field.logic,
			conditions:
				convertConditions(field.logic.conditions, fieldId, fromType, toType) ??
				null,
		};
		next = { ...next, logic };
	}
	const errorConditions = field.validation?.error_conditions;
	if (field.validation && errorConditions) {
		next = {
			...next,
			validation: {
				...field.validation,
				error_conditions: {
					...errorConditions,
					conditions:
						convertConditions(
							errorConditions.conditions,
							fieldId,
							fromType,
							toType
						) ?? null,
				},
			},
		};
	}
	return next;
}

/**
 * Converts one field of a form and rewrites every condition that reads it
 * (show/hide logic and validation rules on any field) to the new type's
 * operators, e.g. "equals A" on a dropdown becomes "contains A" once it
 * takes several answers.
 */
export function convertFieldInForm(
	settings: FormSettings,
	fieldId: string,
	targetBlockId: string
): FormSettings {
	const fields = settings.properties as FormField[];
	const field = fields.find((f) => f.id === fieldId);
	if (!field) {
		return settings;
	}
	const converted = convertField(field, targetBlockId);
	const properties = fields.map((f) =>
		convertFieldConditions(
			f.id === fieldId ? converted : f,
			fieldId,
			field.type,
			converted.type
		)
	);
	return { ...settings, properties };
}
