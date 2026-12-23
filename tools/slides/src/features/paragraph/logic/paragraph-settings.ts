interface Spacing {
	readonly unit: "lines" | "points";
	readonly value: number;
}

/** A paragraph as it is drawn. Lengths are points. */
interface Paragraph {
	readonly align: string;
	readonly marginLeft: number;
	readonly indent: number;
	readonly lineSpacing: Spacing;
	readonly spaceBefore: Spacing;
	readonly spaceAfter: Spacing;
	/** The size its text is typed in. */
	readonly end: { readonly size: number };
}

export type Alignment = "Left" | "Centred" | "Right" | "Justified" | "Distributed";
export type Special = "(none)" | "First line" | "Hanging";
export type LineSpacing = "Single" | "1.5 lines" | "Double" | "Exactly" | "Multiple";

/** What the Paragraph dialog shows of a paragraph. Lengths are points. */
export interface ParagraphSettings {
	readonly alignment: Alignment;
	readonly beforeText: number;
	readonly special: Special;
	/** Null while the first line is not indented. */
	readonly by: number | null;
	readonly before: number;
	readonly after: number;
	readonly lineSpacing: LineSpacing;
	/** Lines for Multiple and points for Exactly; null for the others. */
	readonly at: number | null;
}

/** Settings a person gave, those left out undefined. */
export type TypedSettings = {
	readonly [Name in keyof ParagraphSettings]?: NonNullable<ParagraphSettings[Name]> | undefined;
};

type LineSettings = Pick<ParagraphSettings, "lineSpacing" | "at">;

const ALIGNMENTS: Readonly<Record<string, Alignment>> = {
	l: "Left",
	ctr: "Centred",
	r: "Right",
	just: "Justified",
	justLow: "Justified",
	dist: "Distributed",
	thaiDist: "Distributed",
};

/** The multiples of single spacing that have a name of their own. */
const NAMED_LINES: ReadonlyMap<number, LineSpacing> = new Map([
	[1, "Single"],
	[1.5, "1.5 lines"],
	[2, "Double"],
]);

/** The height of a line of single spacing, as a share of the text's size. */
const LINE = 1.2;

/** How far the first line is indented or hung, and how many lines Multiple is, until a person says. */
const USUAL_BY = 36;
const USUAL_LINES = 3;

function rounded(value: number): number {
	return Math.round(value * 100) / 100;
}

/** A space in points; one that is a share of a line depends on the text's size. */
function pointsOf({ unit, value }: Spacing, size: number): number {
	return rounded(unit === "points" ? value : value * LINE * size);
}

function specialOf(indent: number): Special {
	if (indent === 0) return "(none)";
	return indent > 0 ? "First line" : "Hanging";
}

function lineSettings({ unit, value }: Spacing): LineSettings {
	if (unit === "points") return { lineSpacing: "Exactly", at: rounded(value) };
	const named = NAMED_LINES.get(value);
	return named === undefined
		? { lineSpacing: "Multiple", at: rounded(value) }
		: { lineSpacing: named, at: null };
}

/** The line spacing once `typed` is given. One that takes a number starts with a usual one. */
function typedLines({ lineSpacing, end }: Paragraph, typed: TypedSettings): LineSettings {
	const own = lineSettings(lineSpacing);
	const chosen = typed.lineSpacing ?? own.lineSpacing;
	if (chosen !== "Exactly" && chosen !== "Multiple") return { lineSpacing: chosen, at: null };
	const usual = chosen === "Exactly" ? rounded(end.size * LINE) : USUAL_LINES;
	const kept = chosen === own.lineSpacing ? own.at : null;
	return { lineSpacing: chosen, at: typed.at ?? kept ?? usual };
}

/** What the Paragraph dialog shows of a paragraph once `typed` is given. */
export function paragraphSettings(
	paragraph: Paragraph,
	typed: TypedSettings = {},
): ParagraphSettings {
	const { align, marginLeft, indent, spaceBefore, spaceAfter, end } = paragraph;
	const special = typed.special ?? specialOf(indent);
	const by = typed.by ?? (rounded(Math.abs(indent)) || USUAL_BY);
	return {
		alignment: typed.alignment ?? ALIGNMENTS[align] ?? "Left",
		beforeText: typed.beforeText ?? rounded(marginLeft),
		special,
		by: special === "(none)" ? null : by,
		before: typed.before ?? pointsOf(spaceBefore, end.size),
		after: typed.after ?? pointsOf(spaceAfter, end.size),
		...typedLines(paragraph, typed),
	};
}
