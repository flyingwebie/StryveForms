/**
 * Brings the catalogs in line with the code: adds new texts (empty, so they
 * show in English until someone translates them) and drops unused ones.
 * Run it with `bun run i18n`.
 */
import { join } from "node:path";
import { APP_LOCALES } from "../src/locales";
import type { Catalog } from "../src/t";
import { extractTexts } from "./extract";

const texts = await extractTexts();
const report = await Promise.all(
	APP_LOCALES.filter((locale) => locale !== "en").map(async (locale) => {
		const file = Bun.file(
			join(import.meta.dir, `../src/catalogs/${locale}.json`)
		);
		const current: Catalog = await file.json();
		const next = Object.fromEntries(
			texts.map((text) => [text, current[text] ?? ""])
		);
		await Bun.write(file, `${JSON.stringify(next, null, 2)}\n`);
		const missing = texts.filter((text) => !next[text]).length;
		return `${locale}: ${texts.length} texts, ${missing} to translate`;
	})
);
process.stdout.write(`${report.join("\n")}\n`);
