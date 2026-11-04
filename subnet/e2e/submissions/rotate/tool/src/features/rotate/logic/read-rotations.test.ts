import { degrees, PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { readRotations } from "./read-rotations.ts";

describe("readRotations", () => {
	it("reads the rotation of every page", async () => {
		const document = await PDFDocument.create();
		document.addPage();
		document.addPage().setRotation(degrees(180));
		expect(await readRotations((await document.save()).slice().buffer)).toEqual([0, 180]);
	});

	it("gives null for data that is not a PDF", async () => {
		expect(await readRotations(new TextEncoder().encode("plain").buffer)).toBeNull();
	});
});
