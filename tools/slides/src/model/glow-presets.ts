import { t } from "../text.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { schemeColour } from "./shape-style.ts";
import { emuOf } from "./units.ts";
import { element } from "./xml.ts";

/** How far the glows of the gallery reach, in points. */
const SIZES = [5, 8, 11, 18];
/** The numbers of the theme's accent colours. */
const ACCENTS = [1, 2, 3, 4, 5, 6];

function glowPreset(size: number, accent: number): EffectPreset {
	const colour = schemeColour(`accent${accent}`, element("a:alpha", { val: 40_000 }));
	return {
		name: `Glow: ${size} pt; Accent colour ${accent}`,
		label: () => t("shape-effects.glow-name", { size, number: accent }),
		element: element("a:glow", { rad: emuOf(size) }, [colour]),
	};
}

/** The gallery of glows: a row for each size. */
export const GLOW_PRESETS: readonly PresetGroup[] = [
	presetGroup(
		"shape-effects.glow-variations",
		SIZES.flatMap((size) => ACCENTS.map((accent) => glowPreset(size, accent))),
		ACCENTS.length,
	),
];
