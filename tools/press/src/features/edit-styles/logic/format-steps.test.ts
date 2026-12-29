import { expect, test } from "vitest";
import { formatSteps } from "./format-steps.ts";

test("Steps stop at none and at the most there can be", () => {
	expect(formatSteps({ before: 3, after: 1580, left: 20 })).toEqual({
		moreSpace: { before: 9, after: 1584 },
		lessSpace: { before: 0, after: 1574 },
		moreIndent: { left: 56 },
		lessIndent: { left: 0 },
	});
});

test("An indent out of the text goes back to its edge and no further out", () => {
	const { moreIndent, lessIndent } = formatSteps({ before: 0, after: 0, left: -36 });
	expect([moreIndent.left, lessIndent.left]).toEqual([0, -36]);
});
