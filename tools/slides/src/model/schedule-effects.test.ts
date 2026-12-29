// @vitest-environment node
import { expect, it } from "vitest";
import { scheduleEffects } from "./schedule-effects.ts";

const effect = { start: "click", delay: 0, duration: 1, trigger: null } as const;

/** The step and the start of each effect. */
const places = (...effects: Parameters<typeof scheduleEffects>[0]) =>
	scheduleEffects(effects).map(({ step, startsAt }) => [step, startsAt]);

it("begins a step with each click, and plays the others with or after those before them", () => {
	expect(
		places(
			effect,
			{ ...effect, start: "with", delay: 0.5 },
			{ ...effect, start: "after" },
			{ ...effect, start: "with" },
			effect,
		),
	).toEqual([
		[1, 0],
		[1, 0.5],
		[1, 1.5],
		[1, 1.5],
		[2, 0],
	]);
});

it("plays the effects before the first click as the slide shows", () => {
	expect(places({ ...effect, start: "after" }, effect)).toEqual([
		[0, 0],
		[1, 0],
	]);
});

it("keeps the effects that a click on an object starts out of the steps", () => {
	expect(places({ ...effect, trigger: "4" }, effect)).toEqual([
		[null, 0],
		[1, 0],
	]);
});
