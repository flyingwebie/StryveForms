import { parseAcceptLanguage } from "@StryveForms/forms/localization";
import de from "@StryveForms/i18n/catalogs/de";
import es from "@StryveForms/i18n/catalogs/es";
import fr from "@StryveForms/i18n/catalogs/fr";
import it from "@StryveForms/i18n/catalogs/it";
import {
	type AppLocale,
	LOCALE_COOKIE,
	readCookie,
	resolveAppLocale,
} from "@StryveForms/i18n/locales";
import { type Catalog, configureI18n } from "@StryveForms/i18n/t";
import { getRequest } from "@tanstack/react-start/server";

const CATALOGS: Partial<Record<AppLocale, Catalog>> = { de, es, fr, it };
const perRequest = new WeakMap<Request, AppLocale>();

/** The same choice the browser makes in `loadAppLocale`, from the request being rendered. */
function requestLocale(): AppLocale {
	let request: Request;
	try {
		request = getRequest();
	} catch {
		return "en"; // Not rendering a page.
	}
	let locale = perRequest.get(request);
	if (!locale) {
		const picked = readCookie(request.headers.get("cookie"), LOCALE_COOKIE);
		const isPublicForm = new URL(request.url).pathname.startsWith("/forms/");
		const browser = isPublicForm
			? []
			: parseAcceptLanguage(request.headers.get("accept-language"));
		locale = resolveAppLocale(picked, browser);
		perRequest.set(request, locale);
	}
	return locale;
}

/** Makes `t()` answer in the language of the request being rendered. */
export function configureServerI18n() {
	configureI18n({
		catalog: (locale) => CATALOGS[locale],
		locale: requestLocale,
	});
}
