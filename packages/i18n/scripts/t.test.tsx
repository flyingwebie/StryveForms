import { afterEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { AppLocale } from "../src/locales";
import { type Catalog, configureI18n, t, tr } from "../src/t";

const use = (locale: AppLocale, catalog: Catalog) =>
	configureI18n({ catalog: () => catalog, locale: () => locale });

afterEach(() => use("en", {}));

describe("t", () => {
	test("returns the translation, or the English when there's none", () => {
		use("it", { Cancel: "", Save: "Salva" });
		expect(t("Save")).toBe("Salva");
		expect(t("Cancel")).toBe("Cancel");
		expect(t("Missing")).toBe("Missing");
	});

	test("formats plurals", () => {
		const message = "{count, plural, one {# form} other {# forms}}";
		use("it", {
			[message]: "{count, plural, one {# modulo} other {# moduli}}",
		});
		expect(t(message, { count: 1 })).toBe("1 modulo");
		expect(t(message, { count: 3 })).toBe("3 moduli");
	});

	test("leaves braces and angle brackets alone without values", () => {
		expect(t("I accept the {{link}} at /forms/<slug>")).toBe(
			"I accept the {{link}} at /forms/<slug>"
		);
	});
});

describe("tr", () => {
	test("puts the elements where the translation has them", () => {
		use("de", {
			"Read the <0>guide</0> by {name}": "{name}s <0>Anleitung</0> lesen",
		});
		expect(
			renderToStaticMarkup(
				tr("Read the <0>guide</0> by {name}", {
					0: (text) => <b>{text}</b>,
					name: "Ada",
				})
			)
		).toBe("Adas <b>Anleitung</b> lesen");
	});
});
