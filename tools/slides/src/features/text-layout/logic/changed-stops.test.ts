// @vitest-environment node
import { expect, it } from "vitest";
import { changedStops } from "./changed-stops.ts";

const stop = (position: number, alignment = "Left") => ({ position, alignment });

it("clears stops, then sets others in order, in place of those at their positions", () => {
	const stops = [stop(36), stop(72), stop(144)];
	const change = { clear: [72], set: [stop(200), stop(36, "Right"), stop(100)] };
	expect(changedStops(stops, change)).toEqual([stop(36, "Right"), stop(100), stop(144), stop(200)]);
});

it("clears all of them", () => {
	expect(changedStops([stop(36), stop(72)], { clear: "all", set: [] })).toEqual([]);
	expect(changedStops([stop(36)], { clear: "all", set: [stop(9)] })).toEqual([stop(9)]);
});
