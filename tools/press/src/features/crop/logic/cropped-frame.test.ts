import { expect, test } from "vitest";
import { croppedFrame } from "./cropped-frame.ts";

const NONE = { left: 0, top: 0, right: 0, bottom: 0 };

test("What a crop leaves of a level frame stays where it is", () => {
	const frame = { left: 10, top: 20, width: 100, height: 60, rotation: 0 };
	expect(croppedFrame(frame, { ...NONE, left: 30, bottom: 10 })).toEqual({
		...{ left: 40, top: 20, width: 70, height: 50 },
		rotation: 0,
	});
});

test("The middle of a turned frame goes along its own sides", () => {
	const frame = { left: 0, top: 0, width: 100, height: 60, rotation: 90 };
	const cropped = croppedFrame(frame, { ...NONE, left: 40 });
	expect(cropped.left + cropped.width / 2).toBeCloseTo(50);
	expect(cropped.top + cropped.height / 2).toBeCloseTo(50);
});
