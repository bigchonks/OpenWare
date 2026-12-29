// @vitest-environment node
import { expect, it } from "vitest";
import { textMarks } from "./text-marks.ts";

const paragraph = { marginLeft: 20, indent: -8, tabs: { stops: [{ position: 50 }] } };

it("measures from the edge that the lines start at", () => {
	const sides = { left: 100, right: 300 };
	expect(textMarks({ ...paragraph, isRightToLeft: false }, sides)).toEqual({
		firstLine: 112,
		otherLines: 120,
		tabs: [150],
	});
	expect(textMarks({ ...paragraph, isRightToLeft: true }, sides)).toEqual({
		firstLine: 288,
		otherLines: 280,
		tabs: [250],
	});
});
