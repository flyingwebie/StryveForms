/**
 * The app's texts in the reader's language.
 *
 * The English text is the key: `t("Save changes")`. Values and plurals use ICU
 * syntax: `t("{count, plural, one {# form} other {# forms}}", { count })`.
 * `tr()` is the same for sentences with elements inside:
 * `tr("Read the <0>guide</0>", { 0: (text) => <a href="…">{text}</a> })`.
 *
 * In the browser the catalog is loaded before any app code runs (see
 * `apps/web/src/client.tsx`) and picking another language reloads the page, so
 * `t()` is safe in constants too. The server handles several readers at once:
 * there, only call it while rendering. A text without a translation stays
 * English. After adding one, run `bun run i18n`.
 */
import { IntlMessageFormat } from "intl-messageformat";
import { createElement, Fragment, type ReactNode } from "react";
import type { AppLocale } from "./locales";

export type Catalog = Record<string, string>;
export type MessageValue = Date | boolean | number | string | null | undefined;
type RichValue = ((chunks: ReactNode) => ReactNode) | ReactNode | Date;

interface Source {
	catalog: (locale: AppLocale) => Catalog | undefined;
	locale: () => AppLocale;
}

let source: Source = { catalog: () => undefined, locale: () => "en" };

export function configureI18n(next: Source) {
	source = next;
}

/** The language the app is shown in right now. */
export function appLocale(): AppLocale {
	return source.locale();
}

const formats = new Map<string, IntlMessageFormat>();
const NUMBERED_TAG = /<(\/?)(\d+)>/g;

/** ICU tag names can't start with a digit, so `<0>` is read as `<tag0>`. */
export function parseMessage(
	message: string,
	locale: AppLocale
): IntlMessageFormat {
	return new IntlMessageFormat(
		message.replace(NUMBERED_TAG, "<$1tag$2>"),
		locale
	);
}

function formatter(locale: AppLocale, message: string): IntlMessageFormat {
	const key = `${locale}:${message}`;
	let format = formats.get(key);
	if (!format) {
		format = parseMessage(message, locale);
		formats.set(key, format);
	}
	return format;
}

function lookup(message: string): { locale: AppLocale; text: string } {
	const locale = source.locale();
	const text = source.catalog(locale)?.[message];
	return text ? { locale, text } : { locale: "en", text: message };
}

/** The text in the reader's language. Without values it's returned as is. */
export function t(
	message: string,
	values?: Record<string, MessageValue>
): string {
	const { locale, text } = lookup(message);
	return values ? String(formatter(locale, text).format(values)) : text;
}

/**
 * Marks a text for translation without translating it yet. For constants of
 * pages that also render on the server: call `t()` on them while rendering.
 */
export function msg(message: string): string {
	return message;
}

/** The parts as one node, so React doesn't ask for keys. */
function join(parts: ReactNode[]): ReactNode {
	return parts.length === 1
		? parts[0]
		: createElement(Fragment, null, ...parts);
}

/** Like `t()`, for a sentence with elements in it. */
export function tr(
	message: string,
	values: Record<string, RichValue>
): ReactNode {
	const { locale, text } = lookup(message);
	const wrapped = Object.fromEntries(
		Object.entries(values).map(([name, value]) =>
			typeof value === "function"
				? [`tag${name}`, (chunks: ReactNode[]) => value(join(chunks))]
				: [name, value]
		)
	);
	const parts = formatter(locale, text).format(
		wrapped as Parameters<
			typeof IntlMessageFormat.prototype.format<ReactNode>
		>[0]
	) as ReactNode | ReactNode[];
	return Array.isArray(parts) ? join(parts) : parts;
}
