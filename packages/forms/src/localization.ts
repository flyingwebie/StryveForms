/**
 * Form translations: which texts of a form can be translated, where their
 * translations are kept, which language a visitor gets, and how a form looks
 * in that language.
 *
 * Translations live in `translations.locales` on the form's own settings, so
 * autosave, undo, version history, duplicating and backups cover them without
 * extra work. Each one remembers a hash of the text it was made from, which is
 * how a translation is known to be out of date after the original changes.
 *
 * Only what a respondent reads is translated. An option's `name` and a
 * matrix's rows and columns also identify the stored answer (logic, stats and
 * exports compare them), so those stay as they are and get a separate label.
 */

import { ENGLISH, type FormDictionary } from "./dictionary";
import type { FileMessageKey } from "./file-messages";
import { FILE_MESSAGE_KEYS } from "./file-messages";
import { stripHtml } from "./mentions";
import { LANGUAGES } from "./settings";
import { type FormField, fieldOptions } from "./types";
import {
	type DisplayValue,
	type FormatOptions,
	formatFieldValue,
	isCheckedAnswer,
} from "./values";

export type Language = (typeof LANGUAGES)[number];

export interface LocaleString {
	/** Written or changed by a person. AI never replaces these. */
	edited?: boolean | undefined;
	/** `textHash` of the original this was translated from. */
	source: string;
	text: string;
}

export interface FormLocale {
	/** Off while the owner is still working on it: visitors don't get it. */
	enabled: boolean;
	strings: Record<string, LocaleString>;
}

/** What localization reads from `FormSettings["translations"]`. */
export interface FormTranslations {
	/** Show the form in the visitor's device language when it's available. On unless set to false. */
	auto_detect?: boolean | undefined;
	focused_next_button_text?: string | undefined;
	locales?: Record<string, FormLocale> | undefined;
	/** Let visitors pick another language on the form itself. On unless set to false. */
	show_switcher?: boolean | undefined;
}

/** The parts of a form that carry translatable text. Fits editor settings and the public form alike. */
export interface LocalizableForm {
	closedText?: string | null;
	editableSubmissionsButtonText?: string | null;
	language: string;
	layoutRtl: boolean;
	maxSubmissionsReachedText?: string | null;
	pdfDownloadButtonText?: string | null;
	properties: unknown[];
	reFillButtonText?: string | null;
	seoMeta?: Record<string, unknown>;
	submitButtonText?: string | null;
	submittedText?: string | null;
	title: string;
	translations: FormTranslations;
}

/** One text of the form that can be translated. */
export interface TranslatableString {
	/** The question it belongs to; null for texts of the form itself. */
	fieldId: string | null;
	/** Rich text: tags must survive translation. */
	html: boolean;
	key: string;
	/** What this text is, in the editor's words, e.g. "Help text". */
	label: string;
	source: string;
}

/* -------------------------------------------------------------------------- */
/*                                  Languages                                 */
/* -------------------------------------------------------------------------- */

const LANGUAGE_SET = new Set<string>(LANGUAGES);
const RTL_LANGUAGES = new Set<string>(["ar", "ur"]);
const SUBTAG = /[-_]/;

export function isLanguage(value: unknown): value is Language {
	return typeof value === "string" && LANGUAGE_SET.has(value);
}

export function isRtlLanguage(language: string): boolean {
	return RTL_LANGUAGES.has(language);
}

/** "it-IT", "IT" and "it_CH" are all Italian. Null when it's not one of ours. */
export function toLanguage(tag: string | null | undefined): Language | null {
	const base = tag?.trim().split(SUBTAG)[0]?.toLowerCase();
	return isLanguage(base) ? base : null;
}

/** A language's name, written in `displayIn` (by default in the language itself). */
export function languageName(language: string, displayIn = language): string {
	try {
		const name = new Intl.DisplayNames([displayIn], { type: "language" }).of(
			language
		);
		if (name && name !== language) {
			return name.charAt(0).toLocaleUpperCase(displayIn) + name.slice(1);
		}
	} catch {
		// Unknown to this runtime: the code is still readable.
	}
	return language.toUpperCase();
}

const MAX_HEADER_LANGUAGES = 10;

/** Languages of an `Accept-Language` header, most wanted first. */
export function parseAcceptLanguage(
	header: string | null | undefined
): string[] {
	if (!header) {
		return [];
	}
	return header
		.split(",")
		.map((part, index) => {
			const [tag = "", ...params] = part.trim().split(";");
			const quality = params.find((p) => p.trim().startsWith("q="));
			const q = quality ? Number(quality.trim().slice(2)) : 1;
			return { index, q: Number.isFinite(q) ? q : 0, tag: tag.trim() };
		})
		.filter(({ q, tag }) => tag !== "" && tag !== "*" && q > 0)
		.sort((a, b) => b.q - a.q || a.index - b.index)
		.slice(0, MAX_HEADER_LANGUAGES)
		.map(({ tag }) => tag);
}

type LanguageSource = Pick<LocalizableForm, "language" | "translations">;

/** Every language visitors can get: the form's own first, then the enabled translations. */
export function availableLanguages(form: LanguageSource): string[] {
	const extra = Object.entries(form.translations.locales ?? {})
		.filter(
			([language, locale]) =>
				locale.enabled && isLanguage(language) && language !== form.language
		)
		.map(([language]) => language)
		.sort();
	return [form.language, ...extra];
}

/**
 * The language to show. `requested` (a `?lang=` link, the embed code, or the
 * visitor's own pick) wins when the form has it; then the first of the
 * visitor's `preferred` languages the form has; then the form's own language.
 */
export function resolveFormLanguage(
	form: LanguageSource,
	visitor: { preferred?: readonly string[]; requested?: string | null }
): string {
	const available = availableLanguages(form);
	const requested = toLanguage(visitor.requested);
	if (requested && available.includes(requested)) {
		return requested;
	}
	if (form.translations.auto_detect !== false) {
		for (const tag of visitor.preferred ?? []) {
			const language = toLanguage(tag);
			if (language && available.includes(language)) {
				return language;
			}
		}
	}
	return form.language;
}

/* -------------------------------------------------------------------------- */
/*                              Translatable texts                            */
/* -------------------------------------------------------------------------- */

const HAS_LETTER = /\p{L}/u;
const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;

/** Short fingerprint of an original text (FNV-1a), enough to notice it changed. */
export function textHash(text: string): string {
	let hash = FNV_OFFSET;
	for (let i = 0; i < text.length; i += 1) {
		// biome-ignore lint/suspicious/noBitwiseOperators: this is a hash function
		hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME);
	}
	// biome-ignore lint/suspicious/noBitwiseOperators: to an unsigned 32-bit number
	return (hash >>> 0).toString(36);
}

/** Numbers, symbols and empty HTML have nothing to translate. */
function hasWords(text: string, html: boolean): boolean {
	return HAS_LETTER.test(html ? stripHtml(text) : text);
}

const FORM_TEXTS = [
	["title", "Form title", false],
	["submitButtonText", "Submit button", false],
	["submittedText", "Thank-you message", true],
	["reFillButtonText", "“Fill in again” button", false],
	["editableSubmissionsButtonText", "“Edit answers” button", false],
	["pdfDownloadButtonText", "“Download PDF” button", false],
	["closedText", "Form closed message", true],
	["maxSubmissionsReachedText", "Submission limit message", true],
] as const satisfies readonly (readonly [
	keyof LocalizableForm,
	string,
	boolean,
])[];

const SEO_TEXTS = [
	["page_title", "Page title (search engines)"],
	["page_description", "Page description (search engines)"],
] as const;

const NEXT_BUTTON_KEY = "nextButton";

const FIELD_TEXTS = [
	["help", "Help text", true],
	["placeholder", "Placeholder", false],
	["privacy_policy_text", "Consent sentence", false],
	["privacy_policy_link_text", "Policy link text", false],
	["next_btn_text", "Next button", false],
	["previous_btn_text", "Previous button", false],
] as const;

/** Layout blocks whose name is only a label in the editor. */
const UNNAMED_BLOCK = "nf-";

const FILE_MESSAGE_PREFIX = "file/";

function fieldPrefix(fieldId: string): string {
	return `field/${encodeURIComponent(fieldId)}/`;
}

type AddString = (
	key: string,
	source: unknown,
	label: string,
	html?: boolean
) => void;

function collectFieldTexts(field: FormField, add: AddString) {
	if (!field.type.startsWith(UNNAMED_BLOCK)) {
		add("name", field.name, "Question");
	}
	if (field.type === "nf-text") {
		add("content", field.content, "Text block", true);
	}
	for (const [key, label, html] of FIELD_TEXTS) {
		add(key, field[key], label, html);
	}
	if (field.type === "select" || field.type === "multi_select") {
		for (const option of fieldOptions(field)) {
			add(`option/${option.id}`, option.name, "Option");
		}
	}
	if (field.type === "matrix") {
		for (const row of field.rows ?? []) {
			add(`row/${textHash(row)}`, row, "Row");
		}
		for (const column of field.columns ?? []) {
			add(`column/${textHash(String(column))}`, String(column), "Column");
		}
	}
	add("image_alt", field.image?.alt, "Image description");
	if (field.validation?.error_conditions?.conditions) {
		add("error", field.validation.error_message, "Error message");
	}
	for (const key of FILE_MESSAGE_KEYS) {
		add(
			`${FILE_MESSAGE_PREFIX}${key}`,
			field.file_messages?.[key],
			"Upload message"
		);
	}
}

/**
 * Every text of the form that can be translated, in the order a respondent
 * meets them. Custom HTML blocks (`nf-code`) are left out: they're code.
 */
export function translatableStrings(
	form: LocalizableForm
): TranslatableString[] {
	const out: TranslatableString[] = [];
	const seen = new Set<string>();
	const push = (
		fieldId: string | null,
		key: string,
		source: unknown,
		label: string,
		html = false
	) => {
		if (
			typeof source !== "string" ||
			seen.has(key) ||
			!hasWords(source, html)
		) {
			return;
		}
		seen.add(key);
		out.push({ fieldId, html, key, label, source });
	};

	const [title, ...otherTexts] = FORM_TEXTS;
	push(null, title[0], form.title, title[1]);
	for (const field of form.properties as FormField[]) {
		if (field.type === "nf-code") {
			continue;
		}
		const prefix = fieldPrefix(field.id);
		collectFieldTexts(field, (key, source, label, html) =>
			push(field.id, `${prefix}${key}`, source, label, html)
		);
	}
	push(
		null,
		NEXT_BUTTON_KEY,
		form.translations.focused_next_button_text,
		"Next button"
	);
	for (const [key, label, html] of otherTexts) {
		push(null, key, form[key], label, html);
	}
	for (const [key, label] of SEO_TEXTS) {
		push(null, `seo/${key}`, form.seoMeta?.[key], label);
	}
	return out;
}

/**
 * - `missing`: no translation, visitors read the original.
 * - `outdated`: the original changed after this was translated.
 * - `edited`: a person wrote or changed it.
 * - `translated`: AI wrote it.
 */
export type TranslationStatus =
	| "edited"
	| "missing"
	| "outdated"
	| "translated";

export function translationStatus(
	entry: LocaleString | undefined,
	source: string
): TranslationStatus {
	if (!entry?.text.trim()) {
		return "missing";
	}
	if (entry.source !== textHash(source)) {
		return "outdated";
	}
	return entry.edited ? "edited" : "translated";
}

/** What "Translate with AI" should do: everything missing or out of date, except a person's own words. */
export function stringsToTranslate(
	strings: readonly TranslatableString[],
	locale: FormLocale | undefined
): TranslatableString[] {
	return strings.filter(({ key, source }) => {
		const entry = locale?.strings[key];
		const status = translationStatus(entry, source);
		return status === "missing" || (status === "outdated" && !entry?.edited);
	});
}

const BATCH_MAX_ITEMS = 40;
const BATCH_MAX_CHARACTERS = 4000;

/** Splits texts into requests small enough for a model to answer well and in time. */
export function translationBatches<T extends { source: string }>(
	strings: readonly T[]
): T[][] {
	const batches: T[][] = [];
	let current: T[] = [];
	let size = 0;
	for (const item of strings) {
		const full =
			current.length >= BATCH_MAX_ITEMS ||
			size + item.source.length > BATCH_MAX_CHARACTERS;
		if (full && current.length > 0) {
			batches.push(current);
			current = [];
			size = 0;
		}
		current.push(item);
		size += item.source.length;
	}
	return current.length > 0 ? [...batches, current] : batches;
}

/**
 * Adds finished translations to a language. A person's own words stay, unless
 * they asked for this very text again (`overwrite`). Does nothing when the
 * language was removed in the meantime.
 */
export function addTranslations<T extends FormTranslations>(
	translations: T,
	language: string,
	entries: Record<string, LocaleString>,
	options: { enable?: boolean; overwrite?: boolean } = {}
): T {
	const locale = translations.locales?.[language];
	if (!locale) {
		return translations;
	}
	const strings = { ...locale.strings };
	for (const [key, entry] of Object.entries(entries)) {
		if (options.overwrite || !strings[key]?.edited) {
			strings[key] = entry;
		}
	}
	return {
		...translations,
		locales: {
			...translations.locales,
			[language]: { enabled: options.enable || locale.enabled, strings },
		},
	};
}

/** The locale without translations of texts the form no longer has. */
export function pruneLocale(
	locale: FormLocale,
	strings: readonly TranslatableString[]
): FormLocale {
	const known = new Set(strings.map(({ key }) => key));
	return {
		...locale,
		strings: Object.fromEntries(
			Object.entries(locale.strings).filter(([key]) => known.has(key))
		),
	};
}

/** Moves a question's translations along when its field id changes. */
export function renameFieldInTranslations<T extends FormTranslations>(
	translations: T,
	oldId: string,
	newId: string,
	renameText: (text: string) => string
): T {
	if (!translations.locales) {
		return translations;
	}
	const from = fieldPrefix(oldId);
	const to = fieldPrefix(newId);
	const locales: Record<string, FormLocale> = {};
	for (const [language, locale] of Object.entries(translations.locales)) {
		const strings: Record<string, LocaleString> = {};
		for (const [key, entry] of Object.entries(locale.strings)) {
			const nextKey = key.startsWith(from) ? to + key.slice(from.length) : key;
			strings[nextKey] = { ...entry, text: renameText(entry.text) };
		}
		locales[language] = { ...locale, strings };
	}
	return { ...translations, locales };
}

/* -------------------------------------------------------------------------- */
/*                               Localizing a form                            */
/* -------------------------------------------------------------------------- */

type Lookup = (key: string) => string | undefined;

function localizeOptions(field: FormField, lookup: Lookup): FormField {
	const { type } = field;
	if (!(type === "select" || type === "multi_select")) {
		return field;
	}
	const options = fieldOptions(field).map((option) => {
		const label = lookup(`option/${option.id}`);
		return label ? { ...option, label } : option;
	});
	return type === "select"
		? { ...field, select: { options } }
		: { ...field, multi_select: { options } };
}

function localizeMatrix(field: FormField, lookup: Lookup): FormField {
	if (field.type !== "matrix") {
		return field;
	}
	const labels = (kind: string, texts: string[]) =>
		Object.fromEntries(
			texts.flatMap((text) => {
				const label = lookup(`${kind}/${textHash(text)}`);
				return label ? [[text, label]] : [];
			})
		);
	return {
		...field,
		column_labels: labels("column", (field.columns ?? []).map(String)),
		row_labels: labels("row", field.rows ?? []),
	};
}

function localizeField(field: FormField, lookup: Lookup): FormField {
	const next = localizeMatrix(localizeOptions({ ...field }, lookup), lookup);
	next.name = lookup("name") ?? field.name;
	next.source_name = field.name;
	const content = lookup("content");
	if (content) {
		next.content = content;
	}
	for (const [key] of FIELD_TEXTS) {
		const text = lookup(key);
		if (text) {
			next[key] = text;
		}
	}
	const alt = lookup("image_alt");
	if (alt) {
		next.image = { ...field.image, alt };
	}
	const error = lookup("error");
	if (error && field.validation) {
		next.validation = { ...field.validation, error_message: error };
	}
	const messages: Partial<Record<FileMessageKey, string>> = {};
	for (const key of FILE_MESSAGE_KEYS) {
		const text = lookup(`${FILE_MESSAGE_PREFIX}${key}`);
		if (text) {
			messages[key] = text;
		}
	}
	if (Object.keys(messages).length > 0) {
		next.file_messages = { ...field.file_messages, ...messages };
	}
	return next;
}

function lookupIn(locale: FormLocale | undefined, prefix = ""): Lookup {
	return (key) => {
		const text = locale?.strings[prefix + key]?.text;
		return text?.trim() ? text : undefined;
	};
}

/** The fields as a respondent reads them in `language`. Same ids, options and rows. */
export function localizeFields(
	form: LanguageSource,
	fields: FormField[],
	language: string
): FormField[] {
	const locale = form.translations.locales?.[language];
	if (language === form.language || !locale) {
		return fields;
	}
	return fields.map((field) =>
		localizeField(field, lookupIn(locale, fieldPrefix(field.id)))
	);
}

/**
 * The form in `language`. A text without a translation keeps the original.
 * A translation follows its own language's direction; the form's own
 * language keeps the owner's "right to left" setting.
 */
export function localizeForm<T extends LocalizableForm>(
	form: T,
	language: string
): T {
	const locale = form.translations.locales?.[language];
	if (language === form.language || !locale) {
		return form;
	}
	const lookup = lookupIn(locale);
	const next: T = {
		...form,
		language,
		layoutRtl: isRtlLanguage(language),
		properties: localizeFields(form, form.properties as FormField[], language),
	};
	for (const [key] of FORM_TEXTS) {
		const text = lookup(key);
		if (text) {
			Object.assign(next, { [key]: text });
		}
	}
	const nextButton = lookup(NEXT_BUTTON_KEY);
	if (nextButton) {
		next.translations = {
			...form.translations,
			focused_next_button_text: nextButton,
		};
	}
	for (const [key] of SEO_TEXTS) {
		const text = lookup(`seo/${key}`);
		if (text) {
			next.seoMeta = { ...next.seoMeta, [key]: text };
		}
	}
	return next;
}

/** One answer in the respondent's words: translated options, "Yes"/"No". */
function displayAnswer(
	field: FormField,
	value: unknown,
	dictionary: FormDictionary
): unknown {
	if (typeof value === "boolean") {
		return value ? dictionary.yes : dictionary.no;
	}
	if (field.type === "select" || field.type === "multi_select") {
		const labels = new Map(
			fieldOptions(field).map((o) => [o.name, o.label ?? o.name])
		);
		const labelOf = (item: unknown) => labels.get(String(item)) ?? item;
		return Array.isArray(value) ? value.map(labelOf) : labelOf(value);
	}
	if (field.type === "matrix" && value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>).map(([row, column]) => [
				field.row_labels?.[row] ?? row,
				field.column_labels?.[String(column)] ?? column,
			])
		);
	}
	return value;
}

/**
 * Answers as they should appear inside texts that mention them. For display
 * only: logic, validation and storage keep using the original values.
 */
export function displayAnswers(
	fields: FormField[],
	values: Record<string, unknown>,
	dictionary: FormDictionary = ENGLISH
): Record<string, unknown> {
	const out = { ...values };
	for (const field of fields) {
		const value = out[field.id];
		if (value !== undefined && value !== null && value !== "") {
			out[field.id] = displayAnswer(field, value, dictionary);
		}
	}
	return out;
}

/** `formatFieldValue` for a localized field: translated options, "Yes"/"No" in that language. */
export function formatTranslatedValue(
	field: FormField,
	raw: unknown,
	dictionary: FormDictionary,
	options: FormatOptions = {}
): DisplayValue {
	if (field.type === "checkbox" && formatFieldValue(field, raw) !== null) {
		return isCheckedAnswer(raw) ? dictionary.yes : dictionary.no;
	}
	const shown = displayAnswers([field], { [field.id]: raw }, dictionary);
	return formatFieldValue(field, shown[field.id], options);
}
