import { describe, expect, it } from "bun:test";

import {
	defaultFormSettings,
	describeSettingsIssues,
	type FormSettings,
	fitFormSettings,
	formSettingsSchema,
} from "./settings";

function broken(patch: Record<string, unknown>): FormSettings {
	return { ...defaultFormSettings(), ...patch } as FormSettings;
}

describe("fitFormSettings", () => {
	it("leaves valid settings untouched", () => {
		const settings = defaultFormSettings();
		expect(fitFormSettings(settings)).toBe(settings);
	});

	it("repairs what imports can store", () => {
		const fixed = fitFormSettings(
			broken({
				analytics: null,
				closesAt: "2024-01-01 00:00:00",
				color: "rgb(0,0,0)",
				maxSubmissionsCount: 0,
				properties: [{ id: "a", name: 42, type: "text" }],
				seoMeta: { page_description: "x".repeat(900) },
				settings: { layout: "sideways" },
				submitButtonText: "Send ".repeat(30),
				tags: Array.from({ length: 60 }, (_, i) => `t${i}`),
			})
		);
		expect(formSettingsSchema.safeParse(fixed).success).toBe(true);
		expect(fixed.submitButtonText?.length).toBe(50);
		expect(fixed.seoMeta.page_description?.length).toBe(500);
		expect(fixed.tags.length).toBe(50);
		expect(fixed.closesAt).toBeNull();
		expect(fixed.maxSubmissionsCount).toBeNull();
		expect(fixed.color).toBe(defaultFormSettings().color);
		expect(fixed.analytics).toEqual({});
		expect(fixed.settings.layout).toBeUndefined();
		expect(fixed.properties[0]?.name).toBe("42");
	});

	it("keeps long imported thank-you pages", () => {
		const html = `<p>${"x".repeat(50_000)}</p>`;
		expect(fitFormSettings(broken({ submittedText: html })).submittedText).toBe(
			html
		);
	});
});

describe("describeSettingsIssues", () => {
	it("names where each problem is", () => {
		const result = formSettingsSchema.safeParse(
			broken({ submitButtonText: "x".repeat(60) })
		);
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(describeSettingsIssues(result.error.issues)).toStartWith(
				"submitButtonText:"
			);
		}
	});
});
