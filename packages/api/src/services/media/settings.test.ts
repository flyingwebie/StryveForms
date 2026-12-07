import { describe, expect, test } from "bun:test";

import { resolveMediaSettings } from "./settings";

/** Uploaded photos are shrunk unless an admin turns it off. */
const IMAGE_DEFAULTS = {
	imageQuality: 80,
	maxImageDimension: 2048,
	optimizeImages: true,
	stripImageMetadata: true,
};

describe("resolveMediaSettings", () => {
	test("defaults to disabled/no key for a brand-new instance", () => {
		expect(resolveMediaSettings({})).toEqual({
			...IMAGE_DEFAULTS,
			unsplashAccessKeyEncrypted: null,
			unsplashEnabled: false,
		});
	});

	test("defaults for null/undefined agentSettings", () => {
		expect(resolveMediaSettings(null)).toEqual(resolveMediaSettings({}));
		expect(resolveMediaSettings(undefined)).toEqual(resolveMediaSettings({}));
	});

	test("reads the nested media subtree", () => {
		expect(
			resolveMediaSettings({
				media: { unsplashAccessKeyEncrypted: "cipher", unsplashEnabled: true },
			})
		).toEqual({
			...IMAGE_DEFAULTS,
			unsplashAccessKeyEncrypted: "cipher",
			unsplashEnabled: true,
		});
	});

	test("ignores an unrelated agentSettings shape instead of throwing", () => {
		expect(() =>
			resolveMediaSettings({ mcpEnabled: true, cliClientId: "cli_abc" })
		).not.toThrow();
		expect(
			resolveMediaSettings({ mcpEnabled: true, cliClientId: "cli_abc" })
		).toEqual({
			...IMAGE_DEFAULTS,
			unsplashAccessKeyEncrypted: null,
			unsplashEnabled: false,
		});
	});

	test("keeps an admin's image choices", () => {
		expect(
			resolveMediaSettings({
				media: { maxImageDimension: 1600, optimizeImages: false },
			})
		).toMatchObject({ maxImageDimension: 1600, optimizeImages: false });
	});

	test("ignores a malformed media subtree instead of throwing", () => {
		expect(() =>
			resolveMediaSettings({ media: { unsplashEnabled: "yes" } } as never)
		).not.toThrow();
	});
});
