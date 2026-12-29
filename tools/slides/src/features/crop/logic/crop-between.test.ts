// @vitest-environment node
import { expect, it } from "vitest";
import { cropBetween } from "./crop-between.ts";

const picture = { left: 100, top: 50, width: 200, height: 100 };

it("tells what a frame inside the picture leaves out", () => {
	const frame = { left: 150, top: 60, width: 100, height: 70 };
	const crop = cropBetween(frame, picture);
	expect(crop.left).toBeCloseTo(0.25);
	expect(crop.right).toBeCloseTo(0.25);
	expect(crop.top).toBeCloseTo(0.1);
	expect(crop.bottom).toBeCloseTo(0.2);
});

it("is below 0 where the frame reaches past the picture", () => {
	const crop = cropBetween({ left: 80, top: 50, width: 260, height: 100 }, picture);
	expect(crop).toMatchObject({ left: -0.1, top: 0, bottom: 0 });
	expect(crop.right).toBeCloseTo(-0.2);
});
