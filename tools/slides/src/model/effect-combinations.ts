import { t } from "../text.ts";
import { bevelElement } from "./bevel-presets.ts";
import { cameraElement } from "./camera-presets.ts";
import { type NoEffect, presetElement } from "./effect-galleries.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { GLOW_PRESETS } from "./glow-presets.ts";
import { pictureLook } from "./picture-look.ts";
import { REFLECTION_PRESETS } from "./reflection-presets.ts";
import { SHADOW_PRESETS } from "./shadow-presets.ts";
import { element, type XmlElement } from "./xml.ts";

/** Effects that go together: one of an a:effectLst with a bevel, a 3-D rotation or both. */
interface Combination {
	readonly effect?: XmlElement | undefined;
	readonly bevel?: XmlElement;
	readonly camera?: XmlElement;
}

const shadow = (name: string) => presetElement(SHADOW_PRESETS, name);
const reflection = (name: string) => presetElement(REFLECTION_PRESETS, name);

const COMBINATIONS: readonly Combination[] = [
	{ bevel: bevelElement("Round"), effect: shadow("Offset: Bottom") },
	{ bevel: bevelElement("Soft Round"), effect: shadow("Offset: Bottom Right") },
	{ bevel: bevelElement("Convex"), effect: reflection("Tight Reflection: Touching") },
	{ bevel: bevelElement("Art Deco"), effect: shadow("Offset: Centre") },
	{ bevel: bevelElement("Slope"), effect: shadow("Perspective: Below") },
	{
		bevel: bevelElement("Relaxed Inset"),
		effect: presetElement(GLOW_PRESETS, "Glow: 5 pt; Accent colour 1"),
	},
	{ camera: cameraElement("perspectiveLeft"), effect: shadow("Offset: Bottom Right") },
	{ camera: cameraElement("perspectiveRight"), effect: shadow("Offset: Bottom Left") },
	{
		camera: cameraElement("perspectiveContrastingLeftFacing"),
		effect: reflection("Half Reflection: Touching"),
	},
	{
		camera: cameraElement("perspectiveContrastingRightFacing"),
		effect: reflection("Half Reflection: Touching"),
	},
	{ camera: cameraElement("isometricOffAxis1Right"), bevel: bevelElement("Round") },
	{ camera: cameraElement("isometricOffAxis2Left"), bevel: bevelElement("Round") },
];

function combinationPreset({ effect, ...depth }: Combination, index: number): EffectPreset {
	const number = index + 1;
	const effects = element("a:effectLst", {}, effect === undefined ? [] : [effect]);
	return {
		name: `Preset ${number}`,
		label: () => t("picture.preset-name", { number }),
		element: pictureLook({ elements: [effects], ...depth }),
	};
}

export const NO_COMBINATION: NoEffect = { name: "No Presets", label: "picture.no-presets" };

/** The gallery of effects that go together. The element of each is a p:spPr that holds them. */
export const COMBINATION_PRESETS: readonly PresetGroup[] = [
	presetGroup("shape-effects.presets", COMBINATIONS.map(combinationPreset), 4),
];
