import { expect, it } from "vitest";
import { sectionLanding } from "./section-landing.ts";

it("lands before the first section whose middle is below the pointer", () => {
	const sections = [
		{ top: 0, bottom: 100 },
		{ top: 100, bottom: 300 },
	];
	expect(sectionLanding(sections, 40)).toBe(0);
	expect(sectionLanding(sections, 60)).toBe(1);
	expect(sectionLanding(sections, 250)).toBe(2);
});
