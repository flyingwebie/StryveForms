import { describe, expect, test } from "bun:test";

import { renderEmailPreview } from "./preview";
import { emailSocialLinksInputSchema } from "./settings";
import { resolveTemplateContent } from "./template-content";

const WIDE = "https://x.ie/wide.png";
const SQUARE = "https://x.ie/square.png";

function logoSources(html: string): string[] {
	return [...html.matchAll(/<img[^>]*src="(https:\/\/x\.ie\/[^"]+)"/g)].map(
		([, src]) => src ?? ""
	);
}

describe("logo choice", () => {
	test("auto keeps both logos for the dark-mode swap", async () => {
		const { html } = await renderEmailPreview("form-created", {
			logoDarkUrl: SQUARE,
			logoUrl: WIDE,
		});
		expect(logoSources(html)).toEqual([WIDE, SQUARE]);
	});

	test("main always shows the main logo", async () => {
		const { html } = await renderEmailPreview("form-created", {
			logoDarkUrl: SQUARE,
			logoMode: "main",
			logoUrl: WIDE,
		});
		expect(logoSources(html)).toEqual([WIDE]);
		const dark = await renderEmailPreview(
			"form-created",
			{ logoDarkUrl: SQUARE, logoMode: "main", logoUrl: WIDE },
			{ colorScheme: "dark" }
		);
		expect(logoSources(dark.html)).toEqual([WIDE]);
	});

	test("dark always shows the dark-mode logo", async () => {
		const { html } = await renderEmailPreview("form-created", {
			logoDarkUrl: SQUARE,
			logoMode: "dark",
			logoUrl: WIDE,
		});
		expect(logoSources(html)).toEqual([SQUARE]);
	});
});

describe("footer", () => {
	test("the credit line names StryveForms, not the instance", async () => {
		const { html } = await renderEmailPreview("form-created", {
			appName: "Flying Web Solutions",
			appUrl: "https://forms.example.com",
			showPoweredBy: true,
		});
		expect(html).toContain("https://stryveforms.com");
		expect(html).toContain(">StryveForms</a>");
		expect(html).not.toContain(">Flying Web Solutions</a>");
	});

	test("social links keep their order and use an uploaded icon", async () => {
		const { html } = await renderEmailPreview("form-created", {
			appUrl: "https://forms.example.com",
			socialLinks: [
				{
					label: "Shop",
					network: "custom",
					url: "https://shop.ie",
					iconUrl: "/uploads/shop.png",
				},
				{
					label: "Facebook",
					network: "facebook",
					url: "https://facebook.com/a",
				},
			],
		});
		expect(html.indexOf("https://shop.ie")).toBeLessThan(
			html.indexOf("https://facebook.com/a")
		);
		expect(html).toContain('src="https://forms.example.com/uploads/shop.png"');
	});

	test("an uploaded icon survives validation", () => {
		const links = emailSocialLinksInputSchema.parse([
			{ iconUrl: "/uploads/shop.png", network: "custom", url: "shop.ie" },
		]);
		expect(links[0]).toEqual({
			iconUrl: "/uploads/shop.png",
			label: "Other",
			network: "custom",
			url: "https://shop.ie",
		});
	});
});

describe("rich text bodies", () => {
	test("keep formatting and escape placeholder values", async () => {
		const resolved = resolveTemplateContent(
			"form-created",
			{ body: "<p>Your form <strong>{{formTitle}}</strong> is live</p>" },
			{ appName: "X", formTitle: "<i>Quote</i>" }
		);
		expect(resolved.body).toBe(
			"<p>Your form <strong>&lt;i&gt;Quote&lt;/i&gt;</strong> is live</p>"
		);
		const { html } = await renderEmailPreview(
			"form-created",
			{},
			{
				content: {
					body: "<p>Hello <strong>there</strong></p><ul><li><p>One</p></li></ul>",
				},
			}
		);
		expect(html).toContain("<strong>there</strong>");
		expect(html).toContain("• ");
	});

	test("an empty editor falls back to the default copy", () => {
		const resolved = resolveTemplateContent(
			"form-created",
			{ body: "<p></p>" },
			{ appName: "X", formTitle: "Contact" }
		);
		expect(resolved.body).toContain('Your form "Contact" was created');
	});
});
