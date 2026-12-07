/**
 * iPhone photos arrive as HEIC, which only Safari can show. They're stored as
 * JPEG (see packages/api/src/services/media/optimize.ts), so every place that
 * names a stored file gives them a .jpg name.
 */
const HEIC_NAME = /\.(heic|heif)$/i;

export function isHeicName(name: string): boolean {
	return HEIC_NAME.test(name);
}

/** The name a file is stored under: a HEIC photo becomes .jpg, anything else is unchanged. */
export function convertedFileName(name: string): string {
	return name.replace(HEIC_NAME, ".jpg");
}
