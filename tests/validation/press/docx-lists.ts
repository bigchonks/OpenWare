import { HEAD, tag } from "../../harness/office/package.ts";
import { styleId } from "./docx-builtin.ts";
import { twips, W, w } from "./docx-xml.ts";

// The lists of the documents the tests make, written as word/numbering.xml.

/** One level of a list as word/numbering.xml has it. */
export interface LevelSpec {
	/** w:numFmt: bullet, decimal, lowerLetter and so on. */
	readonly format: string;
	/** w:lvlText: %1. or the bullet's character. */
	readonly text: string;
	/** The bullet's font. */
	readonly font?: string;
	readonly start?: number;
	/** The text's left indent and how far the label hangs before it, in points: 36 a level and 18 unless given. */
	readonly left?: number;
	readonly hanging?: number;
	/** The paragraph style the level is linked to, by its name. */
	readonly style?: string;
}

const BULLETS: readonly LevelSpec[] = [
	{ format: "bullet", text: "\uF0B7", font: "Symbol" },
	{ format: "bullet", text: "o", font: "Courier New" },
	{ format: "bullet", text: "\uF0A7", font: "Wingdings" },
];
const NUMBERS = ["decimal", "lowerLetter", "lowerRoman"];

/** Press's own lists: bullets is Filled Round Bullets, numbers 1. 2. 3., each of nine levels. */
export const LISTS: Record<"bullets" | "numbers", readonly LevelSpec[]> = {
	bullets: Array.from({ length: 9 }, (_, index) => BULLETS[index % 3] as LevelSpec),
	numbers: Array.from({ length: 9 }, (_, index) => ({
		format: NUMBERS[index % 3] ?? "decimal",
		text: `%${index + 1}.`,
		...(index % 3 === 2 ? { hanging: 9 } : {}),
	})),
};

function levelXml(level: LevelSpec, index: number): string {
	const font = level.font;
	return w(
		"lvl",
		{ ilvl: index },
		w("start", { val: level.start ?? 1 }),
		w("numFmt", { val: level.format }),
		level.style === undefined ? "" : w("pStyle", { val: styleId(level.style) }),
		w("lvlText", { val: level.text }),
		w("lvlJc", { val: level.format === "lowerRoman" && level.hanging === 9 ? "right" : "left" }),
		w(
			"pPr",
			{},
			w("ind", {
				left: twips(level.left ?? 36 * (index + 1)),
				hanging: twips(level.hanging ?? 18),
			}),
		),
		font === undefined
			? ""
			: w("rPr", {}, w("rFonts", { ascii: font, hAnsi: font, cs: font, hint: "default" })),
	);
}

/** Whether its levels show the numbers above them, as 1.1. does. */
function isOutline(levels: readonly LevelSpec[]): boolean {
	return levels.slice(1).some((level) => level.text.includes("%1"));
}

/** word/numbering.xml: one w:abstractNum and one w:num for each list, numbered from 1. */
export function numberingXml(lists: readonly (readonly LevelSpec[])[]): string {
	const abstract = lists.map((levels, index) =>
		w(
			"abstractNum",
			{ abstractNumId: index },
			w("nsid", { val: (0x1a2b3c00 + index).toString(16).toUpperCase() }),
			w("multiLevelType", { val: isOutline(levels) ? "multilevel" : "hybridMultilevel" }),
			...levels.map(levelXml),
		),
	);
	const nums = lists.map((_, index) =>
		w("num", { numId: index + 1 }, w("abstractNumId", { val: index })),
	);
	return HEAD + tag("w:numbering", { "xmlns:w": W.w }, ...abstract, ...nums);
}
