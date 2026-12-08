import { describe, expect, it } from "bun:test";

import {
	detectOptionLists,
	formatResponsePreview,
	isAllowedAuthHeader,
	MAX_FETCHED_OPTIONS,
	mergeFetchedOptions,
	OptionSourceError,
	parseOptionSource,
	withoutOptionSource,
} from "./option-source";

const names = (body: string, type = "", source = {}) =>
	parseOptionSource(body, type, source).options.map((o) => o.name);

describe("parseOptionSource", () => {
	it("reads a JSON list of text and numbers", () => {
		expect(names('["Red", "Green", 3]')).toEqual(["Red", "Green", "3"]);
	});

	it("reads objects by common label keys or a chosen key", () => {
		expect(names('[{"name":"A"},{"label":"B"},{"id":1}]')).toEqual(["A", "B"]);
		expect(
			names('[{"code":"IE","title":"Ireland"}]', "", { label_key: "code" })
		).toEqual(["IE"]);
	});

	it("follows a path, or the only list in an object", () => {
		expect(
			names('{"data":{"items":["x","y"]}}', "", { path: "data.items" })
		).toEqual(["x", "y"]);
		expect(names('{"total":2,"results":["x","y"]}')).toEqual(["x", "y"]);
	});

	it("never walks into the prototype", () => {
		expect(() =>
			parseOptionSource('{"a":[1]}', "", { path: "__proto__" })
		).toThrow(OptionSourceError);
		expect(() =>
			parseOptionSource('[{"x":1}]', "", { label_key: "constructor" })
		).toThrow("No options");
	});

	it("reads plain text one option per line", () => {
		expect(names("One\r\nTwo\n\n  Three  \n", "text/plain")).toEqual([
			"One",
			"Two",
			"Three",
		]);
	});

	it("cleans names, drops repeats and caps length", () => {
		const result = parseOptionSource('["a\\u0000b", "a b", " ", {}]', "", {});
		expect(result.options).toEqual([{ name: "a b" }]);
		expect(result.skipped).toBe(3);
		expect(names(JSON.stringify(["x".repeat(500)]))[0]?.length).toBe(200);
	});

	it("keeps only https image links", () => {
		const body = JSON.stringify([
			{ img: "https://cdn.test/a.png", name: "A" },
			{ img: "javascript:alert(1)", name: "B" },
			{ img: "http://cdn.test/c.png", name: "C" },
		]);
		const { options } = parseOptionSource(body, "", { image_key: "img" });
		expect(options).toEqual([
			{ image: "https://cdn.test/a.png", name: "A" },
			{ name: "B" },
			{ name: "C" },
		]);
	});

	it("stops at the option limit", () => {
		const list = Array.from({ length: MAX_FETCHED_OPTIONS + 5 }, (_, i) => i);
		const result = parseOptionSource(JSON.stringify(list), "", {});
		expect(result.options.length).toBe(MAX_FETCHED_OPTIONS);
		expect(result.truncated).toBe(true);
	});

	it("explains bad responses", () => {
		expect(() => parseOptionSource("{oops", "application/json", {})).toThrow(
			"valid JSON"
		);
		expect(() => parseOptionSource('{"a":1}', "", {})).toThrow("isn't a list");
		expect(() => parseOptionSource("[]", "", {})).toThrow("No options");
	});
});

describe("mergeFetchedOptions", () => {
	it("keeps ids and images of unchanged options", () => {
		let n = 0;
		const merged = mergeFetchedOptions(
			[{ id: "keep", image: "https://x/a.png", name: "A" }],
			[{ name: "A" }, { image: "https://x/b.png", name: "B" }],
			() => {
				n += 1;
				return `new${n}`;
			}
		);
		expect(merged).toEqual([
			{ id: "keep", image: "https://x/a.png", name: "A" },
			{ id: "new1", image: "https://x/b.png", name: "B" },
		]);
	});
});

describe("withoutOptionSource", () => {
	it("removes the source from a field", () => {
		const field: Record<string, unknown> = {
			id: "f",
			options_source: { url: "https://x" },
		};
		expect(withoutOptionSource(field)).toEqual({ id: "f" });
	});
});

describe("detectOptionLists", () => {
	it("finds nested lists with their keys", () => {
		const body = JSON.stringify({
			data: { items: [{ id: 1, image: "x", name: "Apple" }] },
			meta: { tags: ["a", "b"] },
		});
		const lists = detectOptionLists(body, "application/json");
		expect(lists.map((l) => l.path)).toEqual(["data.items", "meta.tags"]);
		expect(lists[0]?.keys).toEqual(["id", "image", "name"]);
		expect(lists[1]?.count).toBe(2);
	});

	it("treats plain text as one list of lines", () => {
		const [list] = detectOptionLists("Red\nGreen\n\nBlue", "text/plain");
		expect(list).toMatchObject({ count: 3, path: "" });
	});

	it("finds nothing in invalid JSON", () => {
		expect(detectOptionLists("{oops", "application/json")).toEqual([]);
	});
});

describe("isAllowedAuthHeader", () => {
	it("accepts API key headers and refuses reserved ones", () => {
		expect(isAllowedAuthHeader("X-API-Key")).toBe(true);
		expect(isAllowedAuthHeader("Host")).toBe(false);
		expect(isAllowedAuthHeader("Cookie")).toBe(false);
		expect(isAllowedAuthHeader("Proxy-Authorization")).toBe(false);
		expect(isAllowedAuthHeader("Bad Header")).toBe(false);
	});
});

describe("formatResponsePreview", () => {
	it("indents JSON and cuts long text", () => {
		expect(formatResponsePreview('{"a":1}', "application/json").text).toBe(
			'{\n  "a": 1\n}'
		);
		expect(formatResponsePreview("abcdef", "text/plain", 3)).toEqual({
			text: "abc",
			truncated: true,
		});
	});
});
