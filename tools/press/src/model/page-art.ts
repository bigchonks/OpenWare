import { lineStyleOf } from "./box-elements.ts";

/** The w:val of each row of drawings that a page border can be, by the names of the Art list. */
const ART_VALUES = {
	Dots: "basicBlackDots",
	Squares: "basicBlackSquares",
	Dashes: "basicBlackDashes",
	Diamonds: "diamondsGray",
	Triangles: "triangles",
	Zigzag: "zigZag",
	Wave: "waveline",
	Checks: "checkered",
	Stars: "stars",
	Hearts: "hearts",
} as const;

export type Art = keyof typeof ART_VALUES;

export const ARTS = Object.keys(ART_VALUES) as readonly Art[];

/** What stands for no border, and the lines that the Borders and Shading dialog has no name for. */
const OTHER_LINES: ReadonlySet<string> = new Set(["nil", "none", "thick"]);

/** The w:val of an art. */
export function artValue(art: Art): string {
	return ART_VALUES[art];
}

/** The art that a w:val stands for, or null for that of a line. An art that Press has no drawing of is drawn as dots. */
export function artOf(value: string): Art | null {
	if (lineStyleOf(value) !== null || OTHER_LINES.has(value)) return null;
	return ARTS.find((name) => ART_VALUES[name] === value) ?? "Dots";
}
