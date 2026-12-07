/// <reference path="../../types/heic-decode.d.ts" />
/**
 * Shrinks uploaded photos before they reach storage (Admin → Images, on by
 * default). A photo is resized so its longest side fits the configured size,
 * turned upright, stripped of camera and location details and re-encoded in
 * its own format, so file names and links never change. Anything that isn't
 * a still JPEG, PNG, WebP or AVIF is stored as it came, and so is a result
 * that wouldn't be smaller.
 *
 * iPhone HEIC photos are always turned into JPEG (with or without
 * optimisation), because only Safari can show HEIC. Their stored names end in
 * .jpg already (`convertedFileName`).
 */

import type { Database } from "@StryveForms/db";
import { isHeicName } from "@StryveForms/forms/file-names";
import decodeHeic from "heic-decode";
import sharp from "sharp";

import { getMediaSettings, type MediaSettings } from "./settings";

export type ImageOptimization = Pick<
	MediaSettings,
	"imageQuality" | "maxImageDimension" | "optimizeImages" | "stripImageMetadata"
>;

const OPTIMIZABLE_TYPES = new Set([
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/avif",
]);

const EXTENSION_TYPES: Record<string, string> = {
	avif: "image/avif",
	jpeg: "image/jpeg",
	jpg: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
};

const HEIC_TYPES = new Set(["image/heic", "image/heif"]);
/** Quality for a HEIC photo converted while optimisation is off: close to the original. */
const HEIC_FALLBACK_QUALITY = 90;
const RGBA_CHANNELS = 4;

export function isHeic(type: string | undefined, name: string): boolean {
	const declared = type?.split(";")[0]?.trim().toLowerCase();
	return Boolean(declared && HEIC_TYPES.has(declared)) || isHeicName(name);
}

/** Decodes a HEIC photo (sharp's prebuilt binaries can't) into a sharp pipeline. */
async function heicPipeline(input: Uint8Array): Promise<sharp.Sharp> {
	const { data, height, width } = await decodeHeic({ buffer: input });
	return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
		raw: { channels: RGBA_CHANNELS, height, width },
	});
}

/** A HEIC photo as a JPEG, resized like any other photo when optimisation is on. */
async function heicToJpeg(
	file: Blob,
	settings: ImageOptimization
): Promise<Blob> {
	try {
		let pipeline = await heicPipeline(new Uint8Array(await file.arrayBuffer()));
		if (settings.optimizeImages) {
			pipeline = pipeline.resize({
				fit: "inside",
				height: settings.maxImageDimension,
				width: settings.maxImageDimension,
				withoutEnlargement: true,
			});
		}
		const quality = settings.optimizeImages
			? settings.imageQuality
			: HEIC_FALLBACK_QUALITY;
		const output = await pipeline.jpeg({ mozjpeg: true, quality }).toBuffer();
		return new Blob([new Uint8Array(output)], { type: "image/jpeg" });
	} catch {
		return file;
	}
}

/** Huge or broken images are left alone rather than tying up the server. */
const MAX_INPUT_PIXELS = 100_000_000;

export async function getImageOptimization(
	db: Database
): Promise<ImageOptimization> {
	const {
		imageQuality,
		maxImageDimension,
		optimizeImages,
		stripImageMetadata,
	} = await getMediaSettings(db);
	return {
		imageQuality,
		maxImageDimension,
		optimizeImages,
		stripImageMetadata,
	};
}

/** The image type of a file, from its declared type or else its extension. */
export function imageTypeOf(
	type: string | undefined,
	name: string
): string | null {
	const declared = type?.split(";")[0]?.trim().toLowerCase();
	if (declared && OPTIMIZABLE_TYPES.has(declared)) {
		return declared;
	}
	const extension = name.split(".").pop()?.toLowerCase() ?? "";
	return EXTENSION_TYPES[extension] ?? null;
}

/** Encodings to try for a type; the smallest result wins. */
function encodings(
	pipeline: sharp.Sharp,
	type: string,
	quality: number
): sharp.Sharp[] {
	switch (type) {
		case "image/png":
			// A palette shrinks most screenshots; flat graphics do better lossless.
			return [
				pipeline.clone().png({ compressionLevel: 9, palette: true, quality }),
				pipeline.clone().png({ compressionLevel: 9 }),
			];
		case "image/webp":
			return [pipeline.webp({ quality })];
		case "image/avif":
			return [pipeline.avif({ quality })];
		default:
			return [pipeline.jpeg({ mozjpeg: true, quality })];
	}
}

/**
 * The optimised file, or the original when optimisation is off, the file
 * isn't a supported still image, it can't be read, or the result is no smaller.
 */
export async function optimizeImage(
	file: Blob,
	name: string,
	settings: ImageOptimization
): Promise<Blob> {
	if (isHeic(file.type, name)) {
		return await heicToJpeg(file, settings);
	}
	if (!settings.optimizeImages) {
		return file;
	}
	const type = imageTypeOf(file.type, name);
	if (!type) {
		return file;
	}
	try {
		const input = Buffer.from(await file.arrayBuffer());
		const image = sharp(input, {
			animated: false,
			limitInputPixels: MAX_INPUT_PIXELS,
		});
		const { pages = 1 } = await image.metadata();
		if (pages > 1) {
			// An animated WebP/AVIF would lose its animation.
			return file;
		}
		let pipeline = image.rotate().resize({
			fit: "inside",
			height: settings.maxImageDimension,
			width: settings.maxImageDimension,
			withoutEnlargement: true,
		});
		if (!settings.stripImageMetadata) {
			// The photo is already turned upright, so its orientation tag resets.
			pipeline = pipeline.withMetadata({ orientation: 1 });
		}
		const outputs = await Promise.all(
			encodings(pipeline, type, settings.imageQuality).map((encoder) =>
				encoder.toBuffer()
			)
		);
		const output = outputs.reduce((smallest, next) =>
			next.length < smallest.length ? next : smallest
		);
		if (output.length >= input.length) {
			return file;
		}
		return new Blob([new Uint8Array(output)], { type });
	} catch {
		return file;
	}
}
