// @vitest-environment node
import { expect, it } from "vitest";
import { pictureType } from "./picture-type.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

it("tells a picture by its content", () => {
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
	const bmp = new Uint8Array(30);
	bmp.set([0x42, 0x4d]);
	bmp[14] = 40;
	expect(pictureType(png)?.extension).toBe(".png");
	expect(pictureType(bytes("GIF89a"))?.mediaType).toBe("image/gif");
	expect(pictureType(bmp)?.extension).toBe(".bmp");
	const svg =
		'<?xml version="1.0"?><!-- <p> --><!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>';
	expect(pictureType(bytes(svg))?.extension).toBe(".svg");
});

it("takes no other file", () => {
	for (const text of ["", "BMX is a sport", "<p><svg/></p>", "svg"]) {
		expect(pictureType(bytes(text)), text).toBeUndefined();
	}
});
