import { describe, expect, it } from "bun:test";

import { mergeTags } from "./form";

describe("mergeTags", () => {
	it("adds new tags and removes old ones", () => {
		expect(mergeTags(["A", "B"], ["C"], ["a"])).toEqual(["B", "C"]);
	});

	it("de-duplicates case-insensitively, keeping the first spelling", () => {
		expect(mergeTags(["Research"], ["research", "2026"], [])).toEqual([
			"Research",
			"2026",
		]);
	});

	it("lets a tag be removed and re-added in one go", () => {
		expect(mergeTags(["X"], ["x"], ["X"])).toEqual(["x"]);
	});
});
