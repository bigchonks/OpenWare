import type { PressColour } from "@openware/tool-sdk/headless";
import { hexBlend } from "./colour-maths.ts";
import type { Theme } from "./theme.ts";
import { readColour } from "./written-colour.ts";
import type { XmlElement } from "./xml.ts";

/** What w:shd writes for each pattern, and the share of the fill that the pattern's colour covers. */
const PATTERNS = {
	Clear: ["clear", 0],
	"Solid (100%)": ["solid", 1],
	"5%": ["pct5", 0.05],
	"10%": ["pct10", 0.1],
	"12.5%": ["pct12", 0.125],
	"15%": ["pct15", 0.15],
	"20%": ["pct20", 0.2],
	"25%": ["pct25", 0.25],
	"30%": ["pct30", 0.3],
	"35%": ["pct35", 0.35],
	"37.5%": ["pct37", 0.375],
	"40%": ["pct40", 0.4],
	"45%": ["pct45", 0.45],
	"50%": ["pct50", 0.5],
	"55%": ["pct55", 0.55],
	"60%": ["pct60", 0.6],
	"62.5%": ["pct62", 0.625],
	"65%": ["pct65", 0.65],
	"70%": ["pct70", 0.7],
	"75%": ["pct75", 0.75],
	"80%": ["pct80", 0.8],
	"85%": ["pct85", 0.85],
	"87.5%": ["pct87", 0.875],
	"90%": ["pct90", 0.9],
	"95%": ["pct95", 0.95],
	"Dk Horizontal": ["horzStripe", 0.5],
	"Dk Vertical": ["vertStripe", 0.5],
	"Dk Dwn Diagonal": ["reverseDiagStripe", 0.5],
	"Dk Up Diagonal": ["diagStripe", 0.5],
	"Dk Grid": ["horzCross", 0.75],
	"Dk Trellis": ["diagCross", 0.75],
	"Lt Horizontal": ["thinHorzStripe", 0.25],
	"Lt Vertical": ["thinVertStripe", 0.25],
	"Lt Dwn Diagonal": ["thinReverseDiagStripe", 0.25],
	"Lt Up Diagonal": ["thinDiagStripe", 0.25],
	"Lt Grid": ["thinHorzCross", 0.44],
	"Lt Trellis": ["thinDiagCross", 0.44],
} as const;

export type Pattern = keyof typeof PATTERNS;

export const PATTERN_NAMES = Object.keys(PATTERNS) as readonly Pattern[];

/** What fills a paragraph, text or a cell. */
export interface Shading {
	/** The colour it shows from afar, its pattern blended into its fill, as #RRGGBB, or null where it shows none. */
	readonly hex: string | null;
	readonly fill: PressColour | undefined;
	readonly pattern: Pattern;
	/** The colour of its pattern, undefined for the automatic one. */
	readonly patternColour: PressColour | undefined;
}

/** The name of the pattern that a w:shd writes as `written`: plain for one that Press does not know. */
function patternNamed(written: string | undefined): Pattern {
	return PATTERN_NAMES.find((name) => PATTERNS[name][0] === written) ?? "Clear";
}

/** What the w:val of a w:shd is for a pattern. */
export function patternValue(pattern: Pattern): string {
	return PATTERNS[pattern][0];
}

/** What a w:shd fills with, or null for one that says it fills nothing and for none at all. */
export function readShading(shading: XmlElement | undefined, theme: Theme): Shading | null {
	const written = shading?.attributes["w:val"];
	if (shading === undefined || written === "nil") return null;
	const fill = readColour(shading, { value: "fill", theme: "themeFill" }, theme);
	const pattern = patternNamed(written);
	const patternColour = readColour(shading, { value: "color", theme: "themeColor" }, theme);
	const share = PATTERNS[pattern][1];
	if (share === 0 && fill === undefined) return null;
	const blended = () => hexBlend(patternColour?.hex ?? "#000000", fill?.hex ?? "#FFFFFF", share);
	const hex = share === 0 ? (fill?.hex ?? null) : blended();
	return { hex, fill, pattern, patternColour };
}
