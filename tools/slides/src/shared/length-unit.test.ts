// @vitest-environment node
import { expect, it } from "vitest";
import { lengthUnit } from "./length-unit.ts";

it("measures in inches in US English and in centimetres elsewhere", () => {
	expect(lengthUnit("en-US")).toMatchObject({ name: "in", points: 72 });
	expect(lengthUnit("en-GB").name).toBe("cm");
	expect(1.27 * lengthUnit("fr").points).toBeCloseTo(36);
});
