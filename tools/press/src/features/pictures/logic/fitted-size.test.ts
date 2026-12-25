import { expect, test } from "vitest";
import { fittedSize } from "./fitted-size.ts";

const frame = { width: 300, height: 200 };

test("A size grows or shrinks to the frame it is fitted into, in its own proportions", () => {
	expect(fittedSize({ width: 100, height: 50 }, frame)).toEqual({ width: 300, height: 150 });
	expect(fittedSize({ width: 100, height: 800 }, frame)).toEqual({ width: 25, height: 200 });
});

test("A size that fits already stays when it may not grow", () => {
	const small = { width: 100, height: 50 };
	expect(fittedSize(small, frame, 1)).toEqual(small);
	expect(fittedSize({ width: 600, height: 100 }, frame, 1)).toEqual({ width: 300, height: 50 });
});
