// @vitest-environment node
import { expect, it } from "vitest";
import { colourAt } from "./colour-at.ts";
import { type DrawnFill, type Gradient, NO_FILL } from "./fill.ts";
import { NO_ADJUSTMENTS } from "./image-adjustments.ts";
import type { DrawnObject } from "./objects.ts";

const solid = (hex: string): DrawnFill => ({
	...NO_FILL,
	kind: "solid",
	colour: { hex, theme: null, transparency: 0 },
});

const NO_ARROW = { type: "none", width: "med", length: "med" };

function shape(fill: DrawnFill, changes: Partial<DrawnObject> = {}): DrawnObject {
	return {
		name: "Shape",
		source: { name: "p:sp", attributes: {}, children: [] },
		kind: "shape",
		placeholder: null,
		left: 100,
		top: 100,
		width: 200,
		height: 100,
		rotation: 0,
		flipH: false,
		flipV: false,
		isMirrored: false,
		groupScale: { x: 1, y: 1 },
		hidden: false,
		fill,
		line: {
			kind: "none",
			colour: null,
			gradient: null,
			width: 0,
			dash: "solid",
			compound: "sng",
			cap: "flat",
			join: "a:miter",
			sketch: "lineSketchNone",
			startArrow: NO_ARROW,
			endArrow: NO_ARROW,
			source: undefined,
			colourElement: undefined,
		},
		effects: { list: undefined, shadow: null, reflection: null, glow: null, softEdge: 0 },
		bevel: null,
		text: null,
		children: [],
		table: null,
		geometry: { preset: "rect", adjustments: {} },
		image: null,
		crop: { left: 0, top: 0, right: 0, bottom: 0 },
		imageAdjustments: NO_ADJUSTMENTS,
		...changes,
	};
}

const RED = solid("#FF0000");
const at = (objects: readonly DrawnObject[], x: number, y: number) =>
	colourAt({ behind: [], objects, background: solid("#FFFFFF") }, { x, y });

it("picks the frontmost fill at a point, or the background's", () => {
	const objects = [
		shape(RED),
		shape(solid("#00FF00"), { left: 200 }),
		shape(NO_FILL),
		shape(solid("#0000FF"), { hidden: true }),
	];
	expect(at(objects, 150, 150)).toBe("#FF0000");
	expect(at(objects, 250, 150)).toBe("#00FF00");
	expect(at(objects, 50, 50)).toBe("#FFFFFF");
});

it("follows an oval's outline and a turned shape's place", () => {
	const oval = shape(RED, { geometry: { preset: "ellipse", adjustments: {} } });
	expect(at([oval], 105, 105)).toBe("#FFFFFF");
	expect(at([oval], 200, 150)).toBe("#FF0000");
	expect(at([shape(RED, { rotation: 90 })], 200, 60)).toBe("#FF0000");
	expect(at([shape(RED, { rotation: 90 })], 110, 150)).toBe("#FFFFFF");
});

it("mixes a gradient's stops, and tells of a picture that it has no one colour", () => {
	const stop = (position: number, hex: string) => ({
		position,
		colour: { hex, theme: null, transparency: 0 },
	});
	const gradient: Gradient = {
		angle: 0,
		spread: "circle",
		focus: { x: 0.5, y: 0.5 },
		turns: true,
		stops: [stop(0, "#000000"), stop(1, "#FFFFFF")],
	};
	expect(at([shape({ ...NO_FILL, kind: "gradient", gradient })], 200, 150)).toBe("#808080");
	expect(at([shape(NO_FILL, { kind: "picture", image: "a.png" })], 200, 150)).toBeNull();
});
