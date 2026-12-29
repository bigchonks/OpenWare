// @vitest-environment node
import { expect, it } from "vitest";
import { extentLanding } from "./extent-landing.ts";

it("lands before the first section whose middle is below the pointer", () => {
	const sections = [
		{ top: 0, bottom: 100 },
		{ top: 100, bottom: 300 },
	];
	expect(extentLanding(sections, 40)).toBe(0);
	expect(extentLanding(sections, 60)).toBe(1);
	expect(extentLanding(sections, 250)).toBe(2);
});
