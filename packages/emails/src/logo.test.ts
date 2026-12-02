import { describe, expect, test } from "bun:test";

import { renderEmailPreview } from "./preview";

describe("email logo", () => {
	test("light and dark logos keep their own proportions", async () => {
		const { html } = await renderEmailPreview("submission-notification", {
			logoDarkUrl: "https://x.ie/square.png",
			logoUrl: "https://x.ie/wide.png",
			logoWidth: 140,
		});
		const images = [
			...html.matchAll(/<img[^>]*src="https:\/\/x\.ie\/[^"]+"[^>]*>/g),
		].map(([tag]) => tag);
		expect(images).toHaveLength(2);
		for (const tag of images) {
			// Sized to fit inside the box, never stretched to a fixed width.
			expect(tag).toContain("width:auto");
			expect(tag).toContain("max-width:140px");
			expect(tag).toContain('width="140"');
		}
	});
});
