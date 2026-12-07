import { describe, expect, it } from "bun:test";

import {
	applyEmbedStyle,
	embedStyleQuery,
	isEmbedStyleParam,
	parseEmbedStyle,
} from "./embed-style";

const form = {
	borderRadius: "small" as const,
	color: "#3b82f6",
	darkMode: "auto" as "auto" | "dark" | "light",
	fontFamily: null,
	showBrandLogo: true,
	size: "md" as const,
	transparentBackground: false,
	width: "centered" as const,
};

describe("parseEmbedStyle", () => {
	it("reads valid options and drops invalid ones", () => {
		const style = parseEmbedStyle(
			new URLSearchParams(
				"sf_theme=dark&sf_accent=F60&sf_radius=huge&sf_hide_title=1&sf_font=Inter&sf_size=lg"
			)
		);
		expect(style).toEqual({
			accent: "#ff6600",
			font: "Inter",
			hideTitle: true,
			size: "lg",
			theme: "dark",
		});
	});

	it("accepts router-parsed values", () => {
		expect(parseEmbedStyle({ sf_transparent: 1, sf_accent: 123_456 })).toEqual({
			accent: "#123456",
			transparent: true,
		});
	});

	it("refuses a font name that could break out of CSS", () => {
		expect(parseEmbedStyle({ sf_font: "x;}body{display:none" })).toEqual({});
	});
});

describe("embedStyleQuery", () => {
	it("round-trips through the URL", () => {
		const style = { accent: "#112233", hideLogo: true, width: "full" as const };
		const params = new URLSearchParams(embedStyleQuery(style));
		expect(parseEmbedStyle(params)).toEqual(style);
	});
});

describe("applyEmbedStyle", () => {
	it("returns the same form when there is nothing to change", () => {
		expect(applyEmbedStyle(form, {})).toBe(form);
	});

	it("overrides only what the embed sets", () => {
		const styled = applyEmbedStyle(form, { hideLogo: true, theme: "dark" });
		expect(styled.darkMode).toBe("dark");
		expect(styled.showBrandLogo).toBe(false);
		expect(styled.color).toBe(form.color);
	});
});

it("tells style params apart from prefill keys", () => {
	expect(isEmbedStyleParam("sf_theme")).toBe(true);
	expect(isEmbedStyleParam("email")).toBe(false);
});
