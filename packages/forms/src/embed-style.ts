/**
 * Per-embed style overrides. They travel in the embed URL (`?sf_theme=dark`),
 * so one form can match two different websites without touching its saved
 * design. Everything is optional: a missing or invalid value keeps the form's
 * own setting.
 */
import { BORDER_RADII, DARK_MODES, SIZES, WIDTHS } from "./settings";

const HEX_COLOR = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const FONT_NAME = /^[\w \-']{1,60}$/;

export interface EmbedStyle {
	/** Accent colour (buttons, focus rings), as `#rrggbb`. */
	accent?: string;
	/** Font family, a Google Font name. */
	font?: string;
	hideLogo?: boolean;
	hideTitle?: boolean;
	radius?: (typeof BORDER_RADII)[number];
	size?: (typeof SIZES)[number];
	theme?: (typeof DARK_MODES)[number];
	/** No card or page background: the form sits straight on the host page. */
	transparent?: boolean;
	width?: (typeof WIDTHS)[number];
}

/** URL parameter for each option. `sf_` keeps them apart from `?<field>=` prefill. */
export const EMBED_STYLE_PARAMS = {
	accent: "sf_accent",
	font: "sf_font",
	hideLogo: "sf_hide_logo",
	hideTitle: "sf_hide_title",
	radius: "sf_radius",
	size: "sf_size",
	theme: "sf_theme",
	transparent: "sf_transparent",
	width: "sf_width",
} as const satisfies Record<keyof EmbedStyle, string>;

const PARAM_NAMES = new Set<string>(Object.values(EMBED_STYLE_PARAMS));

/** True for a query key that is an embed style option, not a prefill value. */
export function isEmbedStyleParam(key: string): boolean {
	return PARAM_NAMES.has(key);
}

function oneOf<T extends string>(
	allowed: readonly T[],
	value: string | null
): T | undefined {
	return value !== null && (allowed as readonly string[]).includes(value)
		? (value as T)
		: undefined;
}

function flag(value: string | null): boolean | undefined {
	if (value === null) {
		return;
	}
	return value === "1" || value === "true";
}

function hex(value: string | null): string | undefined {
	const match = value?.trim().match(HEX_COLOR);
	if (!match?.[1]) {
		return;
	}
	const digits =
		match[1].length === 3 ? [...match[1]].map((c) => c + c).join("") : match[1];
	return `#${digits.toLowerCase()}`;
}

/** Reads the options from a query string; unknown or invalid values are dropped. */
export function parseEmbedStyle(
	params: URLSearchParams | Record<string, unknown>
): EmbedStyle {
	const get = (key: string): string | null => {
		if (params instanceof URLSearchParams) {
			return params.get(key);
		}
		const value = params[key];
		if (value === undefined || value === null) {
			return null;
		}
		return String(value);
	};
	const font = get(EMBED_STYLE_PARAMS.font)?.trim();
	const style: EmbedStyle = {
		accent: hex(get(EMBED_STYLE_PARAMS.accent)),
		font: font && FONT_NAME.test(font) ? font : undefined,
		hideLogo: flag(get(EMBED_STYLE_PARAMS.hideLogo)),
		hideTitle: flag(get(EMBED_STYLE_PARAMS.hideTitle)),
		radius: oneOf(BORDER_RADII, get(EMBED_STYLE_PARAMS.radius)),
		size: oneOf(SIZES, get(EMBED_STYLE_PARAMS.size)),
		theme: oneOf(DARK_MODES, get(EMBED_STYLE_PARAMS.theme)),
		transparent: flag(get(EMBED_STYLE_PARAMS.transparent)),
		width: oneOf(WIDTHS, get(EMBED_STYLE_PARAMS.width)),
	};
	for (const key of Object.keys(style) as (keyof EmbedStyle)[]) {
		if (style[key] === undefined) {
			delete style[key];
		}
	}
	return style;
}

/** The query parameters for `style`, for building embed codes. */
export function embedStyleQuery(style: EmbedStyle): [string, string][] {
	const out: [string, string][] = [];
	for (const key of Object.keys(EMBED_STYLE_PARAMS) as (keyof EmbedStyle)[]) {
		const value = style[key];
		if (value === undefined || value === false || value === "") {
			continue;
		}
		out.push([EMBED_STYLE_PARAMS[key], value === true ? "1" : String(value)]);
	}
	return out;
}

interface StylableForm {
	borderRadius: (typeof BORDER_RADII)[number];
	color: string;
	darkMode: (typeof DARK_MODES)[number];
	fontFamily: string | null;
	showBrandLogo: boolean;
	size: (typeof SIZES)[number];
	transparentBackground: boolean;
	width: (typeof WIDTHS)[number];
}

/** The form as this embed shows it. Returns `form` itself when nothing changes. */
export function applyEmbedStyle<T extends StylableForm>(
	form: T,
	style: EmbedStyle
): T {
	if (Object.keys(style).length === 0) {
		return form;
	}
	return {
		...form,
		borderRadius: style.radius ?? form.borderRadius,
		color: style.accent ?? form.color,
		darkMode: style.theme ?? form.darkMode,
		fontFamily: style.font ?? form.fontFamily,
		showBrandLogo: style.hideLogo ? false : form.showBrandLogo,
		size: style.size ?? form.size,
		transparentBackground: style.transparent ?? form.transparentBackground,
		width: style.width ?? form.width,
	};
}

/** Class names and attributes custom CSS can rely on; they don't change between releases. */
export const STYLE_HOOKS = [
	".sf-form",
	".sf-card",
	".sf-title",
	".sf-field",
	".sf-label",
	".sf-help",
	".sf-input",
	".sf-option",
	".sf-error",
	".sf-button",
	".sf-button-primary",
	".sf-button-secondary",
	"[data-field-name]",
	"[data-field-type]",
	"[data-invalid]",
] as const;
