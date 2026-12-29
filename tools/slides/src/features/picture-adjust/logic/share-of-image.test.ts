// @vitest-environment node
import { describe, expect, it } from "vitest";
import { shareOfImage } from "./share-of-image.ts";

const WHOLE = { left: 0, top: 0, right: 0, bottom: 0 };
const picture = {
	left: 100,
	top: 50,
	width: 200,
	height: 100,
	rotation: 0,
	flipH: false,
	flipV: false,
	crop: WHOLE,
};

describe("shareOfImage", () => {
	it("tells where a point falls on the image", () => {
		expect(shareOfImage(picture, { x: 150, y: 75 })).toEqual({ x: 0.25, y: 0.25 });
	});

	it("gives none for a point outside of the picture", () => {
		expect(shareOfImage(picture, { x: 99, y: 75 })).toBeNull();
		expect(shareOfImage(picture, { x: 150, y: 151 })).toBeNull();
	});

	it("follows a picture that is flipped, turned or cropped", () => {
		const flipped = { ...picture, flipH: true };
		expect(shareOfImage(flipped, { x: 150, y: 75 })).toEqual({ x: 0.75, y: 0.25 });
		const turned = shareOfImage({ ...picture, rotation: 90 }, { x: 225, y: 50 });
		expect(turned?.x).toBeCloseTo(0.25);
		expect(turned?.y).toBeCloseTo(0.25);
		const cropped = { ...picture, crop: { ...WHOLE, left: 0.5 } };
		expect(shareOfImage(cropped, { x: 200, y: 100 })).toEqual({ x: 0.75, y: 0.5 });
	});

	it("gives none where the frame reaches past the image", () => {
		const wide = { ...picture, crop: { ...WHOLE, left: -1 } };
		expect(shareOfImage(wide, { x: 110, y: 100 })).toBeNull();
	});
});
