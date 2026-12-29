import { expect, it } from "vitest";
import { scrollStep } from "./scroll-step.ts";

it("scrolls towards the edge the finger is near, and no faster past it", () => {
	expect(scrollStep(300, 600)).toBe(0);
	expect(scrollStep(45, 600)).toBe(-7);
	expect(scrollStep(555, 600)).toBe(7);
	expect(scrollStep(700, 600)).toBe(14);
});
