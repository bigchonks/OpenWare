import { t } from "../text.ts";
import type { SideLine } from "./box-sides.ts";
import { type Pattern, patternValue } from "./shading.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** The colour of a line or a pattern that follows the text. */
export const AUTOMATIC = "Automatic";
/** The fill that is none. */
export const NO_COLOUR = "No Colour";

/** The w:val of each line, by the names the Borders and Shading dialog gives them. */
const LINE_VALUES = {
	"Single solid line": "single",
	Dotted: "dotted",
	"Dashed (small gap)": "dashSmallGap",
	"Dashed (large gap)": "dashed",
	"Dash dot": "dotDash",
	"Dash dot dot": "dotDotDash",
	"Double solid lines": "double",
	"Triple solid lines": "triple",
	"Thick-thin small gap": "thickThinSmallGap",
	"Thin-thick small gap": "thinThickSmallGap",
	"Thin-thick-thin small gap": "thinThickThinSmallGap",
	"Thick-thin medium gap": "thickThinMediumGap",
	"Thin-thick medium gap": "thinThickMediumGap",
	"Thin-thick-thin medium gap": "thinThickThinMediumGap",
	"Thick-thin large gap": "thickThinLargeGap",
	"Thin-thick large gap": "thinThickLargeGap",
	"Thin-thick-thin large gap": "thinThickThinLargeGap",
	"Wavy line": "wave",
	"Double wavy lines": "doubleWave",
	"Dash dot stroked": "dashDotStroked",
	"Embossed line": "threeDEmboss",
	"Engraved line": "threeDEngrave",
	Outset: "outset",
	Inset: "inset",
} as const;

export type LineStyle = keyof typeof LINE_VALUES;

export const LINE_STYLES = Object.keys(LINE_VALUES) as readonly LineStyle[];

/** The w:val of a line. */
export function lineValue(style: LineStyle): string {
	return LINE_VALUES[style];
}

/** The line that a w:val stands for, or null for one that the dialog does not list. */
export function lineStyleOf(value: string): LineStyle | null {
	return LINE_STYLES.find((name) => LINE_VALUES[name] === value) ?? null;
}

/** A line as commands describe it. */
export interface LineSettings {
	readonly style: LineStyle;
	/** Points. */
	readonly width: number;
	/** The name of a colour, or Automatic. */
	readonly colour: string;
	readonly effect?: "shadow" | "frame" | undefined;
}

/** What w:sz counts a point as. */
const EIGHTHS = 8;

/** The attributes of the colour that a name stands for, those of a w:color. Throws for a name that is none. */
function colourAttributes(colour: string, theme: Theme): XmlElement["attributes"] {
	const found = colourElement(colour, theme)?.attributes;
	if (found === undefined) throw new Error(t("problem.colour", { colour }));
	return found;
}

/** The attributes of the element of a border. Throws for a colour that there is none of. */
export function sideLine({ style, width, colour, effect }: LineSettings, theme: Theme): SideLine {
	const { "w:val": value, ...themed } = colourAttributes(colour, theme);
	return {
		"w:val": LINE_VALUES[style],
		"w:sz": Math.round(width * EIGHTHS),
		"w:space": 0,
		"w:color": value,
		...themed,
		"w:shadow": effect === "shadow" ? 1 : undefined,
		"w:frame": effect === "frame" ? 1 : undefined,
	};
}

/** A shading as commands describe it. */
export interface ShadingSettings {
	/** The name of a colour, or No Colour. */
	readonly fill: string;
	readonly pattern: Pattern;
	/** The name of a colour, or Automatic. */
	readonly patternColour: string;
}

/** The w:shd that fills nothing, whatever a style says. */
export const NO_SHADING = element("w:shd", {
	"w:val": "clear",
	"w:color": "auto",
	"w:fill": "auto",
});

/** The w:shd of a shading, or null for one that shows nothing. Throws for a colour that there is none of. */
export function shadingElement(settings: ShadingSettings, theme: Theme): XmlElement | null {
	const { fill, pattern, patternColour } = settings;
	const over = colourAttributes(patternColour, theme);
	if (fill === AUTOMATIC) throw new Error(t("problem.colour", { colour: fill }));
	const under = fill === NO_COLOUR ? { "w:val": "auto" } : colourAttributes(fill, theme);
	if (fill === NO_COLOUR && pattern === "Clear") return null;
	return element("w:shd", {
		"w:val": patternValue(pattern),
		"w:color": over["w:val"],
		"w:themeColor": over["w:themeColor"],
		"w:themeTint": over["w:themeTint"],
		"w:themeShade": over["w:themeShade"],
		"w:fill": under["w:val"],
		"w:themeFill": under["w:themeColor"],
		"w:themeFillTint": under["w:themeTint"],
		"w:themeFillShade": under["w:themeShade"],
	});
}
