import { expect, test } from "vitest";
import { withSetting } from "./with-setting.ts";

test("A scale takes the place of the width typed before it, and leaves the height", () => {
	const typed = { width: 50, height: 60, rotation: 30 };
	const scaled = { height: 60, rotation: 30, scaleWidth: 50 };
	expect(withSetting(typed, { scaleWidth: 50 }, false)).toEqual(scaled);
});

test("With the ratio kept, a width takes the place of a height too", () => {
	expect(withSetting({ height: 60 }, { width: 50 }, true)).toEqual({ width: 50 });
	expect(withSetting({ height: 60 }, { rotation: 5 }, true)).toEqual({ height: 60, rotation: 5 });
});

test("Reset takes the place of every size and the rotation", () => {
	const typed = { scaleHeight: 50, rotation: 30, lockAspectRatio: true };
	const reset = { lockAspectRatio: true, reset: true };
	expect(withSetting(typed, { reset: true }, false)).toEqual(reset);
});
