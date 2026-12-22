/**
 * Answer validation shared by the public form (instant feedback) and the
 * server (authoritative). Mirrors OpnForm's AnswerFormRequest rules.
 */

import { isPossiblePhoneNumber } from "libphonenumber-js";
import { isInputType } from "./blocks";
import { ENGLISH, type FormDictionary, formatString } from "./dictionary";
import { fileCountLimits, fileMessage } from "./file-messages";
import { conditionsMet, type FormValues, resolveFieldState } from "./logic";
import { stripHtml } from "./mentions";
import { type FormField, fieldOptions, rowLabel } from "./types";

export type ValidationErrors = Record<string, string>;

export interface ValidateOptions {
	/** Built-in error messages in the respondent's language. English by default. */
	dictionary?: FormDictionary | undefined;
	/** Server-side lookup for the `exists_in_submissions` operators. */
	existsInSubmissions?: (fieldId: string, value: unknown) => boolean;
	/** Validate only these field ids (e.g. the current page). */
	onlyFieldIds?: string[];
}

export interface ValidationResult {
	/** Normalised answers to store, keyed by field id. */
	data: Record<string, unknown>;
	errors: ValidationErrors;
	valid: boolean;
}

const URL_PATTERN = /^(https?:\/\/)?(www\.)?[\w.-]+\.\w+(:\d+)?(\/[^\s]*)?$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MASK_TOKENS = /^[9a*().\s\-?]*$/;
const DIGIT = /\d/;
const LETTER = /\p{L}/u;
const ALPHANUMERIC = /[\p{L}\d]/u;
const COUNTRY_PREFIX = /^[A-Z]{2}(?=\+)/;
const DAY_MS = 86_400_000;

export function isEmptyValue(value: unknown): boolean {
	if (value === undefined || value === null || value === "") {
		return true;
	}
	if (Array.isArray(value)) {
		return value.length === 0;
	}
	if (typeof value === "string") {
		return value.trim().length === 0;
	}
	if (typeof value === "object") {
		return Object.values(value as Record<string, unknown>).every(
			(v) => v === null || v === undefined || v === ""
		);
	}
	return false;
}

/* -------------------------------------------------------------------------- */
/*                                 Input masks                                */
/* -------------------------------------------------------------------------- */

interface MaskToken {
	char: string;
	optional: boolean;
}

function parseMask(mask: string): MaskToken[] {
	const tokens: MaskToken[] = [];
	for (const char of mask) {
		const last = tokens.at(-1);
		if (char === "?" && last) {
			last.optional = true;
		} else {
			tokens.push({ char, optional: false });
		}
	}
	return tokens;
}

function tokenMatches(token: string, char: string): boolean {
	if (token === "9") {
		return DIGIT.test(char);
	}
	if (token === "a") {
		return LETTER.test(char);
	}
	if (token === "*") {
		return ALPHANUMERIC.test(char);
	}
	return token === char;
}

function matchFrom(
	tokens: MaskToken[],
	value: string,
	t: number,
	v: number
): boolean {
	const token = tokens[t];
	if (!token) {
		return v === value.length;
	}
	const char = value[v];
	if (
		char !== undefined &&
		tokenMatches(token.char, char) &&
		matchFrom(tokens, value, t + 1, v + 1)
	) {
		return true;
	}
	return token.optional && matchFrom(tokens, value, t + 1, v);
}

/** `9` digit, `a` letter, `*` letter or digit, `?` makes the previous token optional. */
export function matchesInputMask(mask: string, value: string): boolean {
	if (!MASK_TOKENS.test(mask)) {
		return true;
	}
	return matchFrom(parseMask(mask), value, 0, 0);
}

/* -------------------------------------------------------------------------- */
/*                               Per-type checks                              */
/* -------------------------------------------------------------------------- */

type Check = (
	field: FormField,
	value: unknown,
	dict: FormDictionary
) => { error?: string; value?: unknown };

function toNumber(value: unknown): number | null {
	if (typeof value === "number") {
		return Number.isFinite(value) ? value : null;
	}
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : null;
	}
	return null;
}

function checkText(field: FormField, value: unknown, dict: FormDictionary) {
	if (typeof value !== "string" && typeof value !== "number") {
		return { error: dict.errorText };
	}
	const text = String(value);
	if (field.max_char_limit && text.length > field.max_char_limit) {
		return {
			error: formatString(dict.errorMaxLength, { max: field.max_char_limit }),
		};
	}
	if (field.input_mask && !matchesInputMask(field.input_mask, text)) {
		return {
			error: formatString(dict.errorFormat, { format: field.input_mask }),
		};
	}
	return { value: text };
}

function checkRichText(field: FormField, value: unknown, dict: FormDictionary) {
	if (typeof value !== "string") {
		return { error: dict.errorText };
	}
	if (field.max_char_limit && stripHtml(value).length > field.max_char_limit) {
		return {
			error: formatString(dict.errorMaxLength, { max: field.max_char_limit }),
		};
	}
	return { value };
}

function checkEmail(field: FormField, value: unknown, dict: FormDictionary) {
	if (typeof value !== "string" || !EMAIL_PATTERN.test(value.trim())) {
		return { error: dict.errorEmail };
	}
	if (field.max_char_limit && value.length > field.max_char_limit) {
		return {
			error: formatString(dict.errorMaxLength, { max: field.max_char_limit }),
		};
	}
	return { value: value.trim() };
}

function checkUrl(field: FormField, value: unknown, dict: FormDictionary) {
	if (field.file_upload) {
		return checkFiles(field, value, dict);
	}
	if (typeof value !== "string" || !URL_PATTERN.test(value.trim())) {
		return { error: dict.errorUrl };
	}
	return { value: value.trim() };
}

/** Phone numbers are stored in E.164 format (e.g. +12025550142). */
export function normalizePhone(value: string): string {
	return value.replace(COUNTRY_PREFIX, "").replace(/[\s()-]/g, "");
}

function checkPhone(field: FormField, value: unknown, dict: FormDictionary) {
	if (typeof value !== "string") {
		return { error: dict.errorPhone };
	}
	if (field.use_simple_text_input) {
		return { value };
	}
	const phone = normalizePhone(value);
	if (phone.length < 6 || !isPossiblePhoneNumber(phone)) {
		return { error: dict.errorPhone };
	}
	return { value: phone };
}

function checkNumber(field: FormField, value: unknown, dict: FormDictionary) {
	const n = toNumber(value);
	if (n === null) {
		return { error: dict.errorNumber };
	}
	const [min, max] = numericBounds(field);
	if (min !== null && n < min) {
		return { error: formatString(dict.errorMin, { min }) };
	}
	if (max !== null && n > max) {
		return { error: formatString(dict.errorMax, { max }) };
	}
	if (field.type === "rating" && field.required && n < 1) {
		return { error: dict.errorRating };
	}
	return { value: n };
}

function numericBounds(field: FormField): [number | null, number | null] {
	switch (field.type) {
		case "rating":
			return [0, field.rating_max_value ?? 5];
		case "scale":
			return [field.scale_min_value ?? null, field.scale_max_value ?? null];
		case "slider":
			return [field.slider_min_value ?? null, field.slider_max_value ?? null];
		default:
			return [null, null];
	}
}

/** Maps an option id to its name, since answers store the option name. */
function optionName(field: FormField, value: unknown): string | null {
	if (typeof value !== "string" && typeof value !== "number") {
		return null;
	}
	const text = String(value);
	const options = fieldOptions(field);
	const match =
		options.find((o) => o.name === text) ?? options.find((o) => o.id === text);
	if (match) {
		return match.name;
	}
	return field.allow_creation ? text : null;
}

function checkSelect(field: FormField, value: unknown, dict: FormDictionary) {
	const name = optionName(field, value);
	if (name === null) {
		return { error: dict.errorChoice };
	}
	return { value: name };
}

function checkMultiSelect(
	field: FormField,
	value: unknown,
	dict: FormDictionary
) {
	const list = Array.isArray(value) ? value : [value];
	const names: string[] = [];
	for (const item of list) {
		const name = optionName(field, item);
		if (name === null) {
			return { error: dict.errorChoices };
		}
		if (!names.includes(name)) {
			names.push(name);
		}
	}
	if (
		typeof field.min_selection === "number" &&
		names.length < field.min_selection
	) {
		return {
			error: formatString(dict.errorMinChoices, { min: field.min_selection }),
		};
	}
	if (
		typeof field.max_selection === "number" &&
		names.length > field.max_selection
	) {
		return {
			error: formatString(dict.errorMaxChoices, { max: field.max_selection }),
		};
	}
	return { value: names };
}

function checkCheckbox(field: FormField, value: unknown, dict: FormDictionary) {
	const checked =
		value === true || value === "true" || value === 1 || value === "1";
	if (field.required && !checked) {
		return { error: dict.errorCheckbox };
	}
	return { value: checked };
}

function checkMatrix(field: FormField, value: unknown, dict: FormDictionary) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return { error: dict.errorRows };
	}
	const answers = value as Record<string, unknown>;
	const rows = field.rows ?? [];
	const columns = (field.columns ?? []).map(String);
	const clean: Record<string, unknown> = {};
	for (const row of rows) {
		const cell = answers[row];
		if (cell === undefined || cell === null || cell === "") {
			if (field.required) {
				return {
					error: formatString(dict.errorRow, { row: rowLabel(field, row) }),
				};
			}
			continue;
		}
		if (!columns.includes(String(cell))) {
			return {
				error: formatString(dict.errorRowInvalid, {
					row: rowLabel(field, row),
				}),
			};
		}
		clean[row] = cell;
	}
	return { value: clean };
}

function startOfDay(date: Date): number {
	return new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate()
	).getTime();
}

function checkOneDate(
	field: FormField,
	value: unknown,
	dict: FormDictionary
): string | null {
	if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
		return dict.errorDate;
	}
	const day = startOfDay(new Date(value));
	const today = startOfDay(new Date());
	if (field.disable_past_dates && day < today) {
		return dict.errorPastDate;
	}
	if (field.disable_future_dates && day > today + DAY_MS - 1) {
		return dict.errorFutureDate;
	}
	return null;
}

function checkDate(field: FormField, value: unknown, dict: FormDictionary) {
	if (!field.date_range) {
		const error = checkOneDate(field, value, dict);
		return error ? { error } : { value };
	}
	if (!Array.isArray(value) || value.length < 2) {
		return { error: dict.errorDateRange };
	}
	const [start, end] = value;
	const error =
		checkOneDate(field, start, dict) ?? checkOneDate(field, end, dict);
	if (error) {
		return { error };
	}
	if (Date.parse(String(start)) > Date.parse(String(end))) {
		return { error: dict.errorDateOrder };
	}
	return { value: [start, end] };
}

function checkFiles(field: FormField, value: unknown, dict: FormDictionary) {
	const list = Array.isArray(value) ? value : [value];
	if (list.some((item) => typeof item !== "string" || item.length === 0)) {
		return { error: dict.errorFileInvalid };
	}
	const { max, min } = fileCountLimits(field);
	if (max !== undefined && list.length > max) {
		return {
			error: field.multiple
				? fileMessage(field, "too_many", { max, min }, dict)
				: dict.errorFileSingle,
		};
	}
	if (min !== undefined && list.length < min) {
		return { error: fileMessage(field, "too_few", { max, min }, dict) };
	}
	return { value: list };
}

function checkString(_field: FormField, value: unknown, dict: FormDictionary) {
	return typeof value === "string" ? { value } : { error: dict.errorValue };
}

const CHECKS: Record<string, Check> = {
	barcode: checkString,
	checkbox: checkCheckbox,
	date: checkDate,
	email: checkEmail,
	files: checkFiles,
	matrix: checkMatrix,
	multi_select: checkMultiSelect,
	number: checkNumber,
	payment: checkString,
	phone_number: checkPhone,
	rating: checkNumber,
	rich_text: checkRichText,
	scale: checkNumber,
	select: checkSelect,
	signature: checkString,
	slider: checkNumber,
	text: checkText,
	url: checkUrl,
};

function requiredMessage(field: FormField, dict: FormDictionary): string {
	if (field.type === "files" || field.type === "signature") {
		return field.type === "signature"
			? dict.errorSignature
			: fileMessage(field, "required", fileCountLimits(field), dict);
	}
	if (
		field.type === "select" ||
		field.type === "multi_select" ||
		field.type === "rating"
	) {
		return dict.errorAnswer;
	}
	return dict.errorRequired;
}

function checkCustomValidation(
	field: FormField,
	values: FormValues,
	options: ValidateOptions
): string | null {
	const conditions = field.validation?.error_conditions?.conditions;
	if (!conditions) {
		return null;
	}
	const ok = conditionsMet(conditions, values, {
		existsInSubmissions: options.existsInSubmissions,
	});
	return ok
		? null
		: field.validation?.error_message ||
				(options.dictionary ?? ENGLISH).errorCustom;
}

/* -------------------------------------------------------------------------- */
/*                                    Main                                    */
/* -------------------------------------------------------------------------- */

interface FieldOutcome {
	error?: string;
	store?: boolean;
	value?: unknown;
}

function validateField(
	field: FormField,
	values: FormValues,
	options: ValidateOptions,
	inScope: boolean
): FieldOutcome {
	const dict = options.dictionary ?? ENGLISH;
	const raw = values[field.id];
	const state = resolveFieldState(field, values);
	const empty =
		isEmptyValue(raw) && !(field.type === "checkbox" && raw === false);
	if (empty) {
		const missing = inScope && state.required && !state.hidden;
		return missing ? { error: requiredMessage(field, dict) } : {};
	}
	if (state.hidden) {
		return { store: true, value: raw };
	}
	const check = CHECKS[field.type] ?? checkString;
	const result = check({ ...field, required: state.required }, raw, dict);
	if (result.error) {
		return inScope ? { error: result.error } : {};
	}
	const custom = inScope ? checkCustomValidation(field, values, options) : null;
	return custom ? { error: custom } : { store: true, value: result.value };
}

/** Select answers may arrive as option ids; logic and storage use option names. */
export function normalizeSelectValues(
	fields: FormField[],
	values: FormValues
): FormValues {
	const out: FormValues = { ...values };
	for (const field of fields) {
		const raw = out[field.id];
		if (raw === undefined || raw === null) {
			continue;
		}
		if (field.type === "select") {
			out[field.id] = optionName(field, raw) ?? raw;
		} else if (field.type === "multi_select" && Array.isArray(raw)) {
			out[field.id] = raw.map((item) => optionName(field, item) ?? item);
		}
	}
	return out;
}

/**
 * Validates and normalises answers. Hidden fields (static or through logic)
 * are never required; their values are kept as-is (URL prefill, hidden IDs).
 */
export function validateSubmission(
	fields: FormField[],
	values: FormValues,
	options: ValidateOptions = {}
): ValidationResult {
	const errors: ValidationErrors = {};
	const data: Record<string, unknown> = {};
	const normalized = normalizeSelectValues(fields, values);
	const only = options.onlyFieldIds ? new Set(options.onlyFieldIds) : null;

	for (const field of fields) {
		if (!isInputType(field.type)) {
			continue;
		}
		const outcome = validateField(
			field,
			normalized,
			options,
			!only || only.has(field.id)
		);
		if (outcome.error) {
			errors[field.id] = outcome.error;
		} else if (outcome.store) {
			data[field.id] = outcome.value;
		}
	}
	return { data, errors, valid: Object.keys(errors).length === 0 };
}
