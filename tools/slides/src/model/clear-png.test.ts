// @vitest-environment node
import { expect, test } from "vitest";
import { clearPng } from "./clear-png.ts";
import { pictureSize } from "./picture-size.ts";

/** The checksums that other programs write for the header of such a picture, and for the end of any. */
const HEADER_CHECKSUM = 0x1f15c489;
const END_CHECKSUM = 0xae426082;

test("makes a PNG file of one pixel whose chunks have the right checksums", () => {
	const png = clearPng();
	expect(pictureSize(png, ".png")).toEqual({ width: 1, height: 1 });
	const view = new DataView(png.buffer);
	expect(view.getUint32(29)).toBe(HEADER_CHECKSUM);
	expect(view.getUint32(png.length - 4)).toBe(END_CHECKSUM);
});
