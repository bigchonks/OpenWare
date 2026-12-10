import { describe, expect, it } from "vitest";
import { turn } from "./turn.ts";

describe("turn", () => {
	it("turns clockwise and wraps at a full turn", () => {
		expect(turn(0, 90)).toBe(90);
		expect(turn(270, 90)).toBe(0);
	});

	it("turns counterclockwise without going negative", () => {
		expect(turn(0, -90)).toBe(270);
	});
});
