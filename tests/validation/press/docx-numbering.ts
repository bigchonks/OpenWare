import { find, findAll, numberAt, type XmlElement } from "../../harness/office/xml.ts";

// The lists of a .docx file: the levels word/numbering.xml gives each w:num, and the labels its
// paragraphs show, counted in the order of the text.

export interface DocxLevel {
	/** w:numFmt, such as bullet, decimal or lowerLetter. */
	readonly format: string;
	/** w:lvlText as written, such as %1. or the bullet's character, U+F0B7 for Symbol's. */
	readonly text: string;
	readonly start: number;
	/** The indents of its w:pPr in points: the text's left one, and how far the label hangs before it. */
	readonly left: number;
	readonly hanging: number;
	/** w:lvlJc, such as left. */
	readonly align: string;
	/** The font of its label, w:rFonts' w:ascii, or null. */
	readonly font: string | null;
	/** The id of the paragraph style it is linked to (w:pStyle), or null. */
	readonly style: string | null;
	readonly xml: XmlElement;
}

export interface DocxListItem {
	/** The label drawn, such as 1. or •; "\uFFFC" for a picture bullet. */
	readonly label: string;
	/** From 1. */
	readonly level: number;
	/** The w:numId its paragraph or its style names. */
	readonly numId: number;
}

export interface Numbering {
	/** The nine levels of a list, from its w:numId, w:lvlOverride's in place of the w:abstractNum's; empty for one the file lacks. */
	levels(numId: number): readonly DocxLevel[];
	/** The w:abstractNum a w:numId leads to. */
	abstract(numId: number): XmlElement | undefined;
	/** The label of the next paragraph at `level`, from 1, of a list, counting on. */
	next(numId: number, level: number): DocxListItem;
}

/** The characters of Symbol's and Wingdings' bullets, as they are drawn. */
const SYMBOLS: Record<string, string> = {
	"Symbol \uF0B7": "•",
	"Wingdings \uF0A7": "▪",
	"Wingdings \uF071": "❑",
	"Wingdings \uF076": "❖",
	"Wingdings \uF0D8": "➢",
	"Wingdings \uF0FC": "✓",
};

const ROMAN: readonly [number, string][] = [
	[1000, "m"],
	[900, "cm"],
	[500, "d"],
	[400, "cd"],
	[100, "c"],
	[90, "xc"],
	[50, "l"],
	[40, "xl"],
	[10, "x"],
	[9, "ix"],
	[5, "v"],
	[4, "iv"],
	[1, "i"],
];

function roman(value: number): string {
	let [left, written] = [value, ""];
	for (const [size, letters] of ROMAN) {
		for (; left >= size; left -= size) written += letters;
	}
	return written;
}

/** a to z, then aa, bb and so on. */
function letter(value: number): string {
	return String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.ceil(value / 26));
}

/** A number in a w:numFmt; the ones not listed here read as decimal. */
export function numberText(value: number, format: string): string {
	const formats: Record<string, () => string> = {
		lowerLetter: () => letter(value),
		upperLetter: () => letter(value).toUpperCase(),
		lowerRoman: () => roman(value),
		upperRoman: () => roman(value).toUpperCase(),
		decimalZero: () => String(value).padStart(2, "0"),
		none: () => "",
	};
	return (formats[format] ?? (() => String(value)))();
}

function readLevel(xml: XmlElement): DocxLevel {
	const indent = find(xml, "w:pPr/w:ind");
	const value = (name: string) => find(xml, name)?.attributes["w:val"];
	const left = numberAt(indent, "w:left") ?? numberAt(indent, "w:start") ?? 0;
	return {
		format: value("w:numFmt") ?? "decimal",
		text: value("w:lvlText") ?? "",
		start: Number(value("w:start") ?? 0),
		left: left / 20,
		hanging: ((numberAt(indent, "w:hanging") ?? 0) - (numberAt(indent, "w:firstLine") ?? 0)) / 20,
		align: value("w:lvlJc") ?? "left",
		font: find(xml, "w:rPr/w:rFonts")?.attributes["w:ascii"] ?? null,
		style: value("w:pStyle") ?? null,
		xml,
	};
}

/** A level's label from the numbers its levels stand at, its text's %1 to %9 replaced by them. */
function labelOf(levels: readonly DocxLevel[], at: number, counts: readonly number[]): string {
	const level = levels[at];
	if (level === undefined) return "";
	if (find(level.xml, "w:lvlPicBulletId") !== undefined) return "\uFFFC";
	if (level.format === "bullet") return SYMBOLS[`${level.font} ${level.text}`] ?? level.text;
	const legal = find(level.xml, "w:isLgl") !== undefined;
	return level.text.replace(/%([1-9])/g, (_, digit: string) => {
		const index = Number(digit) - 1;
		const shown = levels[index];
		return numberText(
			counts[index] ?? shown?.start ?? 1,
			legal ? "decimal" : (shown?.format ?? "decimal"),
		);
	});
}

function byAttribute(root: XmlElement | undefined, name: string, id: string, value: string) {
	return findAll(root, name).find((each) => each.attributes[id] === value);
}

/** Reads word/numbering.xml's root. */
export function readNumbering(root: XmlElement | undefined): Numbering {
	const cache = new Map<number, readonly DocxLevel[]>();
	const counters = new Map<string, number[]>();
	const restarted = new Set<string>();
	const numOf = (numId: number) => byAttribute(root, "w:num", "w:numId", String(numId));
	const abstractId = (numId: number) =>
		find(numOf(numId), "w:abstractNumId")?.attributes["w:val"] ?? "";
	const abstract = (numId: number) =>
		byAttribute(root, "w:abstractNum", "w:abstractNumId", abstractId(numId));
	const levels = (numId: number): readonly DocxLevel[] => {
		const known = cache.get(numId);
		if (known !== undefined) return known;
		const read = findAll(abstract(numId), "w:lvl").map((level) => {
			const at = level.attributes["w:ilvl"] ?? "0";
			const override = byAttribute(numOf(numId), "w:lvlOverride", "w:ilvl", at);
			return readLevel(find(override, "w:lvl") ?? level);
		});
		cache.set(numId, read);
		return read;
	};
	/** A w:num's own start of a level, w:startOverride, which counts once, where the list begins. */
	const startOverride = (numId: number, at: number): number | undefined => {
		const key = `${numId} ${at}`;
		const override = byAttribute(numOf(numId), "w:lvlOverride", "w:ilvl", String(at));
		const value = numberAt(find(override, "w:startOverride"), "w:val");
		if (value === undefined || restarted.has(key)) return undefined;
		restarted.add(key);
		return value;
	};
	return {
		levels,
		abstract,
		next: (numId, level) => {
			const list = levels(numId);
			const at = level - 1;
			const id = abstractId(numId);
			const counts = counters.get(id) ?? [];
			counters.set(id, counts);
			const before = counts[at];
			const start = startOverride(numId, at);
			counts[at] = start ?? (before === undefined ? (list[at]?.start ?? 1) : before + 1);
			counts.length = level;
			return { label: labelOf(list, at, counts), level, numId };
		},
	};
}
