// @vitest-environment node
import { expect, it } from "vitest";
import { placedArrows } from "./arrow-heads.ts";
import { Pen } from "./outline-path.ts";

const none = { type: "none", width: "med", length: "med" };
const triangle = { ...none, type: "triangle" };

/** Where the arrows on a path 2 pt wide have their tips, rounded. */
function tips(pen: Pen, startArrow = triangle, endArrow = triangle): number[][] {
	const line = { kind: "solid", width: 2, startArrow, endArrow };
	return placedArrows(pen.path(), line).map(({ head, matrix: [a, b, c, d, e, f] }) =>
		[a * head.end + c * 5 + e, b * head.end + d * 5 + f, a, b].map(
			(each) => Math.round(each * 100) / 100,
		),
	);
}

it("points the arrows away from the line at its ends", () => {
	const down = new Pen().move(10, 10).line([10, 50]);
	expect(tips(down)).toEqual([
		[10, 10, 0, -0.6],
		[10, 50, 0, 0.6],
	]);
	expect(tips(down, none)).toHaveLength(1);
});

it("gives a closed path none", () => {
	expect(tips(new Pen().ellipse([5, 5], 5, 5))).toEqual([]);
});
