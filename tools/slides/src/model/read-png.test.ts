// @vitest-environment node
import { zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { pngChunk } from "./png-chunk.ts";
import { pngFile } from "./png-file.ts";
import { readPng } from "./read-png.ts";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface Made {
	readonly width: number;
	readonly height: number;
	readonly colours: number;
	/** The rows, each after the number of its filter. */
	readonly rows: readonly number[];
	readonly more?: readonly Uint8Array[];
}

function made({ width, height, colours, rows, more = [] }: Made): Uint8Array {
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header.set([8, colours], 8);
	return Uint8Array.from([
		...SIGNATURE,
		...pngChunk("IHDR", header),
		...more.flatMap((chunk) => [...chunk]),
		...pngChunk("IDAT", zlibSync(Uint8Array.from(rows))),
		...pngChunk("IEND", new Uint8Array(0)),
	]);
}

const pixels = (bytes: Uint8Array) => [...(readPng(bytes)?.pixels ?? [])];

describe("readPng", () => {
	it("reads what is written", () => {
		const own = Uint8Array.from([255, 0, 0, 255, 0, 0, 255, 128]);
		const bytes = pngFile({ width: 2, height: 1, colours: "red-green-blue-alpha", pixels: own });
		expect(pixels(bytes)).toEqual([...own]);
	});

	it("takes each filter off", () => {
		const rows = [1, 10, 5, 2, 1, 1, 3, 5, 5, 4, 1, 1];
		const bytes = made({ width: 2, height: 4, colours: 0, rows });
		const greys = pixels(bytes).filter((_, at) => at % 4 === 0);
		// 10, 15; then what is above; then half of what is around; then the nearest of what is around.
		expect(greys).toEqual([10, 15, 11, 16, 10, 18, 11, 19]);
	});

	it("reads the colours of a palette and their opacities", () => {
		const more = [
			pngChunk("PLTE", Uint8Array.from([1, 2, 3, 4, 5, 6])),
			pngChunk("tRNS", Uint8Array.from([7])),
		];
		const bytes = made({ width: 2, height: 1, colours: 3, rows: [0, 1, 0], more });
		expect(pixels(bytes)).toEqual([4, 5, 6, 255, 1, 2, 3, 7]);
	});

	it("gives nothing for a picture that claims to be enormous", () => {
		const bytes = made({ width: 2 ** 31, height: 2 ** 31, colours: 2, rows: [0] });
		expect(readPng(bytes)).toBeUndefined();
	});

	it("leaves out what follows the pixels that a picture claims", () => {
		const bytes = made({ width: 1, height: 1, colours: 2, rows: [0, 1, 2, 3, 0, 4, 5, 6] });
		expect(pixels(bytes)).toEqual([1, 2, 3, 255]);
	});

	it("throws for a picture with fewer pixels than it claims, or a filter that there is none of", () => {
		const row = [0, 1, 2, 3];
		expect(() => readPng(made({ width: 1, height: 2, colours: 2, rows: row }))).toThrow();
		expect(() => readPng(made({ width: 1, height: 1, colours: 2, rows: [9, 1, 2, 3] }))).toThrow();
	});

	it("gives nothing for a file that is cut short", () => {
		const bytes = made({ width: 1, height: 1, colours: 2, rows: [0, 1, 2, 3] });
		expect(readPng(bytes.subarray(0, 20))).toBeUndefined();
	});
});
