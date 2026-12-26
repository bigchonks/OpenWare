import type { SlidesColour } from "@openware/tool-sdk/headless";
import { choice, optionalNumberFrom, optionalText } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { DrawingContext } from "../../model/colour.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentSlide } from "../../model/document.ts";
import { withEffect } from "../../model/effect-list.ts";
import type { PresetGroup } from "../../model/effect-preset.ts";
import { givenColour } from "../../model/given-colour.ts";
import { GLOW_PRESETS } from "../../model/glow-presets.ts";
import { nameOfColour, withTransparency } from "../../model/named-colour.ts";
import { effectObjects } from "../../model/object-selection.ts";
import { REFLECTION_PRESETS } from "../../model/reflection-presets.ts";
import { SHADOW_PRESETS } from "../../model/shadow-presets.ts";
import { withEffects } from "../../model/shape-fill.ts";
import { emuOf } from "../../model/units.ts";
import { type DrawnEffects, readEffects } from "../../model/visual-effects.ts";
import {
	childElements,
	element,
	isSameElement,
	numberAttribute,
	withAttribute,
	withChildren,
	type XmlElement,
} from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

type TextKey = Parameters<typeof t>[0];

/** A setting of an effect that is a number. */
export interface EffectField {
	/** As the command takes it. */
	readonly name: string;
	readonly label: TextKey;
	readonly least: number;
	readonly most: number;
	readonly unit: "percent" | "pt" | "degrees";
	/** The setting among an object's effects, or null where they have none. */
	read(effects: DrawnEffects): number | null;
	/** The effect's element with the setting changed. */
	write(effect: XmlElement, value: number): XmlElement;
}

/** The effects that Format > Shape Effects gives, by the sections of the Format Shape pane that set them. */
export type EffectName = "shadow" | "reflection" | "glow" | "soft-edges";

/** An effect as its menu, its section of the pane and its command know it. */
interface EffectKind {
	readonly command: string;
	/** The elements of a:effectLst that hold it. */
	readonly elements: readonly string[];
	/** What takes it away: its name for the command, and in the interface. */
	readonly none: { readonly name: string; readonly label: TextKey };
	readonly presets: readonly PresetGroup[];
	/** What settings given to an object without the effect start from. */
	readonly usual: XmlElement;
	readonly fields: readonly EffectField[];
	/** The effect's colour, for one that has any. */
	colour?(effects: DrawnEffects): SlidesColour | null;
}

const PERCENT = 1000;
const DEGREE = 60_000;

// Settings

/** An effect's element with its colour changed. */
function recoloured(effect: XmlElement, change: (colour: XmlElement) => XmlElement): XmlElement {
	return withChildren(effect, childElements(effect).map(change));
}

/** A field for a length in points, which `attribute` holds. */
function lengthField(
	field: Pick<EffectField, "name" | "label" | "most" | "read">,
	attribute: string,
): EffectField {
	return {
		...field,
		least: 0,
		unit: "pt",
		write: (effect, value) => withAttribute(effect, attribute, String(emuOf(value))),
	};
}

/** A field for how transparent an effect's colour is. */
function transparencyField(colour: (effects: DrawnEffects) => SlidesColour | null): EffectField {
	return {
		name: "transparency",
		label: "colours.transparency",
		least: 0,
		most: 100,
		unit: "percent",
		read: (effects) => colour(effects)?.transparency ?? null,
		write: (effect, value) => recoloured(effect, (each) => withTransparency(each, value)),
	};
}

function shadowColour({ shadow }: DrawnEffects): SlidesColour | null {
	return shadow?.colour ?? null;
}

function glowColour({ glow }: DrawnEffects): SlidesColour | null {
	return glow?.colour ?? null;
}

/** A share from 0 to 1 as a percentage, without the smallest fractions. */
function percentOf(share: number): number {
	return Math.round(share * 100_000) / PERCENT;
}

/** A shadow's element as large as a share of 100 percent, in the proportions it has. One inside an object has no size. */
function withSize(effect: XmlElement, size: number): XmlElement {
	if (effect.name !== "a:outerShdw") return effect;
	const [across, down] = ["sx", "sy"].map((name) => numberAttribute(effect, name, 100 * PERCENT));
	const width = size * PERCENT;
	const height = Math.round((width * (down ?? width)) / (across || width));
	return withAttribute(withAttribute(effect, "sx", String(width)), "sy", String(height));
}

const SHADOW_FIELDS: readonly EffectField[] = [
	transparencyField(shadowColour),
	{
		name: "size",
		label: "format-shape.size",
		least: 1,
		most: 200,
		unit: "percent",
		read: ({ shadow }) => (shadow === null || shadow.isInner ? null : percentOf(shadow.scaleX)),
		write: withSize,
	},
	lengthField(
		{
			name: "blur",
			label: "shape-effects.blur",
			most: 100,
			read: ({ shadow }) => shadow?.blur ?? null,
		},
		"blurRad",
	),
	{
		name: "angle",
		label: "shape-effects.angle",
		least: 0,
		most: 359,
		unit: "degrees",
		read: ({ shadow }) => shadow?.angle ?? null,
		write: (effect, value) => withAttribute(effect, "dir", String(Math.round(value * DEGREE))),
	},
	lengthField(
		{
			name: "distance",
			label: "shape-effects.distance",
			most: 200,
			read: ({ shadow }) => shadow?.distance ?? null,
		},
		"dist",
	),
];

const REFLECTION_FIELDS: readonly EffectField[] = [
	{
		name: "transparency",
		label: "colours.transparency",
		least: 0,
		most: 100,
		unit: "percent",
		read: ({ reflection }) => reflection && percentOf(1 - reflection.startOpacity),
		write: (effect, value) =>
			withAttribute(effect, "stA", String(Math.round((100 - value) * PERCENT))),
	},
	{
		name: "size",
		label: "format-shape.size",
		least: 0,
		most: 100,
		unit: "percent",
		read: ({ reflection }) => reflection && percentOf(reflection.share),
		write: (effect, value) => withAttribute(effect, "endPos", String(Math.round(value * PERCENT))),
	},
	lengthField(
		{
			name: "blur",
			label: "shape-effects.blur",
			most: 100,
			read: ({ reflection }) => reflection?.blur ?? null,
		},
		"blurRad",
	),
	lengthField(
		{
			name: "distance",
			label: "shape-effects.distance",
			most: 100,
			read: ({ reflection }) => reflection?.distance ?? null,
		},
		"dist",
	),
];

const GLOW_FIELDS: readonly EffectField[] = [
	lengthField(
		{
			name: "size",
			label: "format-shape.size",
			most: 150,
			read: ({ glow }) => glow?.radius ?? null,
		},
		"rad",
	),
	transparencyField(glowColour),
];

const SOFT_EDGE_FIELDS: readonly EffectField[] = [
	lengthField(
		{ name: "size", label: "format-shape.size", most: 100, read: ({ softEdge }) => softEdge },
		"rad",
	),
];

// Kinds of effect

/** The element of a preset, or undefined for a name that no gallery has. */
function presetElement(groups: readonly PresetGroup[], name: string): XmlElement | undefined {
	return presetsIn(groups).find((preset) => preset.name === name)?.element;
}

function presetsIn(groups: readonly PresetGroup[]) {
	return groups.flatMap(({ rows }) => rows.flat());
}

export const EFFECT_KINDS: Readonly<Record<EffectName, EffectKind>> = {
	shadow: {
		command: "shape.shadow",
		elements: ["a:outerShdw", "a:innerShdw", "a:prstShdw"],
		none: { name: "No Shadow", label: "shape-effects.no-shadow" },
		presets: SHADOW_PRESETS,
		usual: presetElement(SHADOW_PRESETS, "Offset: Bottom Right") ?? element("a:outerShdw"),
		fields: SHADOW_FIELDS,
		colour: shadowColour,
	},
	reflection: {
		command: "shape.reflection",
		elements: ["a:reflection"],
		none: { name: "No Reflection", label: "shape-effects.no-reflection" },
		presets: REFLECTION_PRESETS,
		usual:
			presetElement(REFLECTION_PRESETS, "Half Reflection: Touching") ?? element("a:reflection"),
		fields: REFLECTION_FIELDS,
	},
	glow: {
		command: "shape.glow",
		elements: ["a:glow"],
		none: { name: "No Glow", label: "shape-effects.no-glow" },
		presets: GLOW_PRESETS,
		usual: presetElement(GLOW_PRESETS, "Glow: 5 pt; Accent colour 1") ?? element("a:glow"),
		fields: GLOW_FIELDS,
		colour: glowColour,
	},
	"soft-edges": {
		command: "shape.soft-edges",
		elements: ["a:softEdge"],
		none: { name: "No Soft Edges", label: "shape-effects.no-soft-edges" },
		presets: [],
		usual: element("a:softEdge"),
		fields: SOFT_EDGE_FIELDS,
	},
};

/** The widths of soft edges that the menu offers, in points. */
export const SOFT_EDGES = [1, 2.5, 5, 10, 25, 50] as const;

// Commands

/** What a call gives an effect. */
interface GivenEffect {
	/** The preset's element, null to take the effect away, or undefined when none is named. */
	readonly preset: XmlElement | null | undefined;
	readonly colour: XmlElement | undefined;
	readonly values: readonly (readonly [EffectField, number])[];
}

function givenPreset({ none, presets }: EffectKind, args: Arguments): GivenEffect["preset"] {
	const choices = [none.name, ...presetsIn(presets).map(({ name }) => name)];
	const name = choice(args, "preset", { choices, usual: undefined });
	return name === none.name ? null : presetElement(presets, name ?? "");
}

function givenValues({ fields }: EffectKind, args: Arguments): GivenEffect["values"] {
	return fields.flatMap((field) => {
		const { name, label, least, most, unit } = field;
		const problem = unit === "pt" ? "problem.range-points" : "problem.range";
		const value = optionalNumberFrom(args, name, { label: t(label), least, most, problem });
		return value === undefined ? [] : [[field, value] as const];
	});
}

/** What a call gives an effect. Throws when a part of it is nothing that the effect can have, or there is none. */
function givenEffect(kind: EffectKind, args: Arguments): GivenEffect {
	const [preset, values] = [givenPreset(kind, args), givenValues(kind, args)];
	const name = kind.colour === undefined ? undefined : optionalText(args, "colour");
	const colour = name === undefined ? undefined : givenColour(name, 0);
	if (preset === undefined && values.length === 0 && colour === undefined) {
		throw new Error(t("problem.effect-settings"));
	}
	return { preset, values, colour };
}

/** An effect's element in a colour, as transparent as it was before. */
function withColour(effect: XmlElement, colour: XmlElement): XmlElement {
	return recoloured(effect, (before) =>
		withChildren(colour, [
			...colour.children,
			...childElements(before).filter(({ name }) => name === "a:alpha"),
		]),
	);
}

/** The element that a call makes of the effect an object has now, or null for none. */
function madeEffect(
	{ usual }: EffectKind,
	{ preset, values, colour }: GivenEffect,
	current: XmlElement | undefined,
): XmlElement | null {
	if (preset === null) return null;
	const start = preset ?? current ?? usual;
	const painted = colour === undefined ? start : withColour(start, colour);
	return values.reduce((effect, [field, value]) => field.write(effect, value), painted);
}

/** The element of an effect among an object's effects, if it has the effect. */
function currentEffect({ elements }: EffectKind, { list }: DrawnEffects): XmlElement | undefined {
	return childElements(list).find(({ name }) => elements.includes(name));
}

/** The effects of an object once a call has changed them. */
function changedEffects(kind: EffectKind, given: GivenEffect, effects: DrawnEffects): XmlElement {
	const made = madeEffect(kind, given, currentEffect(kind, effects));
	// Edges softened by nothing are sharp.
	const isNothing = made?.name === "a:softEdge" && numberAttribute(made, "rad", 0) === 0;
	return withEffect(effects.list, kind.elements, isNothing ? null : made);
}

/** What the settings of an effect read, each null where the objects differ or have none. */
function settingsOf(kind: EffectKind, objects: readonly DrawnEffects[]): Record<string, unknown> {
	const shared = <Value>(read: (effects: DrawnEffects) => Value) =>
		commonValue(objects.map(read)) ?? null;
	const { colour } = kind;
	const settings = kind.fields.map(({ name, read }) => [name, shared(read)] as const);
	const nameIn = (effects: DrawnEffects) => {
		const own = colour?.(effects) ?? null;
		return own === null ? null : nameOfColour(own);
	};
	return {
		...(kind.presets.length === 0 ? {} : { preset: shownPreset(kind, objects) ?? null }),
		...(colour === undefined ? {} : { colour: shared(nameIn) }),
		...Object.fromEntries(settings),
	};
}

/** What the section of an effect shows, once `typed` is typed into it. */
function shownSettings(kind: EffectKind, typed: Arguments): Arguments {
	const objects = effectObjects().map(({ effects }) => effects);
	const colours = currentSlide()?.colours;
	if (Object.keys(typed).length === 0 || colours === undefined) return settingsOf(kind, objects);
	const given = givenEffect(kind, typed);
	const changed = objects.map((effects) =>
		readEffects(changedEffects(kind, given, effects), colours),
	);
	return settingsOf(kind, changed);
}

/** The command that sets an effect on each selected object. */
function effectCommand(kind: EffectKind): Command {
	return {
		run(args) {
			const given = givenEffect(kind, args);
			const items = effectObjects().map((object) => ({ object }));
			changeObjects(items, (source, { object }) =>
				withEffects(source, changedEffects(kind, given, object.effects)),
			);
		},
		dialog: (typed) => shownSettings(kind, typed),
		disabled: () => effectObjects().length === 0,
	};
}

export const commands: Commands = Object.fromEntries(
	Object.values(EFFECT_KINDS).map((kind) => [kind.command, effectCommand(kind)]),
);

// What menus and the pane show

/** The name of the preset that objects have in common: the one without the effect where none has it, or undefined where they differ or have another. */
function shownPreset(kind: EffectKind, objects: readonly DrawnEffects[]): string | undefined {
	const presets = presetsIn(kind.presets);
	const names = objects.map((effects) => {
		const current = currentEffect(kind, effects);
		if (current === undefined) return kind.none.name;
		return presets.find((preset) => isSameElement(preset.element, current))?.name;
	});
	return commonValue(names);
}

/** What the selected objects have in common of an effect: its preset, its colour and what its fields read. */
export function effectShown(name: EffectName) {
	const kind = EFFECT_KINDS[name];
	const objects = effectObjects().map(({ effects }) => effects);
	return {
		preset: shownPreset(kind, objects),
		colour: objects.map((effects) => kind.colour?.(effects) ?? null)[0] ?? null,
		settingIn: ({ read }: EffectField) => commonValue(objects.map(read)) ?? null,
	};
}

/** An effect as it is drawn on the current slide. */
export function effectLook(effect: XmlElement, colours: DrawingContext): DrawnEffects {
	return readEffects(element("a:effectLst", {}, [effect]), colours);
}
