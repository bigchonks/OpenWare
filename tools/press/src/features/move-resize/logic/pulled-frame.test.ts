import { expect, test } from "vitest";
import { handlePull } from "./handle-pull.ts";
import { pulledFrame } from "./pulled-frame.ts";

const FRAME = { left: 100, top: 200, width: 150, height: 100, rotation: 0 };
const PLAIN = { keepsRatio: false, fromCentre: false };

function pulled(frame: typeof FRAME, pull: Parameters<typeof handlePull>[1]) {
	return pulledFrame(frame, { ...handlePull(frame, pull), ...pull });
}

test("The opposite corner stays, and passing it mirrors the frame", () => {
	const side = { x: -1, y: -1 };
	expect(pulled(FRAME, { ...PLAIN, side, to: { x: 80, y: 220 } })).toMatchObject({
		...{ left: 80, top: 220, width: 170, height: 80 },
		...{ flipsH: false, flipsV: false },
	});
	expect(pulled(FRAME, { ...PLAIN, side, to: { x: 270, y: 330 } })).toMatchObject({
		...{ left: 250, top: 300, width: 20, height: 30 },
		...{ flipsH: true, flipsV: true },
	});
});

test("A corner keeps the proportions by the larger change, also a smaller size", () => {
	const side = { x: 1, y: 1 };
	const to = { x: 235, y: 250 };
	const smaller = pulled(FRAME, { side, to, keepsRatio: true, fromCentre: false });
	expect(smaller).toMatchObject({ left: 100, top: 200, width: 75, height: 50 });
});

test("The opposite side of a turned frame stays where it is on the page", () => {
	// Turned a quarter, the right side points down the page, 75 pt below the middle at 175, 250.
	const turned = { ...FRAME, rotation: 90 };
	const next = pulled(turned, { ...PLAIN, side: { x: 1, y: 0 }, to: { x: 175, y: 375 } });
	expect(next.width).toBeCloseTo(200);
	expect(next.height).toBeCloseTo(100);
	expect(next.left + next.width / 2).toBeCloseTo(175);
	expect(next.top + next.height / 2).toBeCloseTo(275);
});

test("A side never vanishes, and one without a length can get one", () => {
	const flat = pulled(FRAME, { ...PLAIN, side: { x: 1, y: 0 }, to: { x: 100, y: 250 } });
	expect(flat.width).toBe(1);
	const line = { ...FRAME, height: 0 };
	const taller = pulled(line, { ...PLAIN, side: { x: 0, y: 1 }, to: { x: 0, y: 240 } });
	expect(taller).toMatchObject({ top: 200, width: 150, height: 40 });
});
