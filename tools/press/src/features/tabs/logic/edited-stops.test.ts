import { expect, test } from "vitest";
import { editedStops } from "./edited-stops.ts";

const LEFT = { position: 100, alignment: "Left", leader: "None" } as const;
const RIGHT = { position: 300, alignment: "Right", leader: "Dots" } as const;

test("A stop that is set stands in order, and replaces the one at its position", () => {
	const centre = { ...LEFT, position: 200, alignment: "Centre" } as const;
	expect(editedStops([LEFT, RIGHT], { clear: [], stops: [centre] })).toEqual([LEFT, centre, RIGHT]);
	const bar = { ...LEFT, position: 100.01, alignment: "Bar" } as const;
	expect(editedStops([LEFT, RIGHT], { clear: [], stops: [bar] })).toEqual([bar, RIGHT]);
});

test("Stops are cleared before others are set", () => {
	expect(editedStops([LEFT, RIGHT], { clear: [100, 50], stops: [] })).toEqual([RIGHT]);
	expect(editedStops([LEFT, RIGHT], { clear: "all", stops: [LEFT] })).toEqual([LEFT]);
	expect(editedStops([LEFT], { clear: [100], stops: [LEFT] })).toEqual([LEFT]);
});
