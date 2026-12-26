import { t } from "../text.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { emuOf } from "./units.ts";
import { element } from "./xml.ts";

/** How much of an object the reflections of the gallery show, as shares of 100 percent. */
const SIZES = [
	{ name: "Tight", label: "shape-effects.tight", share: 35 },
	{ name: "Half", label: "shape-effects.half", share: 55 },
	{ name: "Full", label: "shape-effects.full", share: 90 },
] as const;

/** How far below the object they start, in points. */
const GAPS = [
	{ name: "Touching", label: "shape-effects.touching", distance: 0 },
	{ name: "4 pt Offset", label: "shape-effects.offset-4", distance: 4 },
	{ name: "8 pt Offset", label: "shape-effects.offset-8", distance: 8 },
] as const;

function reflectionPreset(size: (typeof SIZES)[number], gap: (typeof GAPS)[number]): EffectPreset {
	return {
		name: `${size.name} Reflection: ${gap.name}`,
		label: () => t("shape-effects.reflection-name", { size: t(size.label), gap: t(gap.label) }),
		element: element("a:reflection", {
			blurRad: emuOf(0.5),
			stA: 50_000,
			endA: 300,
			endPos: size.share * 1000,
			dist: emuOf(gap.distance),
			dir: 5_400_000,
			sy: -100_000,
			algn: "bl",
			rotWithShape: 0,
		}),
	};
}

/** The gallery of reflections: a row for each distance. */
export const REFLECTION_PRESETS: readonly PresetGroup[] = [
	presetGroup(
		"shape-effects.reflection-variations",
		GAPS.flatMap((gap) => SIZES.map((size) => reflectionPreset(size, gap))),
		SIZES.length,
	),
];
