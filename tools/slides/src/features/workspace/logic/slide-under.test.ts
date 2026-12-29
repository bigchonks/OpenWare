// @vitest-environment node
import { expect, it } from "vitest";
import { slideUnder } from "./slide-under.ts";

const frame = { left: 100, top: 50, width: 40, height: 20, rotation: 0 };

it("undoes the object's flips and turn before the turns of the groups around it", () => {
	const object = { ...frame, rotation: 30, flipH: true, flipV: false };
	const group = { ...frame, left: 0, top: 0, rotation: 90 };
	expect(slideUnder(object, [group])).toBe(
		[
			"translate(120px, 60px) scale(-1, 1) translate(-120px, -60px)",
			"translate(120px, 60px) rotate(-30deg) translate(-120px, -60px)",
			"translate(20px, 10px) rotate(-90deg) translate(-20px, -10px)",
		].join(" "),
	);
});
