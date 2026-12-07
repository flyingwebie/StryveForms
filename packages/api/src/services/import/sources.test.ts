import { describe, expect, it } from "bun:test";

import { mergeJotformRuns, mergeOpnformRuns } from "./sources";

const options = { files: true, integrations: true, submissions: true };

describe("mergeOpnformRuns", () => {
	it("adds forms from a second import of the same workspace", () => {
		const first = mergeOpnformRuns([], {
			options: { ...options, keepSlugs: true },
			selections: [
				{ formIds: [1], sourceWorkspaceId: 7, targetWorkspaceId: "ws" },
			],
		});
		const second = mergeOpnformRuns(first, {
			options: { ...options, keepSlugs: true },
			selections: [
				{ formIds: [1, 2], sourceWorkspaceId: 7, targetWorkspaceId: "ws" },
				{ formIds: [9], sourceWorkspaceId: 8, targetWorkspaceId: "new" },
			],
		});
		expect(second).toHaveLength(1);
		expect(second[0]?.selections).toEqual([
			{ formIds: [1, 2], sourceWorkspaceId: 7, targetWorkspaceId: "ws" },
			{ formIds: [9], sourceWorkspaceId: 8, targetWorkspaceId: "new" },
		]);
	});
});

describe("mergeJotformRuns", () => {
	it("keeps one run per target workspace", () => {
		const runs = mergeJotformRuns(
			[{ formIds: ["a", "b"], options, targetWorkspaceId: "ws1" }],
			{ formIds: ["c"], options, targetWorkspaceId: "ws1" }
		);
		expect(runs).toEqual([
			{ formIds: ["a", "b", "c"], options, targetWorkspaceId: "ws1" },
		]);
	});

	it("moves a form re-imported into another workspace", () => {
		const runs = mergeJotformRuns(
			[{ formIds: ["a", "b"], options, targetWorkspaceId: "ws1" }],
			{ formIds: ["b"], options, targetWorkspaceId: "ws2" }
		);
		expect(runs).toEqual([
			{ formIds: ["a"], options, targetWorkspaceId: "ws1" },
			{ formIds: ["b"], options, targetWorkspaceId: "ws2" },
		]);
	});
});
