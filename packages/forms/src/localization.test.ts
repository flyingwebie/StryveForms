import { describe, expect, test } from "bun:test";
import { ENGLISH } from "./dictionary";
import { renameFieldIdReferences } from "./field-ids";
import {
	addTranslations,
	availableLanguages,
	displayAnswers,
	type FormLocale,
	type FormTranslations,
	localizeForm,
	parseAcceptLanguage,
	pruneLocale,
	resolveFormLanguage,
	stringsToTranslate,
	textHash,
	toLanguage,
	translatableStrings,
	translationStatus,
} from "./localization";
import { mentionHtml, resolveMentions } from "./mentions";
import {
	defaultFormSettings,
	type FormSettings,
	formSettingsSchema,
} from "./settings";
import type { FormField } from "./types";
import { validateSubmission } from "./validation";

const FIELDS: FormField[] = [
	{ id: "full_name", name: "Full name", placeholder: "Jane", type: "text" },
	{
		id: "color",
		name: "Colour",
		required: true,
		select: {
			options: [
				{ id: "r", name: "Red" },
				{ id: "7", name: "7" },
			],
		},
		type: "select",
	},
	{
		columns: ["Good", 5],
		id: "grid",
		name: "Rate us",
		required: true,
		rows: ["Service"],
		type: "matrix",
	},
	{ content: "<b>code</b>", id: "code", name: "Code", type: "nf-code" },
	{ content: "<p>Hello</p>", id: "intro", name: "Text", type: "nf-text" },
];

function translate(
	strings: Record<string, string>,
	enabled = true
): FormLocale {
	return {
		enabled,
		strings: Object.fromEntries(
			Object.entries(strings).map(([key, text]) => [key, { source: "x", text }])
		),
	};
}

function formWith(locales: Record<string, FormLocale>): FormSettings {
	return {
		...defaultFormSettings(),
		properties: FIELDS as FormSettings["properties"],
		title: "Contact",
		translations: { locales },
	};
}

const ITALIAN = translate({
	"field/color/option/r": "Rosso",
	"field/full_name/name": "Nome e cognome",
	[`field/grid/column/${textHash("Good")}`]: "Buono",
	[`field/grid/row/${textHash("Service")}`]: "Servizio",
	title: "Contatti",
});

describe("languages", () => {
	test("regional tags count as their language", () => {
		expect(toLanguage("it-IT")).toBe("it");
		expect(toLanguage("zh_Hant_TW")).toBe("zh");
		expect(toLanguage("xx")).toBeNull();
		expect(toLanguage(null)).toBeNull();
	});

	test("Accept-Language is sorted by weight", () => {
		expect(parseAcceptLanguage("en;q=0.5, it-IT, *;q=0.1, fr;q=0.8")).toEqual([
			"it-IT",
			"fr",
			"en",
		]);
		expect(parseAcceptLanguage("de;q=0")).toEqual([]);
		expect(parseAcceptLanguage(undefined)).toEqual([]);
	});

	test("only enabled translations are available", () => {
		const form = formWith({ de: translate({}, false), it: ITALIAN });
		expect(availableLanguages(form)).toEqual(["en", "it"]);
	});

	test("a request beats the device, the device beats the default", () => {
		const form = formWith({ fr: translate({}), it: ITALIAN });
		expect(
			resolveFormLanguage(form, { preferred: ["it"], requested: "fr" })
		).toBe("fr");
		expect(resolveFormLanguage(form, { preferred: ["de", "it-CH"] })).toBe(
			"it"
		);
		// The form's own language counts too: English before Italian stays English.
		expect(resolveFormLanguage(form, { preferred: ["en-IE", "it"] })).toBe(
			"en"
		);
		expect(
			resolveFormLanguage(form, { preferred: ["ja"], requested: "ko" })
		).toBe("en");
	});

	test("automatic detection can be turned off", () => {
		const form = formWith({ it: ITALIAN });
		form.translations.auto_detect = false;
		expect(resolveFormLanguage(form, { preferred: ["it"] })).toBe("en");
		expect(resolveFormLanguage(form, { requested: "it" })).toBe("it");
	});
});

describe("translatable strings", () => {
	const strings = translatableStrings(formWith({}));
	const keys = strings.map((s) => s.key);

	test("covers questions, options, rows, text blocks and form messages", () => {
		expect(keys).toContain("title");
		expect(keys).toContain("field/full_name/placeholder");
		expect(keys).toContain("field/color/option/r");
		expect(keys).toContain(`field/grid/row/${textHash("Service")}`);
		expect(keys).toContain("field/intro/content");
		expect(keys).toContain("submittedText");
	});

	test("skips code, editor-only names and texts without words", () => {
		expect(keys.some((k) => k.startsWith("field/code/"))).toBe(false);
		expect(keys).not.toContain("field/intro/name");
		expect(keys).not.toContain("field/color/option/7");
		expect(keys).not.toContain(`field/grid/column/${textHash("5")}`);
	});

	test("AI fills gaps and stale texts but never a person's words", () => {
		const fresh = textHash("Full name");
		const locale: FormLocale = {
			enabled: true,
			strings: {
				"field/color/name": { edited: true, source: "old", text: "Tinta" },
				"field/full_name/name": { source: fresh, text: "Nome" },
				title: { source: "old", text: "Vecchio" },
			},
		};
		const todo = stringsToTranslate(strings, locale).map((s) => s.key);
		expect(todo).toContain("title");
		expect(todo).toContain("field/full_name/placeholder");
		expect(todo).not.toContain("field/color/name");
		expect(todo).not.toContain("field/full_name/name");
	});

	test("status", () => {
		const source = textHash("Hi");
		expect(translationStatus(undefined, "Hi")).toBe("missing");
		expect(translationStatus({ source, text: " " }, "Hi")).toBe("missing");
		expect(translationStatus({ source, text: "Ciao" }, "Hi")).toBe(
			"translated"
		);
		expect(translationStatus({ source, text: "Ciao" }, "Hey")).toBe("outdated");
		expect(
			translationStatus({ edited: true, source, text: "Ciao" }, "Hi")
		).toBe("edited");
	});

	test("pruning drops texts the form no longer has", () => {
		const locale = translate({ "field/gone/name": "Via", title: "Contatti" });
		expect(Object.keys(pruneLocale(locale, strings).strings)).toEqual([
			"title",
		]);
	});
});

describe("localizing a form", () => {
	const form = formWith({ ar: translate({ title: "اتصال" }), it: ITALIAN });
	const italian = localizeForm(form, "it");
	const fields = italian.properties as FormField[];

	test("translates texts and keeps the original where there's none", () => {
		expect(italian.title).toBe("Contatti");
		expect(italian.language).toBe("it");
		expect(fields[0]?.name).toBe("Nome e cognome");
		expect(fields[0]?.placeholder).toBe("Jane");
	});

	test("the form's own language is returned untouched", () => {
		expect(localizeForm(form, "en")).toBe(form);
	});

	test("right-to-left follows the shown language", () => {
		expect(localizeForm(form, "ar").layoutRtl).toBe(true);
		const rtl: FormSettings = { ...form, layoutRtl: true };
		expect(localizeForm(rtl, "it").layoutRtl).toBe(false);
	});

	test("answers keep the original option, row and column", () => {
		expect(fields[1]?.select?.options[0]).toEqual({
			id: "r",
			label: "Rosso",
			name: "Red",
		});
		const result = validateSubmission(fields, {
			color: "Red",
			grid: { Service: "Good" },
		});
		expect(result.valid).toBe(true);
		expect(result.data).toEqual({ color: "Red", grid: { Service: "Good" } });
	});

	test("errors use the given dictionary and the translated row", () => {
		const { errors } = validateSubmission(
			fields,
			{ grid: { Service: "Nope" } },
			{
				dictionary: {
					...ENGLISH,
					errorAnswer: "Scegli una risposta.",
					errorRowInvalid: "Risposta non valida per “{row}”.",
				},
			}
		);
		expect(errors).toEqual({
			color: "Scegli una risposta.",
			grid: "Risposta non valida per “Servizio”.",
		});
	});

	test("mentions show the translated option", () => {
		const html = mentionHtml({ id: "color", name: "Colour" });
		const values = displayAnswers(fields, { color: "Red" });
		expect(resolveMentions(html, values)).toBe("Rosso");
	});

	test("the result still passes the settings rules", () => {
		expect(formSettingsSchema.safeParse(form).success).toBe(true);
	});
});

test("changing a field id keeps its translations", () => {
	const mention = mentionHtml({ id: "full_name", name: "Full name" });
	const form = formWith({
		it: translate({
			"field/full_name/name": "Nome",
			submittedText: `<p>Grazie ${mention}</p>`,
		}),
	});
	const { translations } = renameFieldIdReferences(form, "full_name", "who");
	const strings = translations.locales?.it?.strings ?? {};
	expect(strings["field/who/name"]?.text).toBe("Nome");
	expect(strings["field/full_name/name"]).toBeUndefined();
	expect(strings.submittedText?.text).toContain('mention-field-id="who"');
});

describe("addTranslations", () => {
	const mine = { edited: true, source: "a", text: "Mio" };
	const translations: FormTranslations = {
		locales: { it: { enabled: false, strings: { title: mine } } },
	};
	const entries = {
		submitButtonText: { source: "b", text: "Invia" },
		title: { source: "a", text: "IA" },
	};

	test("keeps what a person wrote and adds the rest", () => {
		const next = addTranslations(translations, "it", entries);
		expect(next.locales?.it).toEqual({
			enabled: false,
			strings: { submitButtonText: entries.submitButtonText, title: mine },
		});
	});

	test("replaces a person's text only when asked to", () => {
		const next = addTranslations(translations, "it", entries, {
			enable: true,
			overwrite: true,
		});
		expect(next.locales?.it?.strings.title).toEqual(entries.title);
		expect(next.locales?.it?.enabled).toBe(true);
	});

	test("does nothing for a language that was removed meanwhile", () => {
		expect(addTranslations(translations, "fr", entries)).toBe(translations);
	});
});
