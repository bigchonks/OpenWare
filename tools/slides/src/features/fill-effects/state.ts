import type { Openware } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import { addReadyPicture } from "../../model/add-ready-picture.ts";
import {
	choice,
	finiteNumber,
	givenChoice,
	givenText,
	optionalFlag,
	optionalNumberFrom,
	transparencyOf,
} from "../../model/arguments.ts";
import { choosePictures, PICTURES } from "../../model/choose-pictures.ts";
import { colourInside } from "../../model/colour.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { currentSlide, documentPackage } from "../../model/document.ts";
import { type Gradient, readGradient } from "../../model/fill.ts";
import { fillColour } from "../../model/fill-colour.ts";
import { givenColour } from "../../model/given-colour.ts";
import {
	changedGradient,
	firstGradient,
	GRADIENT_FOCUSES,
	GRADIENT_TYPES,
	type GradientChange,
	type GradientPreset,
	type GradientSettings,
	gradientSettings,
	PRESET_ACCENTS,
	PRESET_KINDS,
	presetGradient,
	presetName,
	type StopSettings,
} from "../../model/gradient-settings.ts";
import {
	type GradientVariation,
	gradientVariation,
	stopElement,
	VARIATION_NAMES,
} from "../../model/gradient-variations.ts";
import {
	type ImageLayout,
	type LayoutChoice,
	readImageLayout,
	TILE_ALIGNMENTS,
	TILE_MIRRORS,
	type TileAlignment,
	type TileSettings,
	USUAL_TILE,
	withImageLayout,
} from "../../model/image-layout.ts";
import { withBrightness } from "../../model/named-colour.ts";
import { selectedShapes } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { PATTERN_PRESETS, PATTERNS, type Pattern } from "../../model/pattern-fill.ts";
import { pictureArgument } from "../../model/picture-file.ts";
import { propertiesOf } from "../../model/read-transform.ts";
import { type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { changeShapes, onShapes } from "../../model/shape-command.ts";
import { withFill } from "../../model/shape-fill.ts";
import { schemeColour } from "../../model/shape-style.ts";
import { TEXTURE_NAMES, textureFile } from "../../model/textures.ts";
import { childElements, element, findChild, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** What takes a shape's gradient away again, beside the variations. */
const NO_GRADIENT = "No Gradient";

/** The fewest and the most stops that a gradient can be given. */
export const STOP_COUNT = { least: 2, most: 100 } as const;

/** The longest way that tiles can be moved, and how much smaller or larger than itself an image can be tiled, in percent. */
export const TILE_RANGE = {
	offset: { least: -4032, most: 4032 },
	scale: { least: 1, most: 1000 },
} as const;

// Gradients

/** The gradient that a shape is filled with, as an element, or undefined for another fill. */
function gradientOf({ fill }: DrawnObject): XmlElement | undefined {
	return fill.kind === "gradient" ? (fill.source ?? undefined) : undefined;
}

function solidOf({ fill }: DrawnObject): XmlElement {
	return element("a:solidFill", {}, [fillColour(fill)]);
}

function fillWithVariation(args: Arguments): void {
	const variation = givenChoice(args, "variation", [...VARIATION_NAMES, NO_GRADIENT]);
	const isDark = optionalFlag(args, "dark") ?? false;
	changeShapes((shape, object) => {
		if (variation !== NO_GRADIENT) {
			return withFill(shape, gradientVariation(fillColour(object.fill), variation, isDark));
		}
		return gradientOf(object) === undefined ? shape : withFill(shape, solidOf(object));
	});
}

/** The share of 100 percent that an argument holds from `least`, or undefined when it is left out. */
function percentFrom(args: Arguments, name: string, least: number): number | undefined {
	return optionalNumberFrom(args, name, {
		label: name,
		least,
		most: 100,
		problem: "problem.range",
	});
}

/** The stop that an entry of the argument stops gives. Throws when it gives none. */
function givenStop(entry: unknown): XmlElement {
	if (typeof entry !== "object" || entry === null) throw new Error(t("problem.stops", STOP_COUNT));
	const stop: Arguments = { ...entry };
	const position = percentFrom({ position: finiteNumber(stop, "position") }, "position", 0) ?? 0;
	const brightness = percentFrom(stop, "brightness", -100) ?? 0;
	const colour = givenColour(givenText(stop, "colour"), transparencyOf(stop));
	return stopElement(position, brightness === 0 ? colour : withBrightness(colour, brightness));
}

function givenStops({ stops }: Arguments): XmlElement[] | undefined {
	if (stops === undefined) return undefined;
	const { least, most } = STOP_COUNT;
	if (!Array.isArray(stops) || stops.length < least || stops.length > most) {
		throw new Error(t("problem.stops", STOP_COUNT));
	}
	return stops.map(givenStop);
}

/** The gradient of the preset that the argument names, or undefined when it is left out. */
function givenPreset(args: Arguments): XmlElement | undefined {
	const presets = PRESET_KINDS.flatMap((kind) =>
		PRESET_ACCENTS.map((accent) => ({ kind, accent, name: presetName(kind, accent) })),
	);
	const names = presets.map(({ name }) => name);
	const chosen = choice(args, "preset", { choices: names, usual: undefined });
	const preset = presets.find(({ name }) => name === chosen);
	return preset && presetGradient(preset.kind, preset.accent);
}

function givenChange(args: Arguments): GradientChange {
	return {
		type: choice(args, "type", { choices: GRADIENT_TYPES, usual: undefined }),
		direction: choice(args, "direction", { choices: GRADIENT_FOCUSES, usual: undefined }),
		angle: optionalNumberFrom(args, "angle", {
			label: "angle",
			least: 0,
			most: 359.9,
			problem: "problem.range",
		}),
		stops: givenStops(args),
		rotateWithShape: optionalFlag(args, "rotateWithShape"),
	};
}

function setGradient(args: Arguments): void {
	const [preset, change] = [givenPreset(args), givenChange(args)];
	changeShapes((shape, object) => {
		const gradient = preset ?? gradientOf(object) ?? firstGradient(fillColour(object.fill));
		return withFill(shape, changedGradient(gradient, change));
	});
}

// Pictures and textures

/** Fills the selected shapes with a picture that the presentation is given. */
function fillWithImage(picture: ReadyPicture, layout: LayoutChoice): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined || selectedShapes().length === 0) return;
	const added = addReadyPicture(pack, slide.path, picture);
	const fill = withImageLayout(element("a:blipFill", { dpi: 0 }, [added.blip]), layout);
	changeShapes((shape) => withFill(shape, fill), added.pack);
}

/** The picture fill that a shape has of its own, and not from a style or a layout, whose images are not the slide's. */
function ownImage({ source }: DrawnObject): XmlElement | undefined {
	return findChild(propertiesOf(source), "a:blipFill");
}

/** The settings of tiles, by the names that arguments give them. */
function givenTile(args: Arguments): Partial<TileSettings> {
	const range = (name: keyof TileSettings, { least, most }: { least: number; most: number }) => {
		const problem = name.startsWith("offset") ? "problem.range-points" : "problem.range";
		const value = optionalNumberFrom(args, name, { label: name, least, most, problem });
		return value === undefined ? {} : { [name]: value };
	};
	const alignments = Object.keys(TILE_ALIGNMENTS) as TileAlignment[];
	const alignment = choice(args, "alignment", { choices: alignments, usual: undefined });
	const mirror = choice(args, "mirror", { choices: TILE_MIRRORS, usual: undefined });
	return {
		...range("offsetX", TILE_RANGE.offset),
		...range("offsetY", TILE_RANGE.offset),
		...range("scaleX", TILE_RANGE.scale),
		...range("scaleY", TILE_RANGE.scale),
		...(alignment === undefined ? {} : { alignment }),
		...(mirror === undefined ? {} : { mirror }),
	};
}

/** What the arguments change of how an image fills a shape. */
interface LayoutChange {
	readonly transparency: number | undefined;
	readonly isTiled: boolean | undefined;
	readonly tile: Partial<TileSettings>;
	readonly turns: boolean | undefined;
}

function givenLayout(args: Arguments): LayoutChange {
	return {
		transparency: args.transparency === undefined ? undefined : transparencyOf(args),
		isTiled: optionalFlag(args, "tile"),
		tile: givenTile(args),
		turns: optionalFlag(args, "rotateWithShape"),
	};
}

function changedLayout(
	now: Pick<ImageLayout, "transparency" | "tile" | "turns">,
	{ transparency, isTiled, tile, turns }: LayoutChange,
): LayoutChoice {
	const hasTiles = isTiled ?? now.tile !== null;
	return {
		transparency: transparency ?? now.transparency,
		tile: hasTiles ? { ...USUAL_TILE, ...now.tile, ...tile } : null,
		turns: turns ?? now.turns,
	};
}

const NEW_LAYOUT: LayoutChoice = { transparency: 0, tile: null, turns: true };

/** Changes how the images that fill the selected shapes lie. Throws where nothing is to change, or no shape has an image. */
function changeLayouts(args: Arguments): void {
	const change = givenLayout(args);
	const isAsked = [
		change.transparency,
		change.isTiled,
		change.turns,
		...Object.values(change.tile),
	];
	const hasImage = selectedShapes().some((object) => ownImage(object) !== undefined);
	if (!hasImage || isAsked.every((each) => each === undefined)) {
		throw new Error(t("problem.no-picture"));
	}
	changeShapes((shape, object) => {
		const fill = ownImage(object);
		if (fill === undefined) return shape;
		return withFill(shape, withImageLayout(fill, changedLayout(readImageLayout(fill), change)));
	});
}

/** Fills with a picture's file, or without one changes how the picture that fills a shape lies. */
async function fillWithPicture(args: Arguments): Promise<void> {
	if (args.files === undefined) {
		changeLayouts(args);
		return;
	}
	const layout = changedLayout(NEW_LAYOUT, givenLayout(args));
	fillWithImage(await readyPicture(pictureArgument(args, "problem.picture", PICTURES)), layout);
}

async function fillWithTexture(args: Arguments): Promise<void> {
	const name = givenChoice(args, "texture", TEXTURE_NAMES);
	const picture = await readyPicture({
		file: { name: `${name}.png`, bytes: textureFile(name) },
		type: { extension: ".png", mediaType: "image/png" },
	});
	fillWithImage(picture, { ...NEW_LAYOUT, tile: USUAL_TILE });
}

// Patterns

/** The colour that a shape's pattern has as `name`, such as a:bgClr, or undefined for another fill. */
function patternColour({ fill }: DrawnObject, name: string): XmlElement | undefined {
	if (fill.kind !== "pattern" || fill.source === null) return undefined;
	return childElements(findChild(fill.source, name))[0];
}

function setPattern(args: Arguments): void {
	const names = PATTERN_PRESETS.map((preset) => PATTERNS[preset].name);
	const name = choice(args, "pattern", { choices: names, usual: PATTERNS.pct5.name });
	const preset = PATTERN_PRESETS.find((each) => PATTERNS[each].name === name);
	const given = (key: "foreground" | "background") =>
		args[key] === undefined ? undefined : givenColour(givenText(args, key), 0);
	const [foreground, background] = [given("foreground"), given("background")];
	changeShapes((shape, object) => {
		const front = foreground ?? fillColour(object.fill);
		const back = background ?? patternColour(object, "a:bgClr") ?? schemeColour("bg1");
		const colours = [element("a:fgClr", {}, [front]), element("a:bgClr", {}, [back])];
		return withFill(shape, element("a:pattFill", { prst: preset }, colours));
	});
}

export const commands: Commands = {
	"shape.fill-gradient": onShapes(fillWithVariation),
	"shape.gradient": onShapes(setGradient),
	"shape.fill-picture": onShapes(fillWithPicture),
	"shape.fill-texture": onShapes(fillWithTexture),
	"shape.fill-pattern": onShapes(setPattern),
};

// What the interface shows

/** The colours of the current slide, which every preview is drawn in. */
function drawn(gradient: XmlElement): Gradient | null {
	const slide = currentSlide();
	return slide === undefined ? null : readGradient(gradient, slide.colours);
}

/** How a variation of the first selected shape's colour looks, or null while no slide is open. */
export function gradientPreview(variation: GradientVariation, isDark: boolean): Gradient | null {
	const [object] = selectedShapes();
	const colour = object === undefined ? schemeColour("accent1") : fillColour(object.fill);
	return drawn(gradientVariation(colour, variation, isDark));
}

export function presetPreview(kind: GradientPreset, accent: number): Gradient | null {
	return drawn(presetGradient(kind, accent));
}

/** The gradient of the first selected shape as the Format Shape pane shows it, or null when it has none. */
export function currentGradient(): GradientSettings | null {
	const [object] = selectedShapes();
	const [gradient, slide] = [object && gradientOf(object), currentSlide()];
	if (gradient === undefined || slide === undefined) return null;
	return gradientSettings(gradient, slide.colours);
}

/** How the picture that fills the first selected shape lies, or null when none does. */
export function layoutShown(): ImageLayout | null {
	return selectedShapes()[0]?.fill.layout ?? null;
}

/** The pattern of the first selected shape, or null when it has none. */
export function patternShown(): Pattern | null {
	return selectedShapes()[0]?.fill.pattern ?? null;
}

/** The place among the stops of the one that the pane's fields change. */
const [chosenStop, setChosenStop] = createSignal(0);

export { setChosenStop };

/** The place of the chosen stop, or of the last one where the gradient has fewer. */
export function selectedStop(): number {
	return Math.max(0, Math.min(chosenStop(), (currentGradient()?.stops.length ?? 0) - 1));
}

/** The colour of the chosen stop, before its brightness, as commands take it. */
export function selectedStopColour(): Pick<StopSettings, "colour" | "transparency"> {
	const stop = currentGradient()?.stops[selectedStop()];
	return stop ?? { colour: "#FFFFFF", transparency: 0 };
}

/** Changes the chosen stop of the selected shapes' gradient. */
export function changeStop(session: Session, change: Partial<StopSettings>): void {
	const [stops, at] = [currentGradient()?.stops ?? [], selectedStop()];
	runCommand(session, "shape.gradient", {
		stops: stops.map((stop, index) => (index === at ? { ...stop, ...change } : stop)),
	});
}

/** The colour that the chosen stop shows, as #RRGGBB. */
export function selectedStopHex(): string | undefined {
	const [object] = selectedShapes();
	const gradient = object && gradientOf(object);
	const slide = currentSlide();
	const stop = childElements(findChild(gradient, "a:gsLst"))[selectedStop()];
	return slide && colourInside(stop, slide.colours)?.hex;
}

/** Adds a stop like the chosen one, halfway to the next one along the gradient, or to the one before for the last. Chooses it. */
export function addStop(session: Session): void {
	const [stops, at] = [currentGradient()?.stops ?? [], selectedStop()];
	const stop = stops[at];
	if (stop === undefined) return;
	const others = stops.filter((each) => each !== stop).map(({ position }) => position);
	const after = others.filter((position) => position >= stop.position);
	const next = after.length > 0 ? Math.min(...after) : Math.max(...others);
	const added = { ...stop, position: Math.round((stop.position + next) / 2) };
	runCommand(session, "shape.gradient", { stops: stops.toSpliced(at + 1, 0, added) });
	setChosenStop(at + 1);
}

/** Removes the chosen stop. */
export function removeStop(session: Session): void {
	const stops = currentGradient()?.stops ?? [];
	runCommand(session, "shape.gradient", { stops: stops.toSpliced(selectedStop(), 1) });
}

/** Gives the chosen stop a colour as it is, so without a brightness of its own. */
export function changeStopColour(
	session: Session,
	change: { readonly colour: string; readonly transparency?: number },
): void {
	changeStop(session, { ...change, brightness: 0 });
}

/** Changes the selected shapes' pattern, and keeps what is not given. */
export function fillWithPattern(
	session: Session,
	change: { readonly pattern?: string; readonly foreground?: string; readonly background?: string },
): void {
	const pattern = PATTERNS[patternShown()?.preset ?? "pct5"].name;
	runCommand(session, "shape.fill-pattern", { pattern, ...change });
}

/** Asks for one picture and fills the selected shapes with it. */
export async function requestFillPicture(openware: Openware, session: Session): Promise<void> {
	const files = await choosePictures(openware, false);
	if (files.length > 0) runCommand(session, "shape.fill-picture", { files });
}
