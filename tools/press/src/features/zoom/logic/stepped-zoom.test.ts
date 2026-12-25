import { expect, test } from "vitest";
import { steppedZoom } from "./stepped-zoom.ts";

test("Steps go to the next multiple of 10 on either side", () => {
	expect([75, 80, 99].map((percent) => steppedZoom(percent, "in"))).toEqual([80, 90, 100]);
	expect([75, 80, 101].map((percent) => steppedZoom(percent, "out"))).toEqual([70, 70, 100]);
});
