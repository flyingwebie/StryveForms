/**
 * Shared "icon" value format for the `icon` text columns on workspace,
 * folder and template rows: either a raw emoji character (e.g. "🚀"),
 * `lucide:<icon-name>` for a Lucide icon that gets tinted with the owning
 * entity's colour, or `image:<url>` for an uploaded SVG/PNG/JPG image.
 * Every picker and renderer should go through these helpers so the stored
 * format stays consistent.
 */

export type ParsedIcon =
	| { kind: "emoji"; value: string }
	| { kind: "image"; url: string }
	| { kind: "lucide"; name: string }
	| { kind: "none" };

const LUCIDE_PREFIX = "lucide:";
const IMAGE_PREFIX = "image:";

/** Reads a stored `icon` column value into its emoji / lucide / image / none form. */
export function parseIconValue(raw: string | null | undefined): ParsedIcon {
	if (!raw) {
		return { kind: "none" };
	}
	if (raw.startsWith(LUCIDE_PREFIX)) {
		const name = raw.slice(LUCIDE_PREFIX.length).trim();
		return name ? { kind: "lucide", name } : { kind: "none" };
	}
	if (raw.startsWith(IMAGE_PREFIX)) {
		const url = raw.slice(IMAGE_PREFIX.length).trim();
		return url ? { kind: "image", url } : { kind: "none" };
	}
	return { kind: "emoji", value: raw };
}

/** Builds the value to store for a chosen Lucide icon name. */
export function toLucideIconValue(name: string): string {
	return `${LUCIDE_PREFIX}${name}`;
}

/** Builds the value to store for an uploaded image icon's public URL. */
export function toImageIconValue(url: string): string {
	return `${IMAGE_PREFIX}${url}`;
}

/** True when a stored `icon` value is a Lucide icon rather than an emoji. */
export function isLucideIconValue(raw: string | null | undefined): boolean {
	return Boolean(raw?.startsWith(LUCIDE_PREFIX));
}

/** True when a stored `icon` value is an uploaded image rather than an emoji. */
export function isImageIconValue(raw: string | null | undefined): boolean {
	return Boolean(raw?.startsWith(IMAGE_PREFIX));
}
