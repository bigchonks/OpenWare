import { expect, test } from "vitest";
import { fittedSize, originalSize } from "./original-size.ts";

const uncropped = { across: 1, down: 1 };

/** A JPEG picture of 300 x 200 pixels that gives how many make an inch, or a centimetre with the unit 2. */
function jpeg(unit: number, density: number): Uint8Array {
	return Uint8Array.from([
		...[0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1],
		...[unit, 0, density, 0, density, 0, 0],
		...[0xff, 0xc0, 0, 11, 8, 0, 200, 1, 44, 1, 1, 0x11, 0],
	]);
}

function sizeOf(bytes: Uint8Array, share = uncropped) {
	const pack = { parts: new Map([["word/media/image1.jpeg", bytes]]) };
	return originalSize(pack, { image: "word/media/image1.jpeg", uncropped: share });
}

test("A picture is as large as its pixels at the resolution its file gives", () => {
	expect(sizeOf(jpeg(1, 150))).toEqual({ width: 144, height: 96 });
	expect(sizeOf(jpeg(2, 59))).toEqual({ width: 144, height: 96 });
});

test("A picture whose file gives no resolution has 96 pixels in an inch", () => {
	expect(sizeOf(jpeg(0, 1))).toEqual({ width: 225, height: 150 });
});

test("Only what the crop leaves of a picture counts", () => {
	expect(sizeOf(jpeg(0, 1), { across: 0.5, down: 1 })).toEqual({ width: 112.5, height: 150 });
});

test("What is no picture has no size of its own", () => {
	expect(sizeOf(new Uint8Array())).toBeUndefined();
	expect(originalSize({ parts: new Map() }, { image: null, uncropped })).toBeUndefined();
});

const frame = { width: 300, height: 200 };

test("A size grows or shrinks to the frame it is fitted into, in its own proportions", () => {
	expect(fittedSize({ width: 100, height: 50 }, frame)).toEqual({ width: 300, height: 150 });
	expect(fittedSize({ width: 100, height: 800 }, frame)).toEqual({ width: 25, height: 200 });
});

test("A size that fits already stays when it may not grow", () => {
	const small = { width: 100, height: 50 };
	expect(fittedSize(small, frame, 1)).toEqual(small);
	expect(fittedSize({ width: 600, height: 100 }, frame, 1)).toEqual({ width: 300, height: 50 });
});
