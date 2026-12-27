import type { SlidesColour } from "@openware/tool-sdk/headless";
import { hexOf, rgbOf } from "./colour-maths.ts";
import { type DrawnFill, NO_FILL } from "./fill.ts";
import type { DrawnObject } from "./objects.ts";
import type { SlideDrawing } from "./presentation.ts";
import { propertiesOf } from "./read-transform.ts";
import { isPainted, type Paint } from "./sheet-canvas.ts";
import type { DrawnCell, DrawnTable } from "./table.ts";
import type { DrawnRun, DrawnText } from "./text.ts";
import type { DrawnEffects } from "./visual-effects.ts";

/** The colours that slides are drawn in. */
export const COLOUR_MODES = ["colour", "greyscale", "black-and-white"] as const;
export type ColourMode = (typeof COLOUR_MODES)[number];

type GreyMode = Exclude<ColourMode, "colour">;

/** What a colour turns into. */
type Tone = "grey" | "light" | "inverse" | "black" | "white";

/** The tones of an object's parts. */
interface Tones {
	readonly fill: Tone;
	readonly line: Tone;
	readonly text: Tone;
}

/** How bright each tone makes a colour that is as bright as given, from 0 to 1. */
const BRIGHTNESS: Readonly<Record<Tone, (brightness: number) => number>> = {
	grey: (brightness) => brightness,
	light: (brightness) => (1 + brightness) / 2,
	inverse: (brightness) => 1 - brightness,
	black: () => 0,
	white: () => 1,
};

/** The tones of the settings that an object can have for these modes, by the names that bwMode gives them. */
const SETTINGS: ReadonlyMap<string, Tones> = new Map<string, Tones>([
	["gray", { fill: "grey", line: "grey", text: "grey" }],
	["ltGray", { fill: "light", line: "light", text: "grey" }],
	["invGray", { fill: "inverse", line: "inverse", text: "inverse" }],
	["grayWhite", { fill: "white", line: "grey", text: "grey" }],
	["blackGray", { fill: "grey", line: "black", text: "black" }],
	["blackWhite", { fill: "white", line: "black", text: "black" }],
	["black", { fill: "black", line: "black", text: "black" }],
	["white", { fill: "white", line: "white", text: "white" }],
]);

/** The tones of an object that leaves them to the mode. In greyscale, text on a fill keeps its contrast with it. */
function automaticTones(mode: GreyMode, isFilled: boolean): Tones {
	if (mode === "black-and-white") return { fill: "white", line: "black", text: "black" };
	return { fill: "grey", line: "black", text: isFilled ? "grey" : "black" };
}

/** Whether a tone makes every colour the same, and so leaves nothing of a gradient or an image. */
function isFlat(tone: Tone): boolean {
	return tone === "black" || tone === "white";
}

function toned(colour: SlidesColour, tone: Tone): SlidesColour {
	const [red, green, blue] = rgbOf(colour.hex);
	const brightness = BRIGHTNESS[tone](0.299 * red + 0.587 * green + 0.114 * blue);
	return { ...colour, hex: hexOf([brightness, brightness, brightness]) };
}

/** A fill or line in a tone. */
function tonedPaint<Painted extends Paint>(paint: Painted, tone: Tone): Painted {
	if (!isPainted(paint)) return paint;
	const { colour, gradient } = paint;
	const stops = gradient?.stops.map((stop) => ({ ...stop, colour: toned(stop.colour, tone) }));
	if (isFlat(tone)) {
		const [first] = stops ?? [];
		return {
			...paint,
			colour: colour ? toned(colour, tone) : (first?.colour ?? null),
			gradient: null,
		};
	}
	return {
		...paint,
		colour: colour && toned(colour, tone),
		gradient: gradient && { ...gradient, stops: stops ?? [] },
	};
}

/** A fill in a tone. A flat one covers the image of a picture fill, and the dots of a pattern. */
function tonedFill(fill: DrawnFill, tone: Tone): DrawnFill {
	const { image, pattern } = fill;
	if (isFlat(tone) && (image !== null || pattern !== null)) {
		const colour = toned({ hex: "#000000", theme: null, transparency: 0 }, tone);
		return { ...NO_FILL, kind: "solid", colour };
	}
	return {
		...tonedPaint(fill, tone),
		pattern: pattern && {
			...pattern,
			foreground: toned(pattern.foreground, tone),
			background: toned(pattern.background, tone),
		},
	};
}

/** A run in a tone. Its highlight and shadow show only where the text keeps its own brightness, as it could be lost on them otherwise. */
function tonedRun(run: DrawnRun, tone: Tone): DrawnRun {
	const { highlight, shadow } = tone === "grey" ? run : { highlight: null, shadow: null };
	return {
		...run,
		colour: toned(run.colour, tone),
		highlight: highlight && toned(highlight, tone),
		shadow: shadow && { ...shadow, colour: toned(shadow.colour, tone) },
	};
}

function tonedText(text: DrawnText, tone: Tone): DrawnText {
	const paragraphs = text.paragraphs.map((paragraph) => ({
		...paragraph,
		runs: paragraph.runs.map((run) => tonedRun(run, tone)),
		bullet: {
			...paragraph.bullet,
			colour: paragraph.bullet.colour && toned(paragraph.bullet.colour, tone),
		},
	}));
	return { ...text, paragraphs };
}

/** Effects in the tone of what they are around. As in text, their colours show only where it keeps its own brightness. */
function tonedEffects(effects: DrawnEffects, tone: Tone): DrawnEffects {
	const { shadow, glow } = tone === "grey" ? effects : { shadow: null, glow: null };
	return {
		...effects,
		shadow: shadow && { ...shadow, colour: toned(shadow.colour, tone) },
		glow: glow && { ...glow, colour: toned(glow.colour, tone) },
	};
}

function hasFill({ fill }: Pick<DrawnObject, "fill">): boolean {
	return isPainted(fill) || fill.image !== null || fill.pattern !== null;
}

function tonedCell(cell: DrawnCell, tonesFor: (isFilled: boolean) => Tones): DrawnCell {
	const tones = tonesFor(hasFill(cell));
	const { left, right, top, bottom } = cell.borders;
	return {
		...cell,
		text: tonedText(cell.text, tones.text),
		fill: tonedFill(cell.fill, tones.fill),
		borders: {
			left: tonedPaint(left, tones.line),
			right: tonedPaint(right, tones.line),
			top: tonedPaint(top, tones.line),
			bottom: tonedPaint(bottom, tones.line),
		},
	};
}

function tonedTable(table: DrawnTable, tonesFor: (isFilled: boolean) => Tones): DrawnTable {
	return {
		...table,
		cells: table.cells.map((row) => row.map((cell) => tonedCell(cell, tonesFor))),
	};
}

/** An object's own setting for these modes, as bwMode names it: auto where it has none. */
function settingOf({ source }: DrawnObject): string {
	return propertiesOf(source)?.attributes.bwMode ?? source.attributes.bwMode ?? "auto";
}

/** A picture without its image, as one that is set to be all black or all white shows. */
function withoutImage(object: DrawnObject, tone: Tone): DrawnObject {
	return { ...object, image: null, fill: tonedFill({ ...object.fill, image: object.image }, tone) };
}

function tonedObject(object: DrawnObject, mode: GreyMode): DrawnObject {
	const setting = settingOf(object);
	if (setting === "hidden") return { ...object, hidden: true };
	const tonesFor = (isFilled: boolean) => SETTINGS.get(setting) ?? automaticTones(mode, isFilled);
	const tones = tonesFor(hasFill(object));
	const drawn: DrawnObject = {
		...object,
		fill: tonedFill(object.fill, tones.fill),
		line: tonedPaint(object.line, tones.line),
		text: object.text && tonedText(object.text, tones.text),
		effects: tonedEffects(object.effects, tones.fill),
		table: object.table && tonedTable(object.table, tonesFor),
		children: object.children.map((child) => tonedObject(child, mode)),
	};
	const isCovered = object.image !== null && (setting === "black" || setting === "white");
	return isCovered ? withoutImage({ ...drawn, image: object.image }, tones.fill) : drawn;
}

/** The background of every slide drawn without colours, which leaves paper as it is. */
const WHITE: DrawnFill = {
	...NO_FILL,
	kind: "solid",
	colour: { hex: "#FFFFFF", theme: null, transparency: 0 },
};

/** A slide or page of notes as it is drawn in a mode: each object by its own setting for it. Its images keep their colours, which the canvas leaves out. */
export function inColourMode<
	Drawing extends Pick<SlideDrawing, "background" | "behind" | "objects">,
>(drawing: Drawing, mode: ColourMode): Drawing {
	if (mode === "colour") return drawing;
	return {
		...drawing,
		background: WHITE,
		behind: drawing.behind.map((object) => tonedObject(object, mode)),
		objects: drawing.objects.map((object) => tonedObject(object, mode)),
	};
}
