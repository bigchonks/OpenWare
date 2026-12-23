import type { Random } from "../../harness/seed.ts";
import type { DocxLevel } from "./docx-numbering.ts";
import {
	type Docx,
	type DocxParagraph,
	descendants,
	find,
	isOn,
	type MadeReport,
	makeDocument,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	place,
	type Source,
	select,
	type XmlElement,
} from "./support.ts";

// What the tests of paragraphs and lists (press.alignment to press.list-fields) share: a
// paragraph's look, its labels and levels, and its borders and horizontal lines in a saved file.

/** What the Paragraph dialog's main fields say of a paragraph of the state or a saved file. */
export function lookOf(source: Source, number: number) {
	const { style, align, indent, spacing } = paragraphAt(source, number);
	return { style, align, indent, spacing };
}

/** The labels of the body paragraphs numbered, null for one in no list. */
export function labelsOf(source: Source, ...numbers: number[]): (string | null)[] {
	return numbers.map((number) => paragraphAt(source, number).list?.label ?? null);
}

/** The list levels of the body paragraphs numbered, null for one in no list. */
export function levelsOf(source: Source, ...numbers: number[]): (number | null)[] {
	return numbers.map((number) => paragraphAt(source, number).list?.level ?? null);
}

/** A made document like report.docx open with paragraphs 7 to 9 numbered 1. 2. 3., the cursor at the start of 8. */
export async function openNumbered(
	values: Random,
): Promise<{ readonly tool: Press; readonly report: MadeReport }> {
	const report = makeDocument(values);
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	await tool.run("paragraph.numbering", { style: "1. 2. 3." });
	await place(tool, 8);
	return { tool, report };
}

/** The w:numId a paragraph of a saved file is in, its own or its style's; throws when it is in no list. */
export function numIdOf(docx: Docx, number: number): number {
	const { list } = paragraphAt(docx, number);
	if (list === null) throw new Error(`Paragraph ${number} is in no list in the saved file`);
	return list.numId;
}

/** Level `level`, from 1, of the list a paragraph of a saved file is in; throws when the file lacks it. */
export function levelOf(docx: Docx, number: number, level = 1): DocxLevel {
	const levels = docx.numbering.levels(numIdOf(docx, number));
	const found = levels[level - 1];
	if (found === undefined) {
		throw new Error(`The list of paragraph ${number} has ${levels.length} levels, not ${level}`);
	}
	return found;
}

/** word/numbering.xml's path; throws when the file has none. */
export function numberingPart(docx: Docx): string {
	const path = docx.related(docx.main, "numbering");
	if (path === undefined) throw new Error("The saved file has no numbering part");
	return path;
}

/** Whether a paragraph property in force, its own or its style's, is on, such as w:keepLines. */
export function turnedOn(paragraph: DocxParagraph, name: string): boolean {
	return isOn(paragraph.properties[name]);
}

export interface Border {
	/** w:val, such as single. */
	readonly line: string;
	/** w:sz, in eighths of a point. */
	readonly size: number;
	/** w:space in points. */
	readonly space: number;
	/** w:color in capitals, or auto. */
	readonly colour: string;
}

/** A border element, or null when there is none or it says no border. */
export function borderOf(element: XmlElement | undefined): Border | null {
	const line = element?.attributes["w:val"];
	if (line === undefined || line === "nil" || line === "none") return null;
	const colour = element?.attributes["w:color"] ?? "auto";
	return {
		line,
		size: numberAt(element, "w:sz") ?? 0,
		space: numberAt(element, "w:space") ?? 0,
		colour: colour === "auto" ? colour : colour.toUpperCase(),
	};
}

/** The borders a paragraph sets itself, by side: top, left, bottom, right and between; none for a side without one. */
export function bordersOf(paragraph: DocxParagraph): Readonly<Record<string, Border>> {
	const sides = find(paragraph.xml, "w:pPr/w:pBdr")?.children ?? [];
	return Object.fromEntries(
		sides.flatMap((side): [string, Border][] => {
			const border = borderOf(side);
			const name = side.name.replace("w:", "").replace("start", "left").replace("end", "right");
			return border === null ? [] : [[name, border]];
		}),
	);
}

/** Whether a run's or a paragraph's w:shd draws nothing. */
export function isPlain(shading: XmlElement | undefined): boolean {
	if (shading === undefined) return true;
	const { "w:val": pattern = "clear", "w:fill": fill = "auto" } = shading.attributes;
	return (
		["clear", "nil"].includes(pattern) &&
		fill === "auto" &&
		shading.attributes["w:themeFill"] === undefined
	);
}

export interface SavedLine {
	/** o:hrpct in tenths of a percent; null without one or at 0, as for a line as wide as the column. */
	readonly percent: number | null;
	/** Points. */
	readonly height: number;
	/** o:hralign, or null. */
	readonly align: string | null;
	/** fillcolor in capitals. */
	readonly colour: string;
}

const POINTS: Record<string, number> = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, px: 0.75 };

/** The horizontal lines of a saved file: the v:rect elements marked o:hr. */
export function horizontalLines(docx: Docx): SavedLine[] {
	return descendants(docx.document, "v:rect")
		.filter(({ attributes }) => ["t", "true", "1"].includes(attributes["o:hr"] ?? ""))
		.map((rect) => {
			const { style = "", fillcolor = "" } = rect.attributes;
			const [, size = "NaN", unit = "pt"] =
				/(?:^|;)\s*height:\s*([\d.]+)\s*([a-z]*)/.exec(style) ?? [];
			return {
				percent: numberAt(rect, "o:hrpct") || null,
				height: Number(size) * (POINTS[unit] ?? 1),
				align: rect.attributes["o:hralign"] ?? null,
				colour: fillcolor.toUpperCase(),
			};
		});
}
