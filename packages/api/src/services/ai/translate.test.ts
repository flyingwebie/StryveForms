import { mentionHtml } from "@StryveForms/forms/mentions";
import { describe, expect, test } from "bun:test";
import {
	maskMarkup,
	parseReply,
	type TranslateItem,
	translateItems,
	unmaskMarkup,
} from "./translate";

const LANGUAGES = { from: "English", to: "Italian" };
const MENTION = mentionHtml({ id: "name", name: "Name" });

function item(key: string, source: string, html = false): TranslateItem {
	return { html, key, label: "Question", source };
}

describe("markup protection", () => {
	test("tags, mentions and placeholders become tokens and come back", () => {
		const source = `<p>Hi ${MENTION}, <strong>thanks</strong> {{link}}</p>`;
		const masked = maskMarkup(source, true);
		expect(masked.text).toBe("[[1]]Hi [[2]], [[3]]thanks[[4]] [[5]][[6]]");
		expect(
			unmaskMarkup(
				"[[1]][[3]]Grazie[[4]] [[2]] [[5]][[6]]",
				masked,
				source,
				true
			)
		).toBe(`<p><strong>Grazie</strong> ${MENTION} {{link}}</p>`);
	});

	test("plain text keeps its angle brackets as text", () => {
		const source = "Age < 18 or > 65?";
		const masked = maskMarkup(source, false);
		expect(masked.tokens).toEqual([]);
		expect(unmaskMarkup("Età < 18 o > 65?", masked, source, false)).toBe(
			"Età < 18 o > 65?"
		);
	});

	test("refuses lost, repeated, unknown or misplaced tokens", () => {
		const source = "<b>Hi</b> there";
		const masked = maskMarkup(source, true);
		for (const bad of [
			"[[1]]Ciao",
			"[[1]]Ciao[[2]][[2]]",
			"[[1]]Ciao[[3]]",
			"[[2]]Ciao[[1]]",
			"  ",
		]) {
			expect(unmaskMarkup(bad, masked, source, true)).toBeNull();
		}
	});

	test("the model can't add HTML of its own", () => {
		const source = "<p>Hi</p>";
		expect(
			unmaskMarkup(
				"[[1]]Ciao <script>alert(1)</script>[[2]]",
				maskMarkup(source, true),
				source,
				true
			)
		).toBe("<p>Ciao &lt;script&gt;alert(1)&lt;/script&gt;</p>");
	});
});

describe("replies", () => {
	test("reads JSON with or without wrapping", () => {
		expect(parseReply('{"1":"Ciao"}')).toEqual({ "1": "Ciao" });
		expect(parseReply('```json\n{"1":"Ciao"}\n```')).toEqual({ "1": "Ciao" });
		expect(parseReply('Here you go: {"1":"Ciao","2":3}')).toEqual({
			"1": "Ciao",
		});
		expect(parseReply("Sorry, I can't.")).toEqual({});
	});

	test("asks again only for the texts that came back broken", async () => {
		const prompts: string[] = [];
		const replies = ['{"1":"Nome"}', '{"1":"Email"}'];
		const result = await translateItems(
			(prompt) => {
				prompts.push(prompt);
				return Promise.resolve(replies[prompts.length - 1] ?? "");
			},
			[item("a", "Name"), item("b", "Mail")],
			LANGUAGES,
			"Contact"
		);
		expect(result).toEqual({
			failed: [],
			translations: { a: "Nome", b: "Email" },
		});
		expect(prompts[1]).toContain("Mail");
		expect(prompts[1]).not.toContain('"Name"');
	});

	test("reports what still fails", async () => {
		const result = await translateItems(
			() => Promise.resolve("no"),
			[item("a", "Name")],
			LANGUAGES,
			"Contact"
		);
		expect(result).toEqual({ failed: ["a"], translations: {} });
	});
});
