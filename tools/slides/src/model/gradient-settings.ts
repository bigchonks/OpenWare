import { colourInside, type DrawingContext } from "./colour.ts";
import {
	gradientElement,
	gradientVariation,
	linearElement,
	stopElement,
} from "./gradient-variations.ts";
import { brightnessOf, nameOfColour, withBrightness } from "./named-colour.ts";
import { schemeColour } from "./shape-style.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	isSameElement,
	numberAttribute,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The ways a gradient runs, by the names commands take, with what the path of an a:path names each. */
const PATHS = { linear: null, radial: "circle", rectangular: "rect", path: "shape" } as const;
export type GradientType = keyof typeof PATHS;
export const GRADIENT_TYPES = Object.keys(PATHS) as readonly GradientType[];

/** Where a gradient that spreads starts: the insets of its a:fillToRect, and of the a:tileRect that has it reach the far corner. */
const FOCUSES = {
	centre: { from: { l: 50_000, t: 50_000, r: 50_000, b: 50_000 }, tile: {} },
	"top-left": { from: { r: 100_000, b: 100_000 }, tile: { l: -100_000, t: -100_000 } },
	"top-right": { from: { l: 100_000, b: 100_000 }, tile: { t: -100_000, r: -100_000 } },
	"bottom-left": { from: { t: 100_000, r: 100_000 }, tile: { l: -100_000, b: -100_000 } },
	"bottom-right": { from: { l: 100_000, t: 100_000 }, tile: { r: -100_000, b: -100_000 } },
} as const;
export type GradientFocus = keyof typeof FOCUSES;
export const GRADIENT_FOCUSES = Object.keys(FOCUSES) as readonly GradientFocus[];

/** The angle of a gradient that is made linear: from top to bottom. */
const USUAL_ANGLE = 90;

/** A stop as the pane shows it and commands take it. Shares are of 100 percent. */
export interface StopSettings {
	readonly position: number;
	readonly colour: string;
	readonly transparency: number;
	readonly brightness: number;
}

/** A gradient as the Format Shape pane shows it. */
export interface GradientSettings {
	readonly type: GradientType;
	/** Where it spreads from, or undefined for a linear one and for a place that has no name. */
	readonly direction: GradientFocus | undefined;
	/** Degrees clockwise from left to right, or null for one that is not linear. */
	readonly angle: number | null;
	readonly stops: readonly StopSettings[];
	readonly rotateWithShape: boolean;
}

function typeOf(gradient: XmlElement): GradientType {
	const path = findChild(gradient, "a:path");
	if (path === undefined) return "linear";
	return GRADIENT_TYPES.find((type) => PATHS[type] === path.attributes.path) ?? "path";
}

function focusElement(focus: GradientFocus): XmlElement {
	return element("a:fillToRect", FOCUSES[focus].from);
}

function focusOf(gradient: XmlElement): GradientFocus | undefined {
	const area = findChild(gradient, "a:path/a:fillToRect");
	return area && GRADIENT_FOCUSES.find((focus) => isSameElement(focusElement(focus), area));
}

/** A stop as the pane shows it. One whose colour is changed in ways that the pane has no field for is the colour that it shows. */
function stopSettings(stop: XmlElement, context: DrawingContext): StopSettings[] {
	const [colour] = childElements(stop);
	const drawn = colourInside(stop, context);
	if (colour === undefined || drawn === undefined) return [];
	const brightness = brightnessOf(colour);
	const plain =
		brightness === undefined
			? { ...drawn, theme: null }
			: colourInside(element("a:gs", {}, [withBrightness(colour, 0)]), context);
	return [
		{
			position: numberAttribute(stop, "pos", 0) / 1000,
			colour: nameOfColour(plain ?? drawn),
			transparency: drawn.transparency,
			brightness: brightness ?? 0,
		},
	];
}

/** An a:gradFill as the pane shows it. */
export function gradientSettings(gradient: XmlElement, context: DrawingContext): GradientSettings {
	const type = typeOf(gradient);
	const stops = childrenNamed(findChild(gradient, "a:gsLst"), "a:gs");
	return {
		type,
		direction: focusOf(gradient),
		angle: type === "linear" ? angleOf(gradient) : null,
		stops: stops.flatMap((stop) => stopSettings(stop, context)),
		rotateWithShape: booleanAttribute(gradient, "rotWithShape") ?? true,
	};
}

function angleOf(gradient: XmlElement): number {
	return numberAttribute(findChild(gradient, "a:lin"), "ang", USUAL_ANGLE * 60_000) / 60_000;
}

/** What a gradient is changed to. What is left out stays. */
export interface GradientChange {
	readonly type?: GradientType | undefined;
	readonly direction?: GradientFocus | undefined;
	readonly angle?: number | undefined;
	/** The new stops, as elements. */
	readonly stops?: readonly XmlElement[] | undefined;
	readonly rotateWithShape?: boolean | undefined;
}

/** What runs a gradient of a type that spreads from a place. */
function spreadElements(type: GradientType, focus: GradientFocus): XmlElement[] {
	const path = PATHS[type] ?? undefined;
	return [
		element("a:path", { path }, [focusElement(focus)]),
		element("a:tileRect", FOCUSES[focus].tile),
	];
}

/** What a changed gradient runs along, or undefined when that stays as it is. */
function changedRun(gradient: XmlElement, change: GradientChange): XmlElement[] | undefined {
	const { type = typeOf(gradient), direction, angle } = change;
	const isSameRun = type === typeOf(gradient) && direction === undefined && angle === undefined;
	if (isSameRun) return undefined;
	if (type === "linear") return [linearElement(angle ?? angleOf(gradient))];
	return spreadElements(type, direction ?? focusOf(gradient) ?? "centre");
}

/** What an a:gradFill may hold, in order. */
const ORDER = ["a:gsLst", "a:lin", "a:path", "a:tileRect"];

/** An a:gradFill with some of its settings changed. */
export function changedGradient(gradient: XmlElement, change: GradientChange): XmlElement {
	const { stops, rotateWithShape } = change;
	const run = changedRun(gradient, change);
	const replaced = [
		...(stops === undefined ? [] : ["a:gsLst"]),
		...(run === undefined ? [] : ["a:lin", "a:path", "a:tileRect"]),
	];
	const added = [...(stops === undefined ? [] : [element("a:gsLst", {}, stops)]), ...(run ?? [])];
	const changed = withElements(gradient, { order: ORDER, replaced, added });
	if (rotateWithShape === undefined) return changed;
	const attributes = { ...changed.attributes, rotWithShape: rotateWithShape ? "1" : "0" };
	return { ...changed, attributes };
}

/** What the presets of a kind have in common: how they run, and how bright each stop makes their accent colour. */
interface PresetPattern {
	/** The angle of a linear one, or how far down the shape the middle of a circular one is. */
	readonly run: { readonly angle: number } | { readonly down: number };
	readonly stops: readonly (readonly [position: number, brightness: number])[];
}

const SPOTLIGHT = [
	[0, 60],
	[46, 5],
	[100, -40],
] as const;

/** The kinds of the pane's Preset gradients, by the names that commands take, from the top row down. */
const GRADIENT_PRESETS = {
	"Light Gradient": {
		run: { angle: 90 },
		stops: [
			[0, 95],
			[74, 55],
			[83, 55],
			[100, 70],
		],
	},
	"Top Spotlight": { run: { down: 0 }, stops: SPOTLIGHT },
	"Medium Gradient": {
		run: { angle: 90 },
		stops: [
			[0, 40],
			[50, 0],
			[100, -25],
		],
	},
	"Bottom Spotlight": { run: { down: 1 }, stops: SPOTLIGHT },
	"Radial Gradient": {
		run: { down: 0.5 },
		stops: [
			[0, 0],
			[23, -10],
			[69, -25],
			[97, -30],
		],
	},
} as const satisfies Readonly<Record<string, PresetPattern>>;

export type GradientPreset = keyof typeof GRADIENT_PRESETS;

export const PRESET_KINDS = Object.keys(GRADIENT_PRESETS) as readonly GradientPreset[];

/** The accent colours that each kind of preset comes in. */
export const PRESET_ACCENTS = [1, 2, 3, 4, 5, 6] as const;

/** The name that commands take for a preset. */
export function presetName(kind: GradientPreset, accent: number): string {
	return `${kind} - Accent ${accent}`;
}

/** What spreads a preset from a place on the line down the middle of a shape. */
function presetPath(down: number): XmlElement {
	const area = { l: 50_000, t: down * 100_000, r: 50_000, b: (1 - down) * 100_000 };
	return element("a:path", { path: "circle" }, [element("a:fillToRect", area)]);
}

/** The gradient of a preset. */
export function presetGradient(kind: GradientPreset, accent: number): XmlElement {
	const { run, stops } = GRADIENT_PRESETS[kind];
	const colour = schemeColour(`accent${accent}`);
	return gradientElement(
		stops.map(([position, brightness]) =>
			stopElement(position, withBrightness(colour, brightness)),
		),
		["angle" in run ? linearElement(run.angle) : presetPath(run.down)],
	);
}

/** The gradient that a shape without one starts from, in the colour given. */
export function firstGradient(colour: XmlElement): XmlElement {
	return gradientVariation(colour, "Linear Down", false);
}
