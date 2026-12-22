/**
 * Translations of one email notification: its subject and message in the
 * languages the form comes in. They live in `translations` on the
 * notification's own `data`, as `{ it: { subject: …, email_content: … } }`,
 * and are used when the respondent read the form in that language.
 */

import {
	isLanguage,
	type LocaleString,
	type TranslationStatus,
	textHash,
} from "./localization";
import { stripHtml } from "./mentions";

export const EMAIL_TEXT_KEYS = ["subject", "email_content"] as const;
export type EmailTextKey = (typeof EMAIL_TEXT_KEYS)[number];

/** One email in one language. A text that's missing is sent as the original. */
export type EmailLocale = Partial<Record<EmailTextKey, LocaleString>>;
export type EmailTranslations = Record<string, EmailLocale>;

const MEANINGFUL_ATTRIBUTE =
	/\b(?:href|src|mention-field-id)=(?:"[^"]*"|'[^']*')/g;

/**
 * Fingerprint of an email text's words, links, images and mentioned fields.
 * Editors and the sanitizer write the same formatting in slightly different
 * ways, which must not make a translation look out of date.
 */
export function emailTextHash(html: string): string {
	const attributes = html.match(MEANINGFUL_ATTRIBUTE) ?? [];
	return textHash([stripHtml(html), ...attributes].join("\n"));
}

export function emailTranslationStatus(
	entry: LocaleString | undefined,
	original: string
): TranslationStatus {
	if (!entry?.text.trim()) {
		return "missing";
	}
	if (entry.source !== emailTextHash(original)) {
		return "outdated";
	}
	return entry.edited ? "edited" : "translated";
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readEntry(value: unknown, original: string): LocaleString | null {
	const entry =
		typeof value === "string" ? { edited: true, text: value } : value;
	if (!(isRecord(entry) && typeof entry.text === "string")) {
		return null;
	}
	if (!entry.text.trim()) {
		return null;
	}
	return {
		...(entry.edited === true ? { edited: true } : {}),
		source:
			typeof entry.source === "string" ? entry.source : emailTextHash(original),
		text: entry.text,
	};
}

/**
 * The translations in a notification's `data`, without anything malformed or
 * empty. A plain string counts as a translation written by a person, so an
 * API client can send `{ it: { subject: "Grazie!" } }`.
 */
export function emailTranslations(
	data: Record<string, unknown>
): EmailTranslations {
	const out: EmailTranslations = {};
	if (!isRecord(data.translations)) {
		return out;
	}
	for (const [language, texts] of Object.entries(data.translations)) {
		if (!(isLanguage(language) && isRecord(texts))) {
			continue;
		}
		const locale: EmailLocale = {};
		for (const key of EMAIL_TEXT_KEYS) {
			const original = data[key];
			const entry = readEntry(
				texts[key],
				typeof original === "string" ? original : ""
			);
			if (entry) {
				locale[key] = entry;
			}
		}
		if (Object.keys(locale).length > 0) {
			out[language] = locale;
		}
	}
	return out;
}
