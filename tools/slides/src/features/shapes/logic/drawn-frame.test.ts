// @vitest-environment node
import { describe, expect, it } from "vitest";
import { drawnFrame } from "./drawn-frame.ts";

const PLAIN = { isLine: false, keepsShape: false, fromCentre: false };
const START = { x: 100, y: 100 };

describe("drawnFrame", () => {
	it("spans the drag, whichever way it goes, and turns only lines round", () => {
		const drag = { ...PLAIN, from: START, to: { x: 40, y: 130 } };
		const frame = { left: 40, top: 100, width: 60, height: 30 };
		expect(drawnFrame(drag)).toEqual({ ...frame, flipH: false, flipV: false });
		expect(drawnFrame({ ...drag, isLine: true })).toEqual({ ...frame, flipH: true, flipV: false });
	});

	it("keeps a line to the nearest 45 degrees with Shift", () => {
		const line = { ...PLAIN, from: START, isLine: true, keepsShape: true };
		expect(drawnFrame({ ...line, to: { x: 300, y: 120 } })).toMatchObject({
			width: 200,
			height: 0,
		});
		expect(drawnFrame({ ...line, to: { x: 110, y: 0 } })).toMatchObject({ width: 0, top: 0 });
		expect(drawnFrame({ ...line, to: { x: 300, y: 200 } })).toMatchObject({
			width: 200,
			height: 200,
		});
	});

	it("grows from its centre into a square with Shift and Ctrl", () => {
		const drag = { from: START, to: { x: 90, y: 150 }, keepsShape: true, fromCentre: true };
		expect(drawnFrame({ ...drag, isLine: false })).toMatchObject({
			left: 50,
			top: 50,
			width: 100,
			height: 100,
		});
	});
});
