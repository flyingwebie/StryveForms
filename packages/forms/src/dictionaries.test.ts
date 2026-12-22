import { describe, expect, test } from "bun:test";
import { getDictionary } from "./dictionaries";
import { ENGLISH, type FormDictionary } from "./dictionary";
import { LANGUAGES } from "./settings";

const PLACEHOLDERS = /\{+\w+\}+/g;

function placeholders(text: string): string[] {
	return (text.match(PLACEHOLDERS) ?? []).sort();
}

describe("built-in form texts", () => {
	test.each(LANGUAGES.map((l) => [l]))("%s is complete", (language) => {
		const dictionary = getDictionary(language);
		expect(Object.keys(dictionary).sort()).toEqual(Object.keys(ENGLISH).sort());
		if (language !== "en") {
			expect(dictionary.submit).not.toBe(ENGLISH.submit);
		}
		for (const key of Object.keys(ENGLISH) as (keyof FormDictionary)[]) {
			expect(dictionary[key].trim()).not.toBe("");
			expect([key, placeholders(dictionary[key])]).toEqual([
				key,
				placeholders(ENGLISH[key]),
			]);
		}
	});

	test("an unknown language falls back to English", () => {
		expect(getDictionary("xx")).toBe(ENGLISH);
		expect(getDictionary(null)).toBe(ENGLISH);
	});
});
