import { t } from "../text.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { emuOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

type TextKey = Parameters<typeof t>[0];

/** Where an even shadow falls. */
interface Place {
	readonly name: string;
	readonly label: TextKey;
	/** The angle at which it falls behind an object to lie there, or null for one that lies all around. */
	readonly angle: number | null;
	/** The point of the object it is scaled about, as algn names it. */
	readonly anchor: string;
}

const PLACES: readonly Place[] = [
	{ name: "Bottom Right", label: "effect-place.bottom-right", angle: 45, anchor: "tl" },
	{ name: "Bottom", label: "effect-place.bottom", angle: 90, anchor: "t" },
	{ name: "Bottom Left", label: "effect-place.bottom-left", angle: 135, anchor: "tr" },
	{ name: "Right", label: "effect-place.right", angle: 0, anchor: "l" },
	{ name: "Centre", label: "effect-place.centre", angle: null, anchor: "ctr" },
	{ name: "Left", label: "effect-place.left", angle: 180, anchor: "r" },
	{ name: "Top Right", label: "effect-place.top-right", angle: 315, anchor: "bl" },
	{ name: "Top", label: "effect-place.top", angle: 270, anchor: "b" },
	{ name: "Top Left", label: "effect-place.top-left", angle: 225, anchor: "br" },
];

/** A shadow on the ground, as its a:outerShdw has it: lengths in EMU, and angles in 60,000ths of a degree. */
interface GroundShadow {
	readonly name: string;
	readonly label: TextKey;
	/** How opaque it is, as a share of 100 percent. */
	readonly opacity: number;
	readonly attributes: Readonly<Record<string, string | number>>;
}

const GROUND: readonly GroundShadow[] = [
	{
		name: "Upper Left",
		label: "effect-place.upper-left",
		opacity: 20,
		attributes: { blurRad: 76_200, dir: 13_500_000, sy: 23_000, kx: 1_200_000, algn: "br" },
	},
	{
		name: "Upper Right",
		label: "effect-place.upper-right",
		opacity: 20,
		attributes: { blurRad: 76_200, dir: 18_900_000, sy: 23_000, kx: -1_200_000, algn: "bl" },
	},
	{
		name: "Below",
		label: "effect-place.below",
		opacity: 15,
		attributes: { blurRad: 152_400, dist: 317_500, dir: 5_400_000, sx: 90_000, sy: -19_000 },
	},
	{
		name: "Lower Left",
		label: "effect-place.lower-left",
		opacity: 20,
		attributes: {
			blurRad: 76_200,
			dist: 12_700,
			dir: 8_100_000,
			sy: -23_000,
			kx: 800_400,
			algn: "br",
		},
	},
	{
		name: "Lower Right",
		label: "effect-place.lower-right",
		opacity: 20,
		attributes: {
			blurRad: 76_200,
			dist: 12_700,
			dir: 2_700_000,
			sy: -23_000,
			kx: -800_400,
			algn: "bl",
		},
	},
];

function directionOf(degrees: number): number {
	return (((degrees % 360) + 360) % 360) * 60_000;
}

/** Black, as opaque as a share of 100 percent. */
function black(opacity: number): XmlElement {
	const alpha = opacity === 100 ? [] : [element("a:alpha", { val: opacity * 1000 })];
	return element("a:prstClr", { val: "black" }, alpha);
}

function outerPreset({ name, label, angle, anchor }: Place): EffectPreset {
	const lengths =
		angle === null
			? { blurRad: emuOf(5), sx: 102_000, sy: 102_000 }
			: { blurRad: emuOf(4), dist: emuOf(3), dir: directionOf(angle) };
	return {
		name: `Offset: ${name}`,
		label: () => t("shape-effects.offset", { place: t(label) }),
		element: element("a:outerShdw", { ...lengths, algn: anchor, rotWithShape: 0 }, [black(40)]),
	};
}

/** A shadow inside an object, which falls away from the edge it lies at. */
function innerPreset({ name, label, angle }: Place): EffectPreset {
	const effect =
		angle === null
			? element("a:innerShdw", { blurRad: emuOf(9) }, [black(100)])
			: element(
					"a:innerShdw",
					{ blurRad: emuOf(5), dist: emuOf(4), dir: directionOf(angle + 180) },
					[black(50)],
				);
	return {
		name: `Inside: ${name}`,
		label: () => t("shape-effects.inside", { place: t(label) }),
		element: effect,
	};
}

function groundPreset({ name, label, opacity, attributes }: GroundShadow): EffectPreset {
	return {
		name: `Perspective: ${name}`,
		label: () => t("shape-effects.perspective-to", { place: t(label) }),
		element: element("a:outerShdw", { ...attributes, rotWithShape: 0 }, [black(opacity)]),
	};
}

/** The gallery of shadows. */
export const SHADOW_PRESETS: readonly PresetGroup[] = [
	presetGroup("shape-effects.outer", PLACES.map(outerPreset), 3),
	presetGroup("shape-effects.inner", PLACES.map(innerPreset), 3),
	presetGroup("shape-effects.perspective", GROUND.map(groundPreset), 3),
];
