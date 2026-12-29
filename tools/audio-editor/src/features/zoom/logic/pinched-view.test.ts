import { expect, test } from "vitest";
import { pinchedView } from "./pinched-view.ts";

const view = { start: 10, end: 20 };

test("fingers moving apart zoom in about the time between them", () => {
	const zoomed = pinchedView(view, 400, { middle: 200, apart: 100 }, { middle: 200, apart: 200 });
	expect(zoomed).toEqual({ start: 12.5, end: 17.5 });
});

test("two fingers moving sideways scroll, and not before 0 s", () => {
	const from = { middle: 200, apart: 100 };
	expect(pinchedView(view, 400, from, { middle: 100, apart: 100 })).toEqual({
		start: 12.5,
		end: 22.5,
	});
	expect(pinchedView(view, 100, from, { middle: 2000, apart: 100 }).start).toBe(0);
});

test("fingers that meet do not zoom out without end", () => {
	const { start, end } = pinchedView(view, 400, { middle: 0, apart: 240 }, { middle: 0, apart: 0 });
	expect(end - start).toBeCloseTo(100);
});
