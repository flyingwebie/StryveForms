import { describe, expect, it } from "bun:test";

import { jobNotices } from "./import-notices";

const at = "2026-12-07T11:42:51.000Z";

describe("jobNotices", () => {
	it("reads the code on a log line", () => {
		expect(
			jobNotices([
				{ at, code: "jotform_files_locked", level: "warn", message: "x" },
				{ at, code: "jotform_files_locked", level: "warn", message: "y" },
			])
		).toEqual(["jotform_files_locked"]);
	});

	it("recognises imports logged before codes existed", () => {
		expect(
			jobNotices([
				{
					at,
					level: "warn",
					message:
						"Couldn't copy file IMG_20240729_230523.jpg: JotForm refused the download. If your account requires signing in to view uploaded files, turn that off for the import and run it again.",
				},
			])
		).toEqual(["jotform_files_locked"]);
	});

	it("is empty for an import without problems", () => {
		expect(
			jobNotices([{ at, level: "info", message: "Import finished" }])
		).toEqual([]);
	});
});
