// @vitest-environment node
import { expect, it } from "vitest";
import { fadeMask } from "./fade-mask.ts";

const opacities = { startOpacity: 0.5, endOpacity: 0 };

it("fades up from the lower edge of a frame that has room around it", () => {
	const mask = fadeMask(
		{ width: 140, height: 90 },
		{ turn: 0, edge: 25, length: 30, ...opacities },
	);
	expect(mask).toBe(
		"linear-gradient(0deg, rgb(0 0 0 / 0.5) 20px, rgb(0 0 0 / 0) 50px, transparent 50px)",
	);
});

it("fades up the slide in a frame that is turned", () => {
	const mask = fadeMask(
		{ width: 100, height: 60 },
		{ turn: 90, edge: 50, length: 50, ...opacities },
	);
	expect(mask).toMatch(/^linear-gradient\(-90deg, rgb\(0 0 0 \/ 0\.5\) 0px/);
});
