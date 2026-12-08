import { describe, expect, it } from "bun:test";

import { fileCountLimits, fileMessage } from "./file-messages";
import type { FormField } from "./types";
import { validateSubmission } from "./validation";

const base: FormField = { id: "f1", name: "Photos", type: "files" };

describe("fileMessage", () => {
	it("fills placeholders in the default wording", () => {
		expect(fileMessage(base, "too_many", { max: 3 })).toBe(
			"You can upload up to 3 files."
		);
	});

	it("uses the field's own wording when set", () => {
		const field = { ...base, file_messages: { too_few: "Need {min}+ pics" } };
		expect(fileMessage(field, "too_few", { min: 2 })).toBe("Need 2+ pics");
	});

	it("ignores blank custom wording", () => {
		const field = { ...base, file_messages: { required: "  " } };
		expect(fileMessage(field, "required")).toBe("Please upload a file.");
	});
});

describe("fileCountLimits", () => {
	it("is one file for a single-file question", () => {
		expect(fileCountLimits({ ...base, max_files: 5, min_files: 2 })).toEqual({
			max: 1,
		});
	});

	it("caps min at max", () => {
		expect(
			fileCountLimits({ ...base, max_files: 2, min_files: 4, multiple: true })
		).toEqual({ max: 2, min: 2 });
	});
});

describe("validateSubmission with file counts", () => {
	const field: FormField = {
		...base,
		file_messages: { too_many: "Max {max} please" },
		max_files: 2,
		min_files: 2,
		multiple: true,
	};

	it("rejects too few and too many files", () => {
		expect(validateSubmission([field], { f1: ["a.png"] }).errors.f1).toBe(
			"Please upload at least 2 files."
		);
		expect(
			validateSubmission([field], { f1: ["a.png", "b.png", "c.png"] }).errors.f1
		).toBe("Max 2 please");
	});

	it("accepts a count within the limits", () => {
		expect(
			validateSubmission([field], { f1: ["a.png", "b.png"] }).errors.f1
		).toBeUndefined();
	});

	it("uses the custom required message", () => {
		const required = {
			...field,
			file_messages: { required: "Add photos" },
			required: true,
		};
		expect(validateSubmission([required], {}).errors.f1).toBe("Add photos");
	});
});
