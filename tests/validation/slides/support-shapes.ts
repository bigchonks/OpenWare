import { expect } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	adjustmentIn,
	customPathsIn,
	type Frame,
	type Point,
	type Subpath,
} from "../../harness/office/geometry.ts";
import type { Random } from "../../harness/seed.ts";
import {
	expectNear,
	find,
	makeDeck,
	type Pptx,
	type PptxFill,
	type PptxShape,
	type PptxSlide,
	type Slides,
	savePptx,
	shapeNamed,
	TOLERANCE,
	word,
	writePptx,
	type XmlElement,
} from "./support.ts";

// What the tests of part C's shapes features share: seeded decks and drawings, and readings of a
// saved shape that support.ts does not summarise: custom geometry paths as points on the slide,
// whether a point lies inside one, adjustment values, click actions, embedded pictures and how
// light a theme colour is. What Press's tests read the same way is in tests/harness/office/.

export {
	boundsOf,
	centre,
	corners,
	expectPoint,
	expectSamePoints,
	type Frame,
	leftPoint,
	type Point,
	rightPoint,
	type Subpath,
} from "../../harness/office/geometry.ts";
export {
	byLocalName,
	colourAt,
	gradientStops,
	lightness,
	pngSize,
	randomHex,
} from "../../harness/office/look.ts";

/** A shape of a made deck's third slide. Lengths in points. */
export interface PlacedShape extends Frame {
	readonly name: string;
	/** Its text: a word for the box, empty for the circle. */
	readonly text: string;
}

export interface PairDeck {
	readonly file: HeadlessFile;
	/** A rectangle filled Accent 1 holding a word, like deck.pptx's Box. */
	readonly box: PlacedShape;
	/** A circle to the box's right, filled Accent 2 or the colour given, like deck.pptx's Circle. */
	readonly circle: PlacedShape;
}

/**
 * A deck shaped like deck.pptx whose third slide holds, after Title 1, a rectangle and a circle
 * with made-up names, sizes and places: the box between 200 and 520 pt across and 190 and 400 pt
 * down, the circle at least 60 pt to its right, both in the default shape style. `circleFill` is
 * the circle's own fill (accent2 unless given, or #RRGGBB); `level` puts the circle's centre within
 * a quarter of its radius of the box's middle, so its right connection point is the one nearest
 * the box's left one once it is moved to the box's left.
 */
export function boxAndCircle(
	values: Random,
	options: { circleFill?: string; level?: boolean } = {},
): PairDeck {
	const deck = makeDeck(values);
	const taken = [...deck.titles, deck.subtitle, ...deck.points, ...deck.shapes.map((s) => s.name)];
	const [boxName, text] = [word(values, taken), word(values, taken)];
	const circleName = word(values, [...taken, boxName, text]);
	const width = values.int(100, 200);
	const height = values.int(60, 150);
	const box = {
		name: boxName,
		left: values.int(200, 320),
		top: values.int(190, 250),
		width,
		height,
		text,
	};
	const size = values.int(80, 150);
	const middle = box.top + box.height / 2;
	const top = options.level
		? Math.round(middle - size / 2 + values.int(-Math.floor(size / 8), Math.floor(size / 8)))
		: values.int(150, 250);
	const circle = {
		name: circleName,
		left: values.int(box.left + box.width + 60, 920 - size),
		top,
		width: size,
		height: size,
		text: "",
	};
	const [first, second, third] = deck.spec.slides;
	if (first === undefined || second === undefined || third === undefined)
		throw new Error("A made deck has three slides");
	const round = { name: circle.name, left: circle.left, top, width: size, height: size };
	const spec = {
		slides: [
			first,
			second,
			{
				...third,
				shapes: [
					{ ...box, fill: "accent1" },
					{ ...round, geometry: "ellipse", fill: options.circleFill ?? "accent2" },
				],
			},
		],
	};
	return { file: { name: deck.file.name, bytes: writePptx(spec) }, box, circle };
}

/** A rectangle, and an oval centred on its bottom-right corner that reaches into it but not past its other edges. */
export interface Overlap {
	readonly rectangle: Frame;
	readonly oval: Frame;
	/** A point inside both, one inside the rectangle alone and one inside the oval alone. */
	readonly inBoth: Point;
	readonly inRectangle: Point;
	readonly inOval: Point;
}

/** An overlapping rectangle and oval like the merge criteria's 100,100 to 300,200 and 200,150 to 400,250 pt. */
export function overlap(values: Random): Overlap {
	const rectangle = {
		left: values.int(60, 300),
		top: values.int(60, 150),
		width: values.int(120, 300),
		height: values.int(80, 180),
	};
	const a = values.int(Math.round(rectangle.width * 0.3), Math.round(rectangle.width * 0.8));
	const b = values.int(Math.round(rectangle.height * 0.3), Math.round(rectangle.height * 0.8));
	const [cx, cy] = [rectangle.left + rectangle.width, rectangle.top + rectangle.height];
	return {
		rectangle,
		oval: { left: cx - a, top: cy - b, width: 2 * a, height: 2 * b },
		inBoth: [cx - a * 0.3, cy - b * 0.3],
		inRectangle: [rectangle.left + rectangle.width * 0.1, rectangle.top + rectangle.height * 0.1],
		inOval: [cx + a * 0.5, cy + b * 0.3],
	};
}

/** Saves as File > Save does, and reads the saved presentation and its slide at `position`, from 1. */
export async function savedSlide(
	tool: Slides,
	position: number,
): Promise<{ readonly pptx: Pptx; readonly slide: PptxSlide }> {
	const pptx = await savePptx(tool);
	const slide = pptx.slides[position - 1];
	if (slide === undefined) throw new Error(`The saved presentation has no slide ${position}`);
	return { pptx, slide };
}

/** Saves as File > Save does, and reads the shape named `name` on the saved slide at `position`. */
export async function savedShape(tool: Slides, position: number, name: string): Promise<PptxShape> {
	return shapeNamed((await savedSlide(tool, position)).slide, name);
}

/** Expects each of `sides` of a frame to be what `expected` gives, within 0.1 pt. */
export function expectSides(
	actual: Frame,
	expected: Partial<Frame>,
	tolerance: number = TOLERANCE.length,
): void {
	for (const [side, value] of Object.entries(expected) as [keyof Frame, number][]) {
		expectNear(actual[side], value, tolerance, side);
	}
}

/** Draws a frame's shape by dragging from its top-left to its bottom-right corner, and returns the new object's name. */
export async function drawFrame(tool: Slides, shape: string, frame: Frame): Promise<string> {
	await tool.run("shape.draw", {
		shape,
		x: frame.left,
		y: frame.top,
		toX: frame.left + frame.width,
		toY: frame.top + frame.height,
	});
	return tool.state().selection.objects[0] ?? "";
}

/** Draws `overlap`'s rectangle and oval on the current slide and selects them, the rectangle first. */
export async function drawOverlap(tool: Slides, shapes: Overlap): Promise<[string, string]> {
	const rectangle = await drawFrame(tool, "Rectangle", shapes.rectangle);
	const oval = await drawFrame(tool, "Oval", shapes.oval);
	await tool.run("object.select", { objects: [rectangle] });
	await tool.run("object.select", { objects: [oval], mode: "toggle" });
	return [rectangle, oval];
}

/** Expects one of `frames` to be `expected` within 0.1 pt. */
export function expectOneFrame(frames: readonly Frame[], expected: Frame): void {
	const near = (frame: Frame) =>
		(["left", "top", "width", "height"] as const).every(
			(side) => Math.abs(frame[side] - expected[side]) <= TOLERANCE.length,
		);
	expect(frames.some(near), `${JSON.stringify(expected)} among ${JSON.stringify(frames)}`).toBe(
		true,
	);
}

/** Whether a point of the slide lies inside a saved custom shape's filled area, each subpath closed, by the even-odd rule. */
export function insideShape(shape: PptxShape, [x, y]: Point): boolean {
	let inside = false;
	for (const subpath of customPaths(shape).filter((each) => each.filled)) {
		const outline = subpath.outline;
		outline.forEach((point, index) => {
			const previous = outline[(index + outline.length - 1) % outline.length] ?? point;
			const crosses = point[1] > y !== previous[1] > y;
			if (
				crosses &&
				x < ((previous[0] - point[0]) * (y - point[1])) / (previous[1] - point[1]) + point[0]
			)
				inside = !inside;
		});
	}
	return inside;
}

/** The subpaths of a saved shape's a:custGeom, with their points on the slide in points; empty for a shape without one. */
export function customPaths(shape: PptxShape): Subpath[] {
	return customPathsIn(find(shape.xml, "p:spPr"), shape);
}

// Other readings of a saved shape

/** The value of a preset's adjustment, such as adj of roundRect, or undefined when it has none. */
export function adjustment(shape: PptxShape, name: string): number | undefined {
	return adjustmentIn(find(shape.xml, "p:spPr"), name);
}

/** A shape's click action (p:cNvPr's a:hlinkClick), or undefined when it has none. */
export function clickAction(shape: PptxShape): XmlElement | undefined {
	const nonVisual = shape.xml.children.find((child) => child.name.startsWith("p:nv"));
	return find(nonVisual, "p:cNvPr/a:hlinkClick");
}

/** The bytes of the picture a blip fill embeds, through the slide's relationship. */
export function embeddedPicture(
	pptx: Pptx,
	slide: PptxSlide,
	fill: PptxFill,
): {
	readonly path: string;
	readonly bytes: Uint8Array;
} {
	const id = find(fill.xml, "a:blip")?.attributes["r:embed"] ?? "";
	const path = pptx.relationships(slide.path).find((each) => each.id === id)?.target;
	if (path === undefined) throw new Error(`${slide.path} has no picture for the blip ${id}`);
	return { path, bytes: pptx.bytes(path) };
}
