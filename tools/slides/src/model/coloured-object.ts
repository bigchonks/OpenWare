import type { SlidesColour } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import { covered, hexOf, hslOf, type Rgb, rgbFromHsl, rgbOf } from "./colour-maths.ts";
import type { ColouredPart } from "./effect-behaviours.ts";
import type { ColourChange, Look } from "./effect-look.ts";
import { type DrawnFill, NO_FILL } from "./fill.ts";
import type { DrawnLine } from "./line.ts";
import type { ObjectLooks } from "./object-looks.ts";
import type { DrawnObject } from "./objects.ts";
import type { DrawnParagraph, DrawnRun } from "./text.ts";

/** What a look changes of the colours and the letters of an object. */
type Paint = Pick<Look, "colours" | "isBold" | "isUnderlined">;

function clamp(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** A colour with its hue turned by degrees, and its saturation and lightness changed. */
function shifted(colour: Rgb, [turn, saturation, lightness]: readonly [number, number, number]) {
	const [hue, before, light] = hslOf(colour);
	const turned = (((hue + turn) % 360) + 360) % 360;
	return rgbFromHsl([turned, clamp(before + saturation), clamp(light + lightness)]);
}

/** A colour after a change has come as far as its share. */
function withChange(colour: Rgb, { to, shift, share }: ColourChange, context: DrawingContext): Rgb {
	const target = to && colourInside(to, context);
	if (target !== undefined) return covered(colour, rgbOf(target.hex), share);
	if (shift === undefined) return colour;
	const [turn, saturation, lightness] = shift;
	return shifted(colour, [turn * share, saturation * share, lightness * share]);
}

/** The changes that are on a part of an object. */
function changesOf({ colours }: Paint, part: ColouredPart): ColourChange[] {
	return colours.filter((change) => change.part === part);
}

function changedColour(
	colour: SlidesColour,
	changes: readonly ColourChange[],
	context: DrawingContext,
): SlidesColour {
	const rgb = changes.reduce((now, change) => withChange(now, change, context), rgbOf(colour.hex));
	return { ...colour, hex: hexOf(rgb) };
}

/** A fill in the colours that changes give it. A gradient keeps its stops; nothing else without a colour changes. */
function paintedFill(
	fill: DrawnFill,
	changes: readonly ColourChange[],
	context: DrawingContext,
): DrawnFill {
	const { colour, gradient } = fill;
	if (changes.length === 0) return fill;
	if (colour !== null) {
		return { ...NO_FILL, kind: "solid", colour: changedColour(colour, changes, context) };
	}
	if (gradient === null) return fill;
	const stops = gradient.stops.map((stop) => ({
		...stop,
		colour: changedColour(stop.colour, changes, context),
	}));
	return { ...fill, gradient: { ...gradient, stops } };
}

function paintedLine(
	line: DrawnLine,
	changes: readonly ColourChange[],
	context: DrawingContext,
): DrawnLine {
	const { colour } = line;
	if (changes.length === 0 || colour === null) return line;
	return { ...line, colour: changedColour(colour, changes, context) };
}

function paintedRun(run: DrawnRun, paint: Paint, context: DrawingContext): DrawnRun {
	return {
		...run,
		colour: changedColour(run.colour, changesOf(paint, "text"), context),
		bold: run.bold || paint.isBold,
		underline: paint.isUnderlined && run.underline === "none" ? "sng" : run.underline,
	};
}

function isPlain({ colours, isBold, isUnderlined }: Paint): boolean {
	return colours.length === 0 && !isBold && !isUnderlined;
}

/** What two looks change, the second one after the first. */
function together(first: Paint, second: Paint | undefined): Paint {
	if (second === undefined) return first;
	return {
		colours: [...first.colours, ...second.colours],
		isBold: first.isBold || second.isBold,
		isUnderlined: first.isUnderlined || second.isUnderlined,
	};
}

/** An object in the colours, and with the letters, that effects give it: the object itself where they change none. */
export function colouredObject(
	object: DrawnObject,
	looks: ObjectLooks,
	context: DrawingContext,
): DrawnObject {
	const { text } = object;
	if ([looks.object, looks.shape, ...looks.paragraphs].every(isPlain)) return object;
	const outside = together(looks.object, looks.shape);
	const painted = (paragraph: DrawnParagraph, index: number): DrawnParagraph => {
		const paint = together(looks.object, looks.paragraphs[index]);
		return { ...paragraph, runs: paragraph.runs.map((run) => paintedRun(run, paint, context)) };
	};
	return {
		...object,
		fill: paintedFill(object.fill, changesOf(outside, "fill"), context),
		line: paintedLine(object.line, changesOf(outside, "line"), context),
		text: text && { ...text, paragraphs: text.paragraphs.map(painted) },
	};
}
