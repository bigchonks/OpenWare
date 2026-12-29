import { expect, test } from "vitest";
import { pngFile } from "./png-file.ts";
import { readPixels } from "./read-pixels.ts";

test("Pixels come back from the file made of them, and the clear ones stay clear", async () => {
	const data = Uint8ClampedArray.from([
		...[255, 0, 0, 255, 0, 0, 0, 0, 12, 200, 7, 255],
		...[1, 2, 3, 255, 250, 251, 252, 255, 0, 0, 0, 0],
	]);
	const file = await pngFile({ width: 3, height: 2, data });
	expect(await readPixels(file, { most: 100 })).toEqual({ width: 3, height: 2, data });
	// The checksum of an empty IEND is the same in every PNG file.
	expect([...file.slice(-4)]).toEqual([0xae, 0x42, 0x60, 0x82]);
});
