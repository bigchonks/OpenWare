import { describe, expect, it } from "vitest";
import { movedEdges } from "./moved-edges.ts";

const old = { start: 0.2, end: 0.6 };

describe("movedEdges", () => {
	it("puts two edges given in either order in order", () => {
		expect(movedEdges(old, 0.75, 0.25)).toEqual({ start: 0.25, end: 0.75 });
	});

	it("moves one edge alone, keeping the other", () => {
		expect(movedEdges(old, 0.1)).toEqual({ start: 0.1, end: 0.6 });
		expect(movedEdges(old, undefined, 0.9)).toEqual({ start: 0.2, end: 0.9 });
	});

	it("takes the other edge along when one alone passes it", () => {
		expect(movedEdges(old, 0.8)).toEqual({ start: 0.8, end: 0.8 });
		expect(movedEdges(old, undefined, 0.1)).toEqual({ start: 0.1, end: 0.1 });
	});
});
