// @vitest-environment node
import { expect, it } from "vitest";
import { isTurnedPhoto } from "./is-turned-photo.ts";

/** A JPEG file whose Exif data gives an orientation. */
function photo(orientation: number, isLittle: boolean): Uint8Array {
	const bytes = new Uint8Array(40);
	const view = new DataView(bytes.buffer);
	bytes.set([0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0]);
	view.setUint16(12, isLittle ? 0x4949 : 0x4d4d);
	view.setUint16(14, 42, isLittle);
	view.setUint32(16, 8, isLittle);
	view.setUint16(20, 1, isLittle);
	view.setUint16(22, 0x0112, isLittle);
	view.setUint16(24, 3, isLittle);
	view.setUint32(26, 1, isLittle);
	view.setUint16(30, orientation, isLittle);
	return bytes;
}

it("tells a photo that is stored turned from an upright one", () => {
	expect(isTurnedPhoto(photo(6, true))).toBe(true);
	expect(isTurnedPhoto(photo(8, false))).toBe(true);
	expect(isTurnedPhoto(photo(1, true))).toBe(false);
	expect(isTurnedPhoto(photo(6, true).subarray(0, 24))).toBe(false);
	expect(isTurnedPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe(false);
});
