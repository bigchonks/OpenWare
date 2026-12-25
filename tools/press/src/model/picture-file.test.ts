import { strToU8 } from "fflate";
import { expect, test } from "vitest";
import { readPicture } from "./picture-file.ts";

/** A JPEG picture with an application segment before the frame that tells its size, 300 x 200. */
const JPEG = Uint8Array.from([
	...[0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0],
	...[0xff, 0xc4, 0, 3, 0],
	...[0xff, 0xc0, 0, 11, 8, 0, 200, 1, 44, 1, 1, 0x11, 0],
]);

test("The size of a JPEG picture stands in its frame", () => {
	expect(readPicture(JPEG)).toMatchObject({ extension: "jpeg", width: 300, height: 200 });
});

test("The size of a GIF picture has its low byte first", () => {
	const gif = Uint8Array.from([...strToU8("GIF89a"), 44, 1, 200, 0]);
	expect(readPicture(gif)).toMatchObject({ extension: "gif", width: 300, height: 200 });
});

test("An SVG picture is as large as it says, or as its view box", () => {
	const svg = (attributes: string) => readPicture(strToU8(`<svg ${attributes}/>`));
	expect(svg('width="40px" height="20"')).toMatchObject({ width: 40, height: 20 });
	expect(svg('width="100%" viewBox="0 0 30 60"')).toMatchObject({ width: 30, height: 60 });
});

test("Text and a picture that is cut off are no pictures", () => {
	expect(readPicture(strToU8("Notes"))).toBeUndefined();
	expect(readPicture(strToU8("<html/>"))).toBeUndefined();
	expect(readPicture(JPEG.slice(0, 14))).toBeUndefined();
	expect(readPicture(new Uint8Array())).toBeUndefined();
});

test("An SVG picture may give its size in other units, and start with a document type", () => {
	const type = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" [<!ENTITY a "b">]>';
	const root = '<svg width="2.54cm" height="1in"/>';
	const svg = readPicture(strToU8(`<?xml version="1.0"?>${type}${root}`));
	expect(svg?.width).toBeCloseTo(96);
	expect(svg?.height).toBe(96);
});
