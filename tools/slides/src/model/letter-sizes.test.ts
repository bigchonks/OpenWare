// @vitest-environment node
import { expect, it } from "vitest";
import { letterStretches } from "./letter-sizes.ts";

it("draws the small letters alone as small capitals", () => {
	const stretches = letterStretches("Box Été 2", "small");
	expect(stretches.map(({ text }) => text)).toEqual(["B", "ox", " É", "té", " 2"]);
	expect(stretches.map(({ share }) => share < 1)).toEqual([false, true, false, true, false]);
});

it("leaves other text in one stretch", () => {
	expect(letterStretches("Box", "all")).toEqual([{ text: "Box", share: 1 }]);
	expect(letterStretches("", "small")).toEqual([]);
});
