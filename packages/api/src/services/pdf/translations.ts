/**
 * PDFs in the respondent's language. A template's own texts are translated
 * per zone in `settings.translations`; question labels, text blocks and
 * answers follow the form's translations, and the standard page number the
 * built-in dictionary. A language can also use another template altogether,
 * e.g. when an uploaded PDF exists in two languages.
 *
 * Pure and isomorphic, like ./model: the server renders with it, the editor
 * lists what there is to translate.
 */

import type { FormDictionary } from "@StryveForms/forms/dictionary";
import { emailTextHash } from "@StryveForms/forms/email-translations";
import {
	isRtlLanguage,
	type LocaleString,
	type TranslationStatus,
} from "@StryveForms/forms/localization";
import { MENTION_SPAN, stripHtml } from "@StryveForms/forms/mentions";
import type { FormField } from "@StryveForms/forms/types";

import {
	DEFAULT_PAGE_NUMBER_PATTERN,
	type PdfLocale,
	type PdfZone,
	pdfTemplateSettingsSchema,
} from "./model";

/** Languages whose letters the bundled PDF font (DejaVu Sans) doesn't have. */
const UNDRAWABLE_LANGUAGES: ReadonlySet<string> = new Set([
	"bn",
	"hi",
	"ja",
	"ko",
	"mr",
	"pa",
	"ta",
	"te",
	"ur",
	"zh",
]);

export function canDrawLanguage(language: string): boolean {
	return !UNDRAWABLE_LANGUAGES.has(language);
}

/** The translations in a template's `settings`; none when they're malformed. */
export function pdfTranslations(settings: unknown): Record<string, PdfLocale> {
	const parsed = pdfTemplateSettingsSchema.safeParse(settings);
	return parsed.success ? (parsed.data.translations ?? {}) : {};
}

/** Where a text's translation comes from while nobody wrote one for the PDF itself. */
type AutomaticSource =
	| { field: FormField; kind: "content" | "name" }
	| { kind: "pageNumber" };

/** One text on the template that can be translated. */
export interface PdfText {
	/** Translated with the form (or built in) unless someone writes their own. */
	automatic: boolean;
	/** Rich text, possibly with @mentions. */
	html: boolean;
	page: number;
	source: string;
	type: "link" | "pagenumber" | "static";
	zoneId: string;
}

const HAS_LETTER = /\p{L}/u;
const PLACEHOLDERS = /\{\w+\}/g;

function hasWords(content: string): boolean {
	return HAS_LETTER.test(
		stripHtml(content.replace(MENTION_SPAN, "")).replace(PLACEHOLDERS, "")
	);
}

function zoneText(zone: PdfZone): string {
	return zone.type === "pagenumber"
		? zone.content?.trim() || DEFAULT_PAGE_NUMBER_PATTERN
		: (zone.content ?? "");
}

function automaticSource(
	zone: PdfZone,
	fields: FormField[]
): AutomaticSource | null {
	const content = zoneText(zone);
	if (zone.type === "pagenumber") {
		return content === DEFAULT_PAGE_NUMBER_PATTERN
			? { kind: "pageNumber" }
			: null;
	}
	if (zone.type !== "static") {
		return null;
	}
	const text = stripHtml(content);
	for (const field of fields) {
		// Labels of older templates don't carry their question's id.
		if (zone.fieldId && zone.fieldId !== field.id) {
			continue;
		}
		if (field.type === "nf-text") {
			if (zone.fieldId && stripHtml(field.content ?? "") === text) {
				return { field, kind: "content" };
			}
		} else if (stripHtml(field.name) === text) {
			return { field, kind: "name" };
		}
	}
	return null;
}

/** Every text on the template that can be translated, in reading order. */
export function pdfTexts(zones: PdfZone[], fields: FormField[]): PdfText[] {
	const out: PdfText[] = [];
	for (const zone of zones) {
		const { type } = zone;
		if (!(type === "static" || type === "link" || type === "pagenumber")) {
			continue;
		}
		const source = zoneText(zone);
		if (hasWords(source)) {
			out.push({
				automatic: automaticSource(zone, fields) !== null,
				html: type !== "pagenumber",
				page: zone.page,
				source,
				type,
				zoneId: zone.id,
			});
		}
	}
	const position = new Map(zones.map((zone) => [zone.id, zone.y]));
	return out.sort(
		(a, b) =>
			a.page - b.page ||
			(position.get(a.zoneId) ?? 0) - (position.get(b.zoneId) ?? 0)
	);
}

/** Fingerprint of a zone's text; ignores how the editor writes its formatting. */
export const pdfTextHash = emailTextHash;

export function pdfTextStatus(
	entry: LocaleString | undefined,
	source: string
): TranslationStatus {
	if (!entry?.text.trim()) {
		return "missing";
	}
	if (entry.source !== pdfTextHash(source)) {
		return "outdated";
	}
	return entry.edited ? "edited" : "translated";
}

/**
 * Whether the template can go out in a language: someone translated it, or
 * there's nothing on it that needs a person. Otherwise it stays the original,
 * so a contract never ends up half in one language and half in another.
 */
export function isPdfTranslated(
	template: { settings: unknown; sourceFileKey: string | null; zones: unknown },
	fields: FormField[],
	language: string
): boolean {
	const locale = pdfTranslations(template.settings)[language];
	const zones = template.zones as PdfZone[];
	const known = new Set(zones.map((zone) => zone.id));
	const translated = Object.entries(locale?.strings ?? {}).some(
		([zoneId, entry]) => known.has(zoneId) && entry.text.trim() !== ""
	);
	return (
		translated ||
		(!template.sourceFileKey &&
			pdfTexts(zones, fields).every((text) => text.automatic))
	);
}

/**
 * Lines start on the other side when the language reads the other way. Centred
 * text and text set to the far edge stay put, and so do uploaded PDFs, where
 * every zone sits next to something printed on the page.
 */
export function alignZonesForLanguage(
	zones: PdfZone[],
	{ from, to }: { from: string; to: string }
): PdfZone[] {
	if (isRtlLanguage(from) === isRtlLanguage(to)) {
		return zones;
	}
	const [start, newStart] = isRtlLanguage(to)
		? (["left", "right"] as const)
		: (["right", "left"] as const);
	return zones.map((zone) =>
		zone.style.align === start
			? { ...zone, style: { ...zone.style, align: newStart } }
			: zone
	);
}

/** The zones with their texts in another language; untranslated ones stay as they are. */
export function localizeZones(
	zones: PdfZone[],
	{
		dictionary,
		fields,
		localizedFields,
		strings,
	}: {
		dictionary: FormDictionary;
		/** The form's fields in its own language, to recognise question labels. */
		fields: FormField[];
		localizedFields: FormField[];
		strings: Record<string, LocaleString>;
	}
): PdfZone[] {
	const localizedById = new Map(localizedFields.map((f) => [f.id, f]));
	return zones.map((zone) => {
		const own = strings[zone.id]?.text;
		if (own?.trim()) {
			return { ...zone, content: own };
		}
		const automatic = automaticSource(zone, fields);
		if (!automatic) {
			return zone;
		}
		if (automatic.kind === "pageNumber") {
			return {
				...zone,
				content: dictionary.pageOf.replace("{current}", "{n}"),
			};
		}
		const field = localizedById.get(automatic.field.id);
		return { ...zone, content: field?.[automatic.kind] ?? zone.content };
	});
}
