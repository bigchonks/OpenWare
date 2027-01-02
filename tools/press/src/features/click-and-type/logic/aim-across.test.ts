import { expect, test } from "vitest";
import { aimAcross } from "./aim-across.ts";

test("Text is centred near the middle, aligned right near the right edge and left elsewhere", () => {
	const places = [0, 163, 164, 200, 236, 237, 363, 364, 400];
	expect(places.map((x) => aimAcross(x, 400))).toEqual([
		...["left", "left", "centre", "centre", "centre"],
		...["left", "left", "right", "right"],
	]);
});
