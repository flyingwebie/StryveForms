/** heic-decode ships without types; this is the part StryveForms uses. */
declare module "heic-decode" {
	interface DecodedImage {
		/** RGBA pixels, four bytes per pixel. */
		data: Uint8ClampedArray;
		height: number;
		width: number;
	}

	export default function decode(input: {
		buffer: ArrayBuffer | Uint8Array;
	}): Promise<DecodedImage>;
}
