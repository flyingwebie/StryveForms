import { describe, expect, it } from "bun:test";

import { convertedFileName, isHeicName } from "./file-names";

describe("convertedFileName", () => {
	it("gives iPhone photos a .jpg name", () => {
		expect(convertedFileName("IMG_1234.HEIC")).toBe("IMG_1234.jpg");
		expect(convertedFileName("photo.heif")).toBe("photo.jpg");
		expect(isHeicName("IMG_1234.heic")).toBe(true);
	});

	it("leaves other files alone", () => {
		expect(convertedFileName("scan.pdf")).toBe("scan.pdf");
		expect(convertedFileName("heic-notes.txt")).toBe("heic-notes.txt");
		expect(isHeicName("photo.jpg")).toBe(false);
	});
});
