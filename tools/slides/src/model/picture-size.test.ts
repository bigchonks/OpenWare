// @vitest-environment node
import { expect, it } from "vitest";
import { pictureSize } from "./picture-size.ts";

it("reads the size of a JPEG picture after its other segments", () => {
	const start = [0xff, 0xd8];
	const comment = [0xff, 0xfe, 0, 4, 1, 2];
	const table = [0xff, 0xc4, 0, 3, 9];
	const frame = [0xff, 0xff, 0xc2, 0, 11, 8, 0, 120, 1, 44];
	const bytes = new Uint8Array([...start, ...comment, ...table, ...frame]);
	expect(pictureSize(bytes, ".jpeg")).toEqual({ width: 300, height: 120 });
	expect(pictureSize(bytes.subarray(0, 16), ".jpeg")).toBeUndefined();
	expect(pictureSize(new Uint8Array(start), ".jpeg")).toBeUndefined();
});

it("reads the size of a GIF picture, and refuses one without a size", () => {
	const head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
	expect(pictureSize(new Uint8Array([...head, 44, 1, 200, 0]), ".gif")).toEqual({
		width: 300,
		height: 200,
	});
	expect(pictureSize(new Uint8Array([...head, 0, 0, 200, 0]), ".gif")).toBeUndefined();
});
