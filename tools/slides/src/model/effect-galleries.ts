import type { t } from "../text.ts";
import type { EffectPreset, PresetGroup } from "./effect-preset.ts";
import { GLOW_PRESETS } from "./glow-presets.ts";
import { REFLECTION_PRESETS } from "./reflection-presets.ts";
import { SHADOW_PRESETS } from "./shadow-presets.ts";
import { isSameElement, type XmlElement } from "./xml.ts";

type TextKey = Parameters<typeof t>[0];

/** The effects of an a:effectLst that the menus give, by the sections of the Format Shape pane that set them. */
export type EffectName = "shadow" | "reflection" | "glow" | "soft-edges";

/** What takes an effect away: its name for commands, and in the interface. */
export interface NoEffect {
	readonly name: string;
	readonly label: TextKey;
}

/** What a menu offers of an effect. */
export interface EffectGallery {
	/** The elements of a:effectLst that hold the effect. */
	readonly elements: readonly string[];
	readonly none: NoEffect;
	readonly presets: readonly PresetGroup[];
}

export const EFFECT_GALLERIES: Readonly<Record<EffectName, EffectGallery>> = {
	shadow: {
		elements: ["a:outerShdw", "a:innerShdw", "a:prstShdw"],
		none: { name: "No Shadow", label: "shape-effects.no-shadow" },
		presets: SHADOW_PRESETS,
	},
	reflection: {
		elements: ["a:reflection"],
		none: { name: "No Reflection", label: "shape-effects.no-reflection" },
		presets: REFLECTION_PRESETS,
	},
	glow: {
		elements: ["a:glow"],
		none: { name: "No Glow", label: "shape-effects.no-glow" },
		presets: GLOW_PRESETS,
	},
	"soft-edges": {
		elements: ["a:softEdge"],
		none: { name: "No Soft Edges", label: "shape-effects.no-soft-edges" },
		// The menu offers widths instead.
		presets: [],
	},
};

/** The widths of soft edges that the menu offers, in points. */
export const SOFT_EDGES = [1, 2.5, 5, 10, 25, 50] as const;

export function presetsIn(groups: readonly PresetGroup[]): EffectPreset[] {
	return groups.flatMap(({ rows }) => rows.flat());
}

/** The element of a preset, or undefined for a name that no gallery has. */
export function presetElement(
	groups: readonly PresetGroup[],
	name: string,
): XmlElement | undefined {
	return presetsIn(groups).find((preset) => preset.name === name)?.element;
}

/** The name of the preset whose element is `effect`: that of none for undefined, or undefined for an effect that no preset has. */
export function presetNamed(
	{ none, presets }: Pick<EffectGallery, "none" | "presets">,
	effect: XmlElement | undefined,
): string | undefined {
	if (effect === undefined) return none.name;
	return presetsIn(presets).find((preset) => isSameElement(preset.element, effect))?.name;
}
