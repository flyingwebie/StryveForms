import { getDictionary } from "@StryveForms/forms/dictionaries";
import type { FormField } from "@StryveForms/forms/types";
import { describe, expect, it } from "bun:test";

import {
	autoZonesForFields,
	DEFAULT_PAGE_NUMBER_PATTERN,
	DEFAULT_VALUE_STYLE,
	type PdfZone,
} from "./model";
import {
	alignZonesForLanguage,
	canDrawLanguage,
	isPdfTranslated,
	localizeZones,
	pdfTextHash,
	pdfTextStatus,
	pdfTexts,
	pdfTranslations,
} from "./translations";

const fields: FormField[] = [
	{ id: "name", name: "Name", type: "text" },
	{ content: "<p>Be kind</p>", id: "intro", name: "Intro", type: "nf-text" },
];
const localizedFields: FormField[] = [
	{ id: "name", name: "Nome", type: "text" },
	{
		content: "<p>Sii gentile</p>",
		id: "intro",
		name: "Intro",
		type: "nf-text",
	},
];

const zone = (partial: Partial<PdfZone> & Pick<PdfZone, "id" | "type">) => ({
	h: 0.1,
	page: 0,
	style: DEFAULT_VALUE_STYLE,
	w: 0.3,
	x: 0.1,
	y: 0.1,
	...partial,
});

const heading = zone({ content: "<p>Receipt</p>", id: "h", type: "static" });
const pageNumber = zone({
	content: DEFAULT_PAGE_NUMBER_PATTERN,
	id: "p",
	type: "pagenumber",
	y: 0.9,
});
const automaticZones = [...autoZonesForFields(fields).zones, pageNumber];
const italian = (
	strings: Record<string, { source: string; text: string }>
) => ({
	translations: { it: { strings } },
});

describe("pdfTexts", () => {
	it("knows which texts follow the form and which need a person", () => {
		const texts = pdfTexts(
			[
				...automaticZones,
				heading,
				zone({ content: "Terms", id: "l", type: "link" }),
				zone({ content: "p. {n}", id: "own", type: "pagenumber" }),
				zone({ content: "12 €", id: "price", type: "static" }),
				zone({ id: "box", type: "rect" }),
			],
			fields
		);
		expect(texts.filter((t) => t.automatic).map((t) => t.source)).toEqual([
			"Name",
			"<p>Be kind</p>",
			DEFAULT_PAGE_NUMBER_PATTERN,
		]);
		expect(texts.filter((t) => !t.automatic).map((t) => t.zoneId)).toEqual([
			"h",
			"l",
			"own",
		]);
	});

	it("doesn't take a label someone rewrote for the question", () => {
		const renamed = zone({
			content: "Full name",
			fieldId: "name",
			id: "n",
			type: "static",
		});
		expect(pdfTexts([renamed], fields)[0]?.automatic).toBe(false);
	});
});

describe("isPdfTranslated", () => {
	const template = (
		zones: PdfZone[],
		settings: unknown = {},
		sourceFileKey: string | null = null
	) => ({ settings, sourceFileKey, zones });

	it("is true when everything follows the form", () => {
		expect(isPdfTranslated(template(automaticZones), fields, "it")).toBe(true);
	});

	it("keeps the original until someone translated the template", () => {
		const zones = [...automaticZones, heading];
		expect(isPdfTranslated(template(zones), fields, "it")).toBe(false);
		const settings = italian({ h: { source: "", text: "Ricevuta" } });
		expect(isPdfTranslated(template(zones, settings), fields, "it")).toBe(true);
		expect(isPdfTranslated(template(zones, settings), fields, "fr")).toBe(
			false
		);
	});

	it("keeps an uploaded PDF as it is, and ignores deleted zones", () => {
		expect(
			isPdfTranslated(template(automaticZones, {}, "file.pdf"), fields, "it")
		).toBe(false);
		const settings = italian({ gone: { source: "", text: "Ciao" } });
		expect(isPdfTranslated(template([heading], settings), fields, "it")).toBe(
			false
		);
	});
});

describe("localizeZones", () => {
	it("uses own translations first, then the form's, then the original", () => {
		const label = automaticZones.find((z) => z.content === "Name");
		const zones = [
			...automaticZones,
			heading,
			zone({ content: "Thanks", id: "t", type: "static" }),
		];
		const localize = (
			strings: Record<string, { source: string; text: string }>
		) =>
			localizeZones(zones, {
				dictionary: getDictionary("it"),
				fields,
				localizedFields,
				strings,
			}).flatMap((z) => (z.content ? [z.content] : []));
		expect(localize({ h: { source: "", text: "Ricevuta" } })).toEqual([
			"Nome",
			"<p>Sii gentile</p>",
			"Pagina {n} di {total}",
			"Ricevuta",
			"Thanks",
		]);
		expect(
			localize({ [label?.id ?? ""]: { source: "", text: "Cliente" } })[0]
		).toBe("Cliente");
	});
});

describe("alignZonesForLanguage", () => {
	const aligned = (align: "center" | "left" | "right") =>
		zone({
			id: align,
			style: { ...DEFAULT_VALUE_STYLE, align },
			type: "static",
		});
	const zones = [aligned("left"), aligned("center"), aligned("right")];
	const aligns = (from: string, to: string) =>
		alignZonesForLanguage(zones, { from, to }).map((z) => z.style.align);

	it("starts lines on the side the language reads from", () => {
		expect(aligns("en", "ar")).toEqual(["right", "center", "right"]);
		expect(aligns("ar", "en")).toEqual(["left", "center", "left"]);
		expect(aligns("en", "it")).toEqual(["left", "center", "right"]);
	});
});

describe("saved translations", () => {
	it("are ignored when malformed", () => {
		expect(pdfTranslations({ translations: { it: "Ciao" } })).toEqual({});
		expect(pdfTranslations(null)).toEqual({});
	});

	it("are out of date once the original changes", () => {
		const entry = { source: pdfTextHash("<p>Receipt</p>"), text: "Ricevuta" };
		expect(pdfTextStatus(entry, "<p>Receipt</p>")).toBe("translated");
		expect(pdfTextStatus({ ...entry, edited: true }, "Receipt")).toBe("edited");
		expect(pdfTextStatus(entry, "Invoice")).toBe("outdated");
		expect(pdfTextStatus(undefined, "Receipt")).toBe("missing");
	});
});

describe("canDrawLanguage", () => {
	it("knows which alphabets the PDF font lacks", () => {
		expect(["it", "de", "ru", "ar", "vi"].every(canDrawLanguage)).toBe(true);
		expect(["zh", "ja", "ko", "hi"].some(canDrawLanguage)).toBe(false);
	});
});
