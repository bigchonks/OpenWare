// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clickedPath } from "./clicked-path.ts";

const CORNERS = [
	[100, 100],
	[200, 100],
	[150, 200],
] as const;
const click = { isRepeat: false, scale: 2 };

describe("clickedPath", () => {
	it("adds a point where it is clicked", () => {
		expect(clickedPath([], { ...click, at: [1, 2] })).toEqual({ points: [[1, 2]] });
	});

	it("closes near its first point once it encloses something", () => {
		const at = [103, 100] as const;
		expect(clickedPath(CORNERS, { ...click, at })).toEqual({ points: CORNERS, ends: "closed" });
		expect(clickedPath(CORNERS.slice(0, 2), { ...click, at }).ends).toBeUndefined();
		expect(clickedPath(CORNERS, { ...click, at: [105, 100] }).ends).toBeUndefined();
	});

	it("ends open at a double-click", () => {
		const ended = clickedPath(CORNERS, { ...click, at: [150, 200], isRepeat: true });
		expect(ended).toEqual({ points: CORNERS, ends: "open" });
	});
});
