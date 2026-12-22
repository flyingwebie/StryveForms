/** Languages of the app itself (dashboard, editor, settings). Forms have their own list. */
export const APP_LOCALES = ["en", "it", "fr", "es", "de"] as const;
export type AppLocale = (typeof APP_LOCALES)[number];

/** Each language in its own words, for the language picker. */
export const APP_LOCALE_NAMES: Record<AppLocale, string> = {
	de: "Deutsch",
	en: "English",
	es: "Español",
	fr: "Français",
	it: "Italiano",
};

/** Holds the language someone picked. Without it, the app follows the browser. */
export const LOCALE_COOKIE = "app-language";

const SUBTAG = /[-_]/;

export function toAppLocale(tag: string | null | undefined): AppLocale | null {
	const base = tag?.trim().split(SUBTAG)[0]?.toLowerCase();
	return APP_LOCALES.find((locale) => locale === base) ?? null;
}

/** The picked language, or the first one the browser asks for that the app has, or English. */
export function resolveAppLocale(
	picked: string | null | undefined,
	browser: readonly string[]
): AppLocale {
	const chosen = toAppLocale(picked);
	if (chosen) {
		return chosen;
	}
	for (const tag of browser) {
		const locale = toAppLocale(tag);
		if (locale) {
			return locale;
		}
	}
	return "en";
}

/** One cookie out of a `Cookie` header (or `document.cookie`). */
export function readCookie(
	cookies: string | null | undefined,
	name: string
): string | null {
	for (const part of cookies?.split(";") ?? []) {
		const [key, ...value] = part.trim().split("=");
		if (key === name) {
			return decodeURIComponent(value.join("="));
		}
	}
	return null;
}
