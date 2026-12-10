import { expect, test } from "vitest";
import { zeroCrossingNear } from "./zero-crossing-near.ts";

test("finds the quietest sample beside a nearby crossing, the nearer between equals", () => {
	const wave = new Float32Array([0.5, 0.3, -0.05, -0.4, -0.2, 0.2, 0.6, 0.7]);
	expect(zeroCrossingNear([wave], 0, 3)).toBe(2);
	expect(zeroCrossingNear([wave], 6, 2)).toBe(5);
	expect(zeroCrossingNear([new Float32Array([0.5, 0.6, 0.7, 0.8, 0.9])], 2, 1)).toBe(2);
});

test("sums the channels and counts silence as a crossing", () => {
	const left = new Float32Array([0.4, 0.3, 0.2, 0.1, 0.2]);
	const right = new Float32Array([0, 0, 0, 0, 0]);
	expect(zeroCrossingNear([left, right], 1, 4)).toBe(3);
});
