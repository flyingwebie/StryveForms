import { describe, expect, it } from "bun:test";
import sharp from "sharp";

import { type ImageOptimization, imageTypeOf, optimizeImage } from "./optimize";

const ON: ImageOptimization = {
	imageQuality: 80,
	maxImageDimension: 2048,
	optimizeImages: true,
	stripImageMetadata: true,
};

/** A noisy photo-like image, so it doesn't compress to nothing at any size. */
async function photo(width: number, height: number, format: "jpeg" | "png") {
	const channels = 3;
	const pixels = Buffer.alloc(width * height * channels);
	for (let i = 0; i < pixels.length; i += 1) {
		// Photos get grain; screenshots get flat bands of colour.
		pixels[i] =
			format === "jpeg"
				? (i * 7919) % 251
				: Math.floor(i / (width * channels * 40)) * 9;
	}
	const image = sharp(pixels, { raw: { channels, height, width } });
	const buffer =
		format === "jpeg"
			? await image
					.jpeg({ quality: 98 })
					.withExif({ IFD0: { Make: "TestCam" } })
					.toBuffer()
			: await image.png().toBuffer();
	return new Blob([new Uint8Array(buffer)], { type: `image/${format}` });
}

describe("optimizeImage", () => {
	it("shrinks a large photo to the longest side and keeps it a JPEG", async () => {
		const original = await photo(3000, 2000, "jpeg");
		const result = await optimizeImage(original, "IMG_1.jpg", ON);
		expect(result.size).toBeLessThan(original.size);
		expect(result.type).toBe("image/jpeg");
		const meta = await sharp(
			Buffer.from(await result.arrayBuffer())
		).metadata();
		expect(meta.width).toBe(2048);
		expect(meta.height).toBe(1365);
		expect(meta.exif).toBeUndefined();
	});

	it("keeps a PNG a PNG", async () => {
		const original = await photo(2600, 1200, "png");
		const result = await optimizeImage(original, "screen.png", ON);
		expect(result.type).toBe("image/png");
		const meta = await sharp(
			Buffer.from(await result.arrayBuffer())
		).metadata();
		expect(meta.width).toBe(2048);
	});

	it("leaves files alone when optimisation is off", async () => {
		const original = await photo(3000, 2000, "jpeg");
		const result = await optimizeImage(original, "IMG_1.jpg", {
			...ON,
			optimizeImages: false,
		});
		expect(result).toBe(original);
	});

	it("leaves documents and unreadable images alone", async () => {
		const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
		expect(await optimizeImage(pdf, "a.pdf", ON)).toBe(pdf);
		const broken = new Blob(["not an image"], { type: "image/jpeg" });
		expect(await optimizeImage(broken, "b.jpg", ON)).toBe(broken);
	});
});

describe("imageTypeOf", () => {
	it("falls back to the extension when the type is missing", () => {
		expect(imageTypeOf("", "photo.JPG")).toBe("image/jpeg");
		expect(imageTypeOf("application/octet-stream", "x.webp")).toBe(
			"image/webp"
		);
		expect(imageTypeOf("image/gif", "a.gif")).toBeNull();
	});
});
