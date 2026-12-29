import { expect, test } from "vitest";
import { pulledEdges } from "./pulled-edges.ts";

const FRAME = { width: 200, height: 100 };

test("A handle moves the edges that it is on alone", () => {
	const edges = pulledEdges(FRAME, {
		side: { x: -1, y: 0 },
		by: { x: 30, y: 9 },
		keepsRatio: false,
	});
	expect(edges).toMatchObject({ left: 30, right: 0 });
	expect(edges.top + edges.bottom).toBeCloseTo(0);
});

test("With the ratio kept, a side takes the other two along, and a corner the longer pull", () => {
	const side = pulledEdges(FRAME, { side: { x: 1, y: 0 }, by: { x: -20, y: 0 }, keepsRatio: true });
	expect(side).toEqual({ left: 0, right: 20, top: 5, bottom: 5 });
	const corner = pulledEdges(FRAME, {
		side: { x: 1, y: 1 },
		by: { x: 2, y: 10 },
		keepsRatio: true,
	});
	expect(corner).toEqual({ left: 0, right: -20, top: 0, bottom: -10 });
});
