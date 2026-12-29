// @vitest-environment node
import { expect, it } from "vitest";
import { steppedZoom } from "./stepped-zoom.ts";

it("goes to the next multiple of 10 above or below", () => {
	expect([steppedZoom(66, 1), steppedZoom(70, 1)]).toEqual([70, 80]);
	expect([steppedZoom(66, -1), steppedZoom(60, -1)]).toEqual([60, 50]);
});
