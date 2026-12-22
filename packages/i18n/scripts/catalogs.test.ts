import { describe, expect, test } from "bun:test";
import de from "../src/catalogs/de.json";
import es from "../src/catalogs/es.json";
import fr from "../src/catalogs/fr.json";
import it from "../src/catalogs/it.json";
import type { AppLocale } from "../src/locales";
import { type Catalog, parseMessage } from "../src/t";
import { extractTexts } from "./extract";

const CATALOGS: [AppLocale, Catalog][] = [
	["it", it],
	["fr", fr],
	["es", es],
	["de", de],
];
const TAG = /<\/?\d+>/g;
/** `{{link}}` and the like belong to the text: people type them as is. */
const MERGE_FIELD = /\{\{[^}]*\}\}/g;
/** An ICU quoted section: `'{'field_id'}'` shows braces, it's not a value. */
const QUOTED = /'[{}<>][^']*'/g;
const VALUE = /\{(\w+)(?=[,}])/g;

/** The values, tags and merge fields a message uses, each once. */
function parts(message: string): string[] {
	const plain = message.replace(MERGE_FIELD, "").replace(QUOTED, "");
	return [
		...new Set([
			...(message.match(MERGE_FIELD) ?? []),
			...(message.match(TAG) ?? []),
			...[...plain.matchAll(VALUE)].map((match) => `{${match[1]}}`),
		]),
	].sort();
}

function parses(message: string, locale: AppLocale): boolean {
	try {
		parseMessage(message, locale);
		return true;
	} catch {
		return false;
	}
}

const texts = await extractTexts();

describe.each(CATALOGS)("%s catalog", (locale, catalog) => {
	test("has exactly the app's texts (run `bun run i18n`)", () => {
		expect(Object.keys(catalog).sort()).toEqual([...texts].sort());
	});

	test("translates every text", () => {
		expect(texts.filter((text) => !catalog[text])).toEqual([]);
	});

	test("keeps the values, tags and merge fields", () => {
		const changed = Object.entries(catalog).filter(
			([text, translation]) =>
				translation && parts(text).join() !== parts(translation).join()
		);
		expect(changed).toEqual([]);
	});

	test("can be read as ICU wherever the English can", () => {
		const broken = Object.entries(catalog).filter(
			([text, translation]) =>
				translation && parses(text, "en") && !parses(translation, locale)
		);
		expect(broken).toEqual([]);
	});
});
