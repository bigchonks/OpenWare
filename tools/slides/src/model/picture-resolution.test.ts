// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pictureResolution } from "./picture-resolution.ts";
import { withResolution } from "./with-resolution.ts";

const USUAL = { x: 96, y: 96 };

/** A JPEG file whose JFIF segment gives a density in a unit. */
function jpeg(unit: number, x: number, y: number): Uint8Array {
	const name = [0x4a, 0x46, 0x49, 0x46, 0];
	const density = [unit, x >> 8, x & 255, y >> 8, y & 255];
	return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...name, 1, 1, ...density, 0, 0, 0xff]);
}

describe("pictureResolution", () => {
	it("reads the density of a JPEG picture in inches or centimetres", () => {
		expect(pictureResolution(jpeg(1, 300, 150), ".jpeg")).toEqual({ x: 300, y: 150 });
		expect(pictureResolution(jpeg(2, 100, 100), ".jpeg").x).toBeCloseTo(254);
	});

	it("takes 96 dpi for a shape of pixels, a mistake or a damaged file", () => {
		expect(pictureResolution(jpeg(0, 300, 300), ".jpeg")).toEqual(USUAL);
		expect(pictureResolution(jpeg(1, 1, 1), ".jpeg")).toEqual(USUAL);
		expect(pictureResolution(new Uint8Array(3), ".png")).toEqual(USUAL);
	});

	it("reads back what withResolution records in a PNG picture", () => {
		const png = new Uint8Array(60);
		// Its first chunk holds 13 bytes, and pixels follow.
		png[11] = 13;
		png.set(new TextEncoder().encode("IDAT"), 37);
		const { x, y } = pictureResolution(withResolution(png, { x: 300, y: 72 }), ".png");
		expect(x).toBeCloseTo(300, 1);
		expect(y).toBeCloseTo(72, 1);
	});
});
