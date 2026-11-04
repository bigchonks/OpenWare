import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { rotatePages } from "./rotate-pages.ts";

async function blankPages(count: number): Promise<ArrayBuffer> {
	const document = await PDFDocument.create();
	for (let index = 0; index < count; index++) document.addPage();
	return (await document.save()).slice().buffer;
}

async function anglesOf(data: Uint8Array): Promise<number[]> {
	const document = await PDFDocument.load(data);
	return document.getPages().map((page) => page.getRotation().angle);
}

describe("rotatePages", () => {
	it("rotates only the chosen pages", async () => {
		expect(await anglesOf(await rotatePages(await blankPages(3), [1], 90))).toEqual([0, 90, 0]);
	});

	it("wraps past a full turn in either direction", async () => {
		const once = await rotatePages(await blankPages(1), [0], 270);
		const twice = await rotatePages(once.slice().buffer, [0], 180);
		expect(await anglesOf(twice)).toEqual([90]);
		expect(await anglesOf(await rotatePages(await blankPages(1), [0], -90))).toEqual([270]);
	});
});
