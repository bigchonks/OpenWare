import { t } from "../text.ts";
import type { NoEffect } from "./effect-galleries.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { emuOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

type TextKey = Parameters<typeof t>[0];

interface BevelShape {
	/** Its name in a:bevelT. */
	readonly preset: string;
	readonly label: TextKey;
	/** How high the edge stands from the outline in, at even steps, as shares of its height. */
	readonly profile: readonly number[];
}

/** The bevels by the names that commands take, with how each is drawn. */
const BEVELS = {
	Round: { preset: "circle", label: "bevel.round", profile: [0, 0.5, 0.8, 0.95, 1] },
	"Relaxed Inset": {
		preset: "relaxedInset",
		label: "bevel.relaxed-inset",
		profile: [0, 0.15, 0.5, 0.85, 1],
	},
	Cross: { preset: "cross", label: "bevel.cross", profile: [0, 0.6, 0.5, 0.6, 1] },
	"Cool Slant": { preset: "coolSlant", label: "bevel.cool-slant", profile: [0, 0.8, 0.6, 0.8, 1] },
	Angle: { preset: "angle", label: "bevel.angle", profile: [0, 0.25, 0.5, 0.75, 1] },
	"Soft Round": { preset: "softRound", label: "bevel.soft-round", profile: [0, 0.3, 0.6, 0.85, 1] },
	Convex: { preset: "convex", label: "bevel.convex", profile: [0, 0.7, 0.9, 1, 1] },
	Slope: { preset: "slope", label: "bevel.slope", profile: [0, 0, 0.2, 0.6, 1] },
	Divot: { preset: "divot", label: "bevel.divot", profile: [1, 0.3, 0, 0.6, 1] },
	Riblet: { preset: "riblet", label: "bevel.riblet", profile: [0, 1, 0.3, 1, 1] },
	"Hard Edge": { preset: "hardEdge", label: "bevel.hard-edge", profile: [0, 1, 1, 1, 1] },
	"Art Deco": { preset: "artDeco", label: "bevel.art-deco", profile: [0, 0.5, 0.5, 1, 1] },
} as const satisfies Readonly<Record<string, BevelShape>>;

type BevelName = keyof typeof BEVELS;

const SHAPES: readonly BevelShape[] = Object.values(BEVELS);

/** The profile of a bevel by its name in a:bevelT. One that Slides does not know is round. */
export function bevelProfile(preset: string | undefined): readonly number[] {
	return SHAPES.find((each) => each.preset === preset)?.profile ?? BEVELS.Round.profile;
}

/** How wide and how high the bevels of the gallery are, in points. */
const SIZE = 6;

/** The a:bevelT of a bevel of the gallery. */
export function bevelElement(name: BevelName): XmlElement {
	const size = emuOf(SIZE);
	return element("a:bevelT", { w: size, h: size, prst: BEVELS[name].preset });
}

function bevelPreset(name: BevelName): EffectPreset {
	return { name, label: () => t(BEVELS[name].label), element: bevelElement(name) };
}

export const NO_BEVEL: NoEffect = { name: "No Bevel", label: "bevel.none" };

/** The gallery of bevels along the edges of an object's front. */
export const BEVEL_PRESETS: readonly PresetGroup[] = [
	presetGroup("shape-effects.bevel", (Object.keys(BEVELS) as BevelName[]).map(bevelPreset), 4),
];
