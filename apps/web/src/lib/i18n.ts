import {
	type AppLocale,
	LOCALE_COOKIE,
	readCookie,
	resolveAppLocale,
	toAppLocale,
} from "@StryveForms/i18n/locales";
import { appLocale, type Catalog, configureI18n } from "@StryveForms/i18n/t";
import type { Locale } from "date-fns";
import { setDefaultOptions } from "date-fns/setDefaultOptions";

type Translated = Exclude<AppLocale, "en">;

const CATALOGS: Record<Translated, () => Promise<[Catalog, Locale]>> = {
	de: async () => [
		(await import("@StryveForms/i18n/catalogs/de")).default,
		(await import("date-fns/locale/de")).de,
	],
	es: async () => [
		(await import("@StryveForms/i18n/catalogs/es")).default,
		(await import("date-fns/locale/es")).es,
	],
	fr: async () => [
		(await import("@StryveForms/i18n/catalogs/fr")).default,
		(await import("date-fns/locale/fr")).fr,
	],
	it: async () => [
		(await import("@StryveForms/i18n/catalogs/it")).default,
		(await import("date-fns/locale/it")).it,
	],
};

const YEAR_SECONDS = 31_536_000;

/**
 * Public forms have their own languages. Their visitors shouldn't download the
 * app's texts, except people who picked an app language: they see the owner's
 * notices above a draft.
 */
function isPublicForm(): boolean {
	return window.location.pathname.startsWith("/forms/");
}

/** The language picked in the app, or null when it follows the browser. */
export function pickedLocale(): AppLocale | null {
	return toAppLocale(readCookie(document.cookie, LOCALE_COOKIE));
}

/**
 * Loads the reader's language. Runs before anything else in the browser, so
 * texts in constants are translated too.
 */
export async function loadAppLocale(): Promise<void> {
	const picked = pickedLocale();
	const locale =
		picked || !isPublicForm()
			? resolveAppLocale(picked, navigator.languages)
			: "en";
	if (locale === "en") {
		return;
	}
	try {
		const [catalog, dates] = await CATALOGS[locale]();
		configureI18n({ catalog: () => catalog, locale: () => locale });
		setDefaultOptions({ locale: dates });
	} catch {
		// The app works in English when the file can't be loaded.
	}
}

/** Switches the app's language; null follows the browser again. Reloads the page. */
export function pickLocale(locale: AppLocale | null) {
	const maxAge = locale ? YEAR_SECONDS : 0;
	// biome-ignore lint/suspicious/noDocumentCookie: the server reads it too, and Safari has no Cookie Store for this
	document.cookie = `${LOCALE_COOKIE}=${locale ?? ""}; path=/; max-age=${maxAge}; samesite=lax`;
	window.location.reload();
}

/** For dates and numbers: the reader's own regional format when it's the app's language. */
export function dateLocale(): string {
	const locale = appLocale();
	if (typeof navigator === "undefined") {
		return locale;
	}
	return (
		navigator.languages.find((tag) => toAppLocale(tag) === locale) ?? locale
	);
}
