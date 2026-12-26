import {
	choice,
	givenChoice,
	givenText,
	optionalNumberFrom,
	optionalText,
	transparencyOf,
} from "../../model/arguments.ts";
import { BEVEL_PRESETS, NO_BEVEL } from "../../model/bevel-presets.ts";
import { CAMERA_PRESETS, NO_CAMERA } from "../../model/camera-presets.ts";
import { withLineColour, withLineSettings, withoutLineColour } from "../../model/change-line.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { turnedCamera, withBevel, withCamera } from "../../model/depth.ts";
import { currentSlide } from "../../model/document.ts";
import { COMBINATION_PRESETS, NO_COMBINATION } from "../../model/effect-combinations.ts";
import {
	EFFECT_GALLERIES,
	type EffectName,
	type NoEffect,
	presetsIn,
	SOFT_EDGES,
} from "../../model/effect-galleries.ts";
import { withEffect } from "../../model/effect-list.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "../../model/effect-preset.ts";
import { givenColour } from "../../model/given-colour.ts";
import {
	dashSettings,
	type GivenLineSettings,
	LINE_CHOICES,
	WIDEST_LINE,
} from "../../model/line-settings.ts";
import { selectedPictures } from "../../model/object-selection.ts";
import { type DrawnObject, withLookOf } from "../../model/objects.ts";
import { PICTURE_STYLES, type PictureStyle } from "../../model/picture-styles.ts";
import { propertiesOf } from "../../model/read-transform.ts";
import {
	effectsAndDepthIn,
	withEffects,
	withEffectsAndDepth,
	withLook,
	withOutline,
} from "../../model/shape-fill.ts";
import { schemeColour } from "../../model/shape-style.ts";
import { emuOf } from "../../model/units.ts";
import {
	childElements,
	element,
	findChild,
	isSameElement,
	type XmlElement,
} from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

/** Changes the element of each selected picture. */
function changePictures(change: (picture: DrawnObject) => XmlElement): void {
	const items = selectedPictures().map((object) => ({ object }));
	changeObjects(items, (_, { object }) => change(object));
}

/** A command that acts on the selected pictures, and so is disabled while none is. */
function onPictures(run: Command["run"]): Command {
	return { run, disabled: () => selectedPictures().length === 0 };
}

/** The first selected picture as it would look with another element, or undefined while none is selected. */
function previewWith(change: (picture: DrawnObject) => XmlElement): DrawnObject | undefined {
	const [picture] = selectedPictures();
	const colours = currentSlide()?.colours;
	if (picture === undefined || colours === undefined) return undefined;
	return withLookOf(picture, change(picture), colours);
}

// Styles

function applyStyle(args: Arguments): void {
	const name = givenText(args, "style");
	const style = PICTURE_STYLES.flat().find((each) => each.name === name);
	if (style === undefined) throw new Error(t("problem.no-picture-style", { name }));
	changePictures(({ source }) => withLook(source, style.look));
}

/** The first selected picture in a style of the gallery. */
export function stylePreview({ look }: PictureStyle): DrawnObject | undefined {
	return previewWith(({ source }) => withLook(source, look));
}

// Borders

/** The colour that a picture without a border gets with a weight, a dash or a sketched style. */
const FIRST_COLOUR = schemeColour("tx1");
/** What takes a border, or its sketched style, away. */
const NONE = "none";

type Dash = keyof typeof LINE_CHOICES.dash;
type Sketch = keyof typeof LINE_CHOICES.sketch;

/** The name that commands take for a choice that settings call, such as, long-dash-dot. */
function choiceName(value: string): string {
	if (value === NONE) return NONE;
	const words = value.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1));
	return words.join(" ");
}

/** The choices of a setting by the names that commands take. */
function byName<Value extends string>(
	choices: Readonly<Record<Value, string>>,
): ReadonlyMap<string, Value> {
	const values = Object.keys(choices) as Value[];
	return new Map(values.map((value) => [choiceName(value), value]));
}

const DASHES = byName<Dash>(LINE_CHOICES.dash);
const SKETCHES = byName<Sketch>(LINE_CHOICES.sketch);

/** What a call sets of a border. */
interface GivenBorder {
	/** Its colour's element, null to take the border away, or undefined where the colour stays. */
	readonly colour: XmlElement | null | undefined;
	readonly settings: GivenLineSettings;
}

function givenBorderColour(args: Arguments): GivenBorder["colour"] {
	const transparency = transparencyOf(args);
	const name = optionalText(args, "colour");
	if (name === undefined) return undefined;
	return name === NONE ? null : givenColour(name, transparency);
}

function givenBorderSettings(args: Arguments): GivenLineSettings {
	const width = optionalNumberFrom(args, "weight", {
		label: "weight",
		least: 0,
		most: WIDEST_LINE,
		problem: "problem.range-points",
	});
	const named = (name: string, choices: ReadonlyMap<string, unknown>) =>
		choice(args, name, { choices: [...choices.keys()], usual: undefined }) ?? "";
	const dash = DASHES.get(named("dash", DASHES));
	const sketch = SKETCHES.get(named("sketched", SKETCHES));
	return {
		...(width === undefined ? {} : { width }),
		...(dash === undefined ? {} : dashSettings(dash)),
		...(sketch === undefined ? {} : { sketch }),
	};
}

/** What a call sets of a border. Throws when a part of it is nothing that a border can have, or there is none. */
function givenBorder(args: Arguments): GivenBorder {
	// The colour comes last, as Recent Colours keeps it.
	const settings = givenBorderSettings(args);
	const colour = givenBorderColour(args);
	if (colour === undefined && Object.keys(settings).length === 0) {
		throw new Error(t("problem.picture-border"));
	}
	return { colour, settings };
}

/** The a:ln of a picture once a call has changed its border. */
function changedBorder(picture: DrawnObject, { colour, settings }: GivenBorder): XmlElement {
	const { line } = picture;
	if (colour === null) return withoutLineColour(line);
	const paint = colour ?? (line.kind === "none" ? FIRST_COLOUR : undefined);
	const source = paint === undefined ? line.source : withLineColour(line, paint);
	return withLineSettings({ ...picture, line: { ...line, source } }, settings);
}

function setBorder(args: Arguments): void {
	const given = givenBorder(args);
	changePictures((picture) => withOutline(picture.source, changedBorder(picture, given)));
}

/** The arguments with which picture.border gives what a menu's choice sets of a line. */
export function borderArguments({ width, dash, sketch }: GivenLineSettings): Arguments {
	return {
		...(width === undefined ? {} : { weight: width }),
		...(dash === undefined ? {} : { dash: choiceName(dash) }),
		...(sketch === undefined ? {} : { sketched: choiceName(sketch) }),
	};
}

// Effects

/** A kind of effect, as a submenu of Picture Effects offers it. */
interface PictureEffect {
	readonly none: NoEffect;
	readonly presets: readonly PresetGroup[];
	/** What the picture has of the kind now, as its presets hold it. */
	current(picture: DrawnObject): XmlElement | undefined;
	/** The picture's element with a preset's element for the kind, or with none of it. */
	change(picture: DrawnObject, preset: XmlElement | null): XmlElement;
}

/** The kind of an effect that a:effectLst holds. */
function listedEffect(name: EffectName, presets = EFFECT_GALLERIES[name].presets): PictureEffect {
	const { elements, none } = EFFECT_GALLERIES[name];
	return {
		none,
		presets,
		current: ({ effects }) =>
			childElements(effects.list).find((each) => elements.includes(each.name)),
		change: ({ source, effects }, preset) =>
			withEffects(source, withEffect(effects.list, elements, preset)),
	};
}

/** The name that commands take for soft edges so many points wide. */
export function softEdgesName(width: number): string {
	return width === 0 ? EFFECT_GALLERIES["soft-edges"].none.name : `${width} pt`;
}

const SOFT_EDGE_PRESETS: readonly EffectPreset[] = SOFT_EDGES.map((width) => ({
	name: softEdgesName(width),
	label: () => t("shape-effects.points", { width }),
	element: element("a:softEdge", { rad: emuOf(width) }),
}));

/** The effects and the depth that a picture has, in a p:spPr of their own, or undefined for a picture with none. */
function combinationOf({ source }: DrawnObject): XmlElement | undefined {
	const parts = effectsAndDepthIn(propertiesOf(source));
	const isPlain = parts.every(({ name, children }) => name === "a:effectLst" && !children.length);
	return isPlain ? undefined : element("p:spPr", {}, parts);
}

/** Without effects of its own, a picture would have those of its style. */
const NO_EFFECTS = element("p:spPr", {}, [element("a:effectLst")]);

/** The submenus of Picture Effects by the names that picture.effects takes, in their order. */
export const PICTURE_EFFECTS = {
	Preset: {
		none: NO_COMBINATION,
		presets: COMBINATION_PRESETS,
		current: combinationOf,
		change: ({ source }, preset) => withEffectsAndDepth(source, preset ?? NO_EFFECTS),
	},
	Shadow: listedEffect("shadow"),
	Reflection: listedEffect("reflection"),
	Glow: listedEffect("glow"),
	"Soft Edges": listedEffect("soft-edges", [
		presetGroup("format-shape.soft-edges", SOFT_EDGE_PRESETS, SOFT_EDGE_PRESETS.length),
	]),
	Bevel: {
		none: NO_BEVEL,
		presets: BEVEL_PRESETS,
		current: ({ source }) => findChild(propertiesOf(source), "a:sp3d/a:bevelT"),
		change: ({ source }, preset) => withBevel(source, preset),
	},
	"3-D Rotation": {
		none: NO_CAMERA,
		presets: CAMERA_PRESETS,
		current: ({ source }) => turnedCamera(source),
		change: ({ source }, preset) => withCamera(source, preset),
	},
} as const satisfies Readonly<Record<string, PictureEffect>>;

export type PictureEffectName = keyof typeof PICTURE_EFFECTS;

const EFFECT_NAMES = Object.keys(PICTURE_EFFECTS) as PictureEffectName[];

function setEffect(args: Arguments): void {
	const effect = PICTURE_EFFECTS[givenChoice(args, "effect", EFFECT_NAMES)];
	const presets = presetsIn(effect.presets);
	const names = [effect.none.name, ...presets.map(({ name }) => name)];
	const name = givenChoice(args, "preset", names);
	const preset = presets.find((each) => each.name === name)?.element ?? null;
	changePictures((picture) => effect.change(picture, preset));
}

/** The first selected picture with a preset of a kind of effect. */
export function effectPreview(
	name: PictureEffectName,
	preset: XmlElement,
): DrawnObject | undefined {
	return previewWith((picture) => PICTURE_EFFECTS[name].change(picture, preset));
}

/** The name of the preset of a kind of effect that the selected pictures have in common: the kind's No entry where they have none, or undefined where they differ or have another. */
export function pictureEffectShown(name: PictureEffectName): string | undefined {
	const { none, presets, current } = PICTURE_EFFECTS[name];
	const names = selectedPictures().map((picture) => {
		const own = current(picture);
		if (own === undefined) return none.name;
		return presetsIn(presets).find((preset) => isSameElement(preset.element, own))?.name;
	});
	return commonValue(names);
}

export const commands: Commands = {
	"picture.style": onPictures(applyStyle),
	"picture.border": onPictures(setBorder),
	"picture.effects": onPictures(setEffect),
};
