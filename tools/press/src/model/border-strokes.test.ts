import { expect, test } from "vitest";
import { borderStrokes } from "./border-strokes.ts";

const AREA = { left: 0, top: 0, width: 100, height: 50 };
const LINE = {
	style: "double",
	lineWidth: 2,
	width: 6,
	colour: "#000000",
	colourName: "#000000",
	hasShadow: false,
	isFrame: false,
};
const BOX = { top: LINE, bottom: LINE, left: LINE, right: LINE };

const paths = (borders: Parameters<typeof borderStrokes>[1]) =>
	borderStrokes(AREA, borders).map(({ path }) => path);

test("The lines of a double box meet at its corners, one box inside the other", () => {
	const drawn = paths(BOX);
	expect(drawn).toHaveLength(8);
	expect(drawn.slice(0, 2)).toEqual(["M-3 -2L103 -2", "M1 2L99 2"]);
});

test("A border that meets no other goes a little past its edge, over the next piece of its line", () => {
	expect(paths({ top: LINE })).toEqual(["M-0.25 -2L100.25 -2", "M-0.25 2L100.25 2"]);
});

test("A shadow stands under a box and to its right, and a wave stays within its edge", () => {
	const shadowed = { ...LINE, style: "single", width: 2, hasShadow: true };
	expect(paths({ ...BOX, bottom: shadowed, right: shadowed })).toHaveLength(8);
	const wave = { ...LINE, style: "wave", lineWidth: 0.001 };
	const [path = ""] = paths({ top: wave });
	expect(path.split("L").length).toBeLessThanOrEqual(2001);
	expect(path).toMatch(/L100.25 \S+$/);
});
