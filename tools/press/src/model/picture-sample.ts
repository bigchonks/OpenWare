import { colourSeen } from "./colour-steps.ts";
import type { PictureLook } from "./picture-look.ts";
import { Sketch } from "./sketch.ts";
import type { SketchedSheet } from "./sketch-sheet.ts";

/** The size of a sample, in units of its own. */
const WIDTH = 59;
const HEIGHT = 39;

/** What is behind the scene, which shows through a transparent one. */
const SQUARE = 6.5;
const PAPER = "#FFFFFF";
const CHECK = "#B8BEC8";

/** The scene that samples show, from back to front. */
const SCENE = [
	{ colour: "#8CC4F0", path: `M0 0H${WIDTH}V${HEIGHT}H0Z` },
	{ colour: "#FFD24A", path: "M39 11a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z" },
	{ colour: "#6A6F8C", path: "M4 31L20 9L36 31Z" },
	{ colour: "#C2553D", path: "M24 31L35 18L46 31Z" },
	{ colour: "#4E9A46", path: `M0 28Q30 22 ${WIDTH} 29V${HEIGHT}H0Z` },
];

/** The squares of a checked background, every other one of them. */
function checks(): string {
	const rows = Array.from({ length: HEIGHT / SQUARE }, (_, row) => row);
	const columns = Array.from({ length: Math.ceil(WIDTH / SQUARE) }, (_, column) => column);
	return rows
		.flatMap((row) => columns.filter((column) => (row + column) % 2 === 0).map((at) => [at, row]))
		.map(([x = 0, y = 0]) => `M${x * SQUARE} ${y * SQUARE}h${SQUARE}v${SQUARE}h-${SQUARE}Z`)
		.join("");
}

/** A small scene as a picture with a look shows it. */
export function pictureSample(look: PictureLook): SketchedSheet {
	const sketch = new Sketch();
	sketch.path(`M0 0H${WIDTH}V${HEIGHT}H0Z`, { hex: PAPER }, undefined);
	sketch.path(checks(), { hex: CHECK }, undefined);
	sketch.faded(1 - look.transparency / 100, () => {
		for (const { colour, path } of SCENE) {
			sketch.path(path, { hex: colourSeen(colour, look) }, undefined);
		}
	});
	return { width: WIDTH, height: HEIGHT, marks: sketch.marks };
}
