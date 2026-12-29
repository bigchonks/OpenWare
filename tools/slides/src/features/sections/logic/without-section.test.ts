// @vitest-environment node
import { expect, it } from "vitest";
import { withoutSection } from "./without-section.ts";

const SECTIONS = [{ slides: [1, 2] }, { slides: [3] }, { slides: [4] }];

it("gives a section's slides to the one before it, or after the first", () => {
	expect(withoutSection(SECTIONS, 2)).toEqual([{ slides: [1, 2] }, { slides: [3, 4] }]);
	expect(withoutSection(SECTIONS, 0)).toEqual([{ slides: [1, 2, 3] }, { slides: [4] }]);
	expect(withoutSection([{ slides: [1] }], 0)).toEqual([]);
});
