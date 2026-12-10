import { describe, expect, it } from "vitest";
import { fitScale } from "./fit-scale.ts";

describe("fitScale", () => {
	it("uses the tighter side", () => {
		expect(fitScale(612, 792, [420, 595])).toBeCloseTo(420 / 612);
	});
});
