import { describe, expect, it } from "vitest";
import { orbitSlots } from "./orbit.ts";

describe("orbitSlots", () => {
	it("repeats a few apps until the rings are full, each copy on another ring", () => {
		const slots = orbitSlots(3, 3, 9, 27);
		expect(slots).toHaveLength(9);
		for (const ring of [0, 1, 2]) {
			const items = slots.filter((slot) => slot.ring === ring).map((slot) => slot.item);
			expect([...items].sort()).toEqual([0, 1, 2]);
		}
	});

	it("shows every app once when there are enough of them, and no more than the maximum", () => {
		const slots = orbitSlots(17, 3, 9, 27);
		expect(slots.map((slot) => slot.item).sort((a, b) => a - b)).toEqual(
			Array.from({ length: 17 }, (_, index) => index),
		);
		expect(orbitSlots(40, 3, 9, 27)).toHaveLength(27);
	});

	it("spaces the tiles on a ring evenly, each ring's between the previous ring's", () => {
		const slots = orbitSlots(4, 2, 4, 27);
		expect(slots.filter((slot) => slot.ring === 0).map((slot) => slot.turn)).toEqual([0, 0.5]);
		expect(slots.filter((slot) => slot.ring === 1).map((slot) => slot.turn)).toEqual([0.25, 0.75]);
		const nine = orbitSlots(3, 3, 9, 27).map((slot) => slot.turn);
		expect(nine.sort((a, b) => a - b)).toEqual([
			0, 0.111, 0.222, 0.333, 0.444, 0.556, 0.667, 0.778, 0.889,
		]);
	});

	it("places nothing without apps or rings", () => {
		expect(orbitSlots(0, 3, 9, 27)).toEqual([]);
		expect(orbitSlots(3, 0, 9, 27)).toEqual([]);
	});
});
