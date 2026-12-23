import type {
	PressCellIn,
	PressIn,
	PressRange,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { OoxmlPackage } from "../../harness/office/package.ts";
import type { OfficeTheme } from "../../harness/office/theme.ts";
import { find, findAll, numberAt, textIn, type XmlElement } from "../../harness/office/xml.ts";
import { type DocxObject, readDrawing } from "./docx-drawing.ts";
import type { DocxListItem, Numbering } from "./docx-numbering.ts";
import {
	type DocxParagraphFormat,
	type DocxTextFormat,
	isOn,
	paragraphFormat,
	type StyleSheet,
	styleName,
	textFormat,
} from "./docx-styles.ts";

// The text of a .docx file: paragraphs with their runs and tables with their cells, shaped as the
// state gives them, and what stands in the text at a place, counted as text.place counts it:
// fields, bookmarks, links, tracked changes, objects and the ranges comments are on.

export interface DocxChange extends PressRange {
	/** w:ins, w:del, w:rPrChange or w:pPrChange, w:moveFrom, w:moveTo, or a paragraph mark's or a row's own w:ins or w:del. */
	readonly kind:
		| "inserted"
		| "deleted"
		| "formatted"
		| "moved-from"
		| "moved-to"
		| "paragraph-inserted"
		| "paragraph-deleted"
		| "row-inserted"
		| "row-deleted";
	readonly author: string;
	readonly date: string;
	/** The text it is on; neighbouring runs of one kind and author are one change. */
	readonly text: string;
	/** The first element that records it. */
	readonly xml: XmlElement;
}

/** A field, from w:fldChar or w:fldSimple. */
export interface DocxField extends PressRange {
	/** Its code, trimmed, such as PAGE or TOC \o "1-3"; one nested in it is written {code}. */
	readonly code: string;
	/** The text it shows, paragraphs joined by "\n". */
	readonly result: string;
	/** Whether it is a w:fldSimple. */
	readonly simple: boolean;
	readonly locked: boolean;
}

export interface DocxBookmark extends PressRange {
	readonly name: string;
}

export interface DocxLink extends PressRange {
	/** Its relationship's target, or null for a link inside the document. */
	readonly target: string | null;
	/** w:anchor, the bookmark it leads to, or null. */
	readonly anchor: string | null;
	/** w:tooltip, or null. */
	readonly tooltip: string | null;
	readonly text: string;
}

export interface DocxRun extends DocxTextFormat {
	/** Its text as the state writes it: "\t", "\v", "\f", and "\uFFFC" for a note's mark, an equation or an object in line. */
	readonly text: string;
	/** Its character style's name, or null. */
	readonly style: string | null;
	/** The names of the properties it sets itself, its w:rPr's children, such as ["w:b"]. */
	readonly own: readonly string[];
	/** Whether a tracked insertion or deletion holds it, and whose. */
	readonly change: { readonly kind: DocxChange["kind"]; readonly author: string } | null;
	readonly xml: XmlElement;
}

export interface DocxParagraph extends DocxParagraphFormat {
	readonly kind: "paragraph";
	/** Its style's name as Press shows it, and its w:pStyle, or the default style's when it has none. */
	readonly style: string;
	readonly styleId: string | null;
	/** The names of the properties it sets itself, its w:pPr's children, such as ["w:pStyle", "w:jc"]. */
	readonly own: readonly string[];
	readonly list: DocxListItem | null;
	/** Its runs with text; those that hold only a field's code or a mark that is no character are left out. */
	readonly runs: readonly DocxRun[];
	/** The formatting of its mark. */
	readonly mark: DocxTextFormat;
	readonly text: string;
	readonly xml: XmlElement;
}

export interface DocxCell {
	readonly blocks: readonly DocxBlock[];
	/** w:gridSpan, 1 without one. */
	readonly span: number;
	/** w:vMerge: start for restart, continue, or null. */
	readonly merge: "start" | "continue" | null;
	/** w:tcW in points, or null for another type or none. */
	readonly width: number | null;
	readonly xml: XmlElement;
}

export interface DocxRow {
	readonly cells: readonly DocxCell[];
	readonly xml: XmlElement;
}

export interface DocxTable {
	readonly kind: "table";
	/** Its style's name, Table Normal when it has none, and its w:tblStyle. */
	readonly style: string;
	readonly styleId: string | null;
	/** w:tblGrid's columns in points. */
	readonly columns: readonly number[];
	readonly rows: readonly DocxRow[];
	readonly xml: XmlElement;
}

export type DocxBlock = DocxParagraph | DocxTable;

export interface DocxText {
	/** Which text it is, or null for the body. */
	readonly in: PressIn | null;
	readonly blocks: readonly DocxBlock[];
	/** The element that holds it, such as w:hdr, w:footnote or w:txbxContent. */
	readonly xml: XmlElement;
}

/** A comment's range as its w:commentRangeStart and w:commentRangeEnd give it, by its w:id. */
export type CommentRanges = Map<string, PressRange>;

/** What reading the parts of one document shares. */
export interface Shared {
	readonly pack: OoxmlPackage;
	readonly theme: OfficeTheme | null;
	readonly styles: StyleSheet;
	readonly numbering: Numbering;
	readonly changes: DocxChange[];
	readonly fields: DocxField[];
	readonly bookmarks: DocxBookmark[];
	readonly links: DocxLink[];
	readonly objects: DocxObject[];
	/** The texts of objects, in the order they are read. */
	readonly objectTexts: DocxText[];
	readonly comments: CommentRanges;
	/** Each w:sectPr with the number of the last body paragraph of its section. */
	readonly sections: { readonly xml: XmlElement; readonly last: number }[];
}

/** One text being read: which it is, and how many paragraphs and tables it has so far. */
interface Story {
	readonly in: PressIn | null;
	paragraphs: number;
	tables: number;
	/** The id of the table style its paragraphs are in, in a cell. */
	readonly table?: string | undefined;
}

/** What an inline element is in: a tracked change. */
type Within = DocxRun["change"];

interface Place {
	readonly in: PressIn | null;
	readonly paragraph: number;
	readonly offset: number;
}

interface OpenField {
	code: string;
	result: string;
	phase: "code" | "result";
	readonly locked: boolean;
	readonly from: Place;
	/** Its place among the document's fields, in the order they begin. */
	readonly slot: number;
}

/** The paragraph being read. */
interface Line {
	readonly story: Story;
	readonly paragraph: XmlElement;
	readonly runs: DocxRun[];
	offset: number;
}

const HOLDS_BLOCKS = new Set([
	"w:sdt",
	"w:sdtContent",
	"w:customXml",
	"w:ins",
	"w:moveTo",
	"mc:Choice",
]);
const HOLDS_INLINE = new Set([
	"w:sdt",
	"w:sdtContent",
	"w:customXml",
	"w:smartTag",
	"w:dir",
	"w:bdo",
	"mc:Choice",
	"m:oMathPara",
]);
const CHANGES: Record<string, DocxChange["kind"]> = {
	"w:ins": "inserted",
	"w:del": "deleted",
	"w:moveFrom": "moved-from",
	"w:moveTo": "moved-to",
};
/** What a run's children that are one character read as. */
const CHARACTERS: Record<string, string> = {
	"w:tab": "\t",
	"w:ptab": "\t",
	"w:cr": "\v",
	"w:noBreakHyphen": "\u2011",
	"w:softHyphen": "\u00AD",
	"w:footnoteReference": "\uFFFC",
	"w:endnoteReference": "\uFFFC",
	"w:footnoteRef": "\uFFFC",
	"w:endnoteRef": "\uFFFC",
};

function rangeOf(from: Place, to: Place): PressRange {
	return {
		in: from.in,
		paragraph: from.paragraph,
		start: from.offset,
		to: to.paragraph,
		end: to.offset,
	};
}

function symbol(element: XmlElement): string {
	return String.fromCodePoint(Number.parseInt(element.attributes["w:char"] ?? "FFFD", 16));
}

function characterOf(element: XmlElement): string {
	if (element.name === "w:t" || element.name === "w:delText") return textIn(element);
	if (element.name === "w:sym") return symbol(element);
	if (element.name === "w:br") {
		return ["page", "column"].includes(element.attributes["w:type"] ?? "") ? "\f" : "\v";
	}
	if (element.name === "w:pict" || element.name === "w:object") {
		const floats = element.children.some((child) =>
			/position:\s*absolute/.test(child.attributes.style ?? ""),
		);
		return floats ? "" : "\uFFFC";
	}
	return CHARACTERS[element.name] ?? "";
}

/** Reads the texts of one part of a document, adding what stands in them to `shared`. */
export class TextReader {
	private readonly shared: Shared;
	private readonly part: string;
	private readonly fields: OpenField[] = [];
	private readonly marks = new Map<string, { name: string; from: Place }>();
	private readonly commentStarts = new Map<string, Place>();

	constructor(shared: Shared, part: string) {
		this.shared = shared;
		this.part = part;
	}

	/** The text `content` holds, such as w:body, w:hdr, a w:footnote or a w:txbxContent. */
	read(content: XmlElement, place: PressIn | null): DocxText {
		const story: Story = { in: place, paragraphs: 0, tables: 0 };
		return { in: place, blocks: this.blocks(content, story), xml: content };
	}

	private blocks(parent: XmlElement, story: Story): DocxBlock[] {
		return parent.children.flatMap((child): DocxBlock[] => {
			if (child.name === "w:p") return [this.paragraph(child, story)];
			if (child.name === "w:tbl") return [this.table(child, story)];
			if (HOLDS_BLOCKS.has(child.name)) return this.blocks(child, story);
			if (child.name === "mc:AlternateContent") {
				return this.blocks(find(child, "mc:Choice") ?? child, story);
			}
			this.mark(child, { in: story.in, paragraph: story.paragraphs + 1, offset: 0 });
			return [];
		});
	}

	private table(xml: XmlElement, story: Story): DocxTable {
		story.tables += 1;
		const table = story.tables;
		const styleId = find(xml, "w:tblPr/w:tblStyle")?.attributes["w:val"] ?? null;
		const rows = findAll(xml, "w:tr").map((row, index): DocxRow => {
			this.rowChange(row, story);
			const cells = findAll(row, "w:tc").map((cell, at) => {
				const place = { table, row: index + 1, column: at + 1 };
				const inside: PressCellIn = story.in === null ? place : { ...place, in: story.in };
				return this.cell(cell, {
					in: inside,
					paragraphs: 0,
					tables: 0,
					table: styleId ?? undefined,
				});
			});
			return { cells, xml: row };
		});
		return {
			kind: "table",
			style: this.shared.styles.byId(styleId ?? undefined)?.name ?? "Table Normal",
			styleId,
			columns: findAll(xml, "w:tblGrid/w:gridCol").map((each) => (numberAt(each, "w:w") ?? 0) / 20),
			rows,
			xml,
		};
	}

	private cell(xml: XmlElement, story: Story): DocxCell {
		const width = find(xml, "w:tcPr/w:tcW");
		const merge = find(xml, "w:tcPr/w:vMerge");
		const kind = merge?.attributes["w:val"] === "restart" ? "start" : "continue";
		return {
			blocks: this.blocks(xml, story),
			span: numberAt(find(xml, "w:tcPr/w:gridSpan"), "w:val") ?? 1,
			merge: merge === undefined ? null : kind,
			width: width?.attributes["w:type"] === "dxa" ? (numberAt(width, "w:w") ?? 0) / 20 : null,
			xml,
		};
	}

	private paragraph(xml: XmlElement, story: Story): DocxParagraph {
		story.paragraphs += 1;
		const { styles, theme } = this.shared;
		const own = find(xml, "w:pPr");
		const line: Line = { story, paragraph: xml, runs: [], offset: 0 };
		const list = this.listItem(own, story);
		this.inline(xml, line, null);
		this.paragraphChanges(own, line);
		for (const field of this.fields) if (field.phase === "result") field.result += "\n";
		const section = find(own, "w:sectPr");
		if (section !== undefined && story.in === null) {
			this.shared.sections.push({ xml: section, last: story.paragraphs });
		}
		const styleId = find(own, "w:pStyle")?.attributes["w:val"] ?? null;
		const style =
			styles.byId(styleId ?? undefined) ??
			styles.styles.find((each) => each.isDefault && each.type === "paragraph");
		const level =
			list === null ? undefined : this.shared.numbering.levels(list.numId)[list.level - 1];
		return {
			...paragraphFormat(styles.paragraph(own, story.table, level?.xml)),
			kind: "paragraph",
			style: style?.name ?? styleName("Normal"),
			styleId,
			own: (own?.children ?? []).map((child) => child.name),
			list,
			runs: line.runs,
			mark: textFormat(styles.run(find(own, "w:rPr"), own, story.table), theme),
			text: line.runs.map((run) => run.text).join(""),
			xml,
		};
	}

	private listItem(own: XmlElement | undefined, story: Story): DocxListItem | null {
		const { styles, numbering } = this.shared;
		const list = styles.paragraph(own, story.table)["w:numPr"];
		const numId = numberAt(find(list, "w:numId"), "w:val") ?? 0;
		if (numId === 0) return null;
		const styleId = find(own, "w:pStyle")?.attributes["w:val"];
		const linked = numbering.levels(numId).findIndex((level) => level.style === styleId);
		const level = numberAt(find(list, "w:ilvl"), "w:val") ?? Math.max(0, linked);
		return numbering.next(numId, level + 1);
	}

	// What stands in a line

	private at(line: Line): Place {
		return { in: line.story.in, paragraph: line.story.paragraphs, offset: line.offset };
	}

	private inline(parent: XmlElement, line: Line, within: Within): void {
		for (const child of parent.children) this.inlineElement(child, line, within);
	}

	private inlineElement(child: XmlElement, line: Line, within: Within): void {
		const change = CHANGES[child.name];
		if (child.name === "w:r") this.run(child, line, within);
		else if (child.name === "w:hyperlink") this.link(child, line, within);
		else if (child.name === "w:fldSimple") this.simpleField(child, line, within);
		else if (child.name === "m:oMath") this.add("\uFFFC", child, line, within);
		else if (child.name === "mc:AlternateContent") {
			this.inline(find(child, "mc:Choice") ?? child, line, within);
		} else if (change !== undefined) this.changed(child, change, line);
		else if (HOLDS_INLINE.has(child.name)) this.inline(child, line, within);
		else this.mark(child, this.at(line));
	}

	/** A bookmark's or a comment's start or end. */
	private mark(element: XmlElement, place: Place): void {
		const id = element.attributes["w:id"] ?? "";
		const { comments, bookmarks } = this.shared;
		if (element.name === "w:bookmarkStart") {
			this.marks.set(id, { name: element.attributes["w:name"] ?? "", from: place });
		} else if (element.name === "w:bookmarkEnd") {
			const start = this.marks.get(id);
			if (start !== undefined) bookmarks.push({ name: start.name, ...rangeOf(start.from, place) });
		} else if (element.name === "w:commentRangeStart") this.commentStarts.set(id, place);
		else if (element.name === "w:commentRangeEnd") {
			comments.set(id, rangeOf(this.commentStarts.get(id) ?? place, place));
		}
	}

	private link(element: XmlElement, line: Line, within: Within): void {
		const from = this.at(line);
		const first = line.runs.length;
		this.inline(element, line, within);
		const id = element.attributes["r:id"];
		this.shared.links.push({
			target: id === undefined ? null : (this.shared.pack.related(this.part, id) ?? null),
			anchor: element.attributes["w:anchor"] ?? null,
			tooltip: element.attributes["w:tooltip"] ?? null,
			text: line.runs
				.slice(first)
				.map((run) => run.text)
				.join(""),
			...rangeOf(from, this.at(line)),
		});
	}

	private changed(element: XmlElement, kind: DocxChange["kind"], line: Line): void {
		const from = this.at(line);
		const first = line.runs.length;
		const author = element.attributes["w:author"] ?? "";
		const { changes } = this.shared;
		const before = changes.length;
		this.inline(element, line, { kind, author });
		// Changes inside this one, such as a deletion of inserted text, come after it.
		const inside = changes.splice(before);
		const text = line.runs.slice(first).map((run) => run.text);
		this.change(kind, element, { from, to: this.at(line), text: text.join("") });
		changes.push(...inside);
	}

	private change(
		kind: DocxChange["kind"],
		element: XmlElement,
		at: { from: Place; to: Place; text: string },
	): void {
		const { changes } = this.shared;
		const author = element.attributes["w:author"] ?? "";
		const range = rangeOf(at.from, at.to);
		const start = JSON.stringify([range.in, range.paragraph, range.start]);
		const before = changes.findLastIndex(
			(each) =>
				each.kind === kind &&
				each.author === author &&
				JSON.stringify([each.in, each.to, each.end]) === start,
		);
		const last = changes[before];
		if (last !== undefined && at.text !== "") {
			const text = last.text + at.text;
			changes[before] = { ...last, text, to: range.to, end: range.end };
			return;
		}
		const date = element.attributes["w:date"] ?? "";
		changes.push({ kind, author, date, text: at.text, ...range, xml: element });
	}

	/** The tracked changes of a paragraph's mark and of its formatting. */
	private paragraphChanges(own: XmlElement | undefined, line: Line): void {
		const at = { from: this.at(line), to: this.at(line), text: "" };
		const inserted = find(own, "w:rPr/w:ins");
		const deleted = find(own, "w:rPr/w:del");
		const formatted = find(own, "w:pPrChange");
		if (inserted !== undefined) this.change("paragraph-inserted", inserted, at);
		if (deleted !== undefined) this.change("paragraph-deleted", deleted, at);
		if (formatted !== undefined) this.change("formatted", formatted, at);
	}

	private rowChange(row: XmlElement, story: Story): void {
		const place = { in: story.in, paragraph: story.paragraphs + 1, offset: 0 };
		for (const [name, kind] of [
			["w:ins", "row-inserted"],
			["w:del", "row-deleted"],
		] as const) {
			const found = find(row, `w:trPr/${name}`);
			if (found !== undefined) this.change(kind, found, { from: place, to: place, text: "" });
		}
	}

	// Runs and fields

	private run(element: XmlElement, line: Line, within: Within): void {
		const from = this.at(line);
		let text = "";
		const pieces = element.children.flatMap((child) =>
			child.name === "mc:AlternateContent" ? (find(child, "mc:Choice")?.children ?? []) : [child],
		);
		for (const piece of pieces) {
			if (piece.name === "w:fldChar") {
				this.add(text, element, line, within);
				text = "";
				this.fieldMark(piece, line);
			} else if (piece.name === "w:instrText" || piece.name === "w:delInstrText") {
				const field = this.fields.at(-1);
				if (field?.phase === "code") field.code += textIn(piece);
			} else if (piece.name === "w:drawing") {
				text += this.drawing(piece, { ...from, offset: line.offset + text.length });
			} else text += characterOf(piece);
		}
		this.add(text, element, line, within);
		const formatted = find(element, "w:rPr/w:rPrChange");
		if (formatted !== undefined && line.offset > from.offset) {
			const shown = element.children.map(characterOf).join("");
			this.change("formatted", formatted, { from, to: this.at(line), text: shown });
		}
	}

	/** Adds a run's text to the line, unless it is in a field's code. */
	private add(text: string, element: XmlElement, line: Line, within: Within): void {
		if (text === "" || this.fields.some((field) => field.phase === "code")) return;
		for (const field of this.fields) field.result += text;
		const { styles, theme } = this.shared;
		const own = element.name === "w:r" ? find(element, "w:rPr") : undefined;
		const style = styles.byId(find(own, "w:rStyle")?.attributes["w:val"]);
		const properties = styles.run(own, find(line.paragraph, "w:pPr"), line.story.table);
		line.runs.push({
			...textFormat(properties, theme),
			text,
			style: style?.name ?? null,
			own: (own?.children ?? []).map((child) => child.name),
			change: within,
			xml: element,
		});
		line.offset += text.length;
	}

	/** Reads a drawing at `place`, and returns the character it takes in the text. */
	private drawing(element: XmlElement, place: Place): string {
		const frame = element.children[0];
		if (frame === undefined) return "";
		const { pack, objects, objectTexts } = this.shared;
		const readText = (content: XmlElement, inside: PressIn) => {
			const text = new TextReader(this.shared, this.part).read(content, inside);
			objectTexts.push(text);
			return text;
		};
		objects.push(readDrawing(frame, { pack, part: this.part, anchor: place, readText }));
		return frame.name === "wp:inline" ? "\uFFFC" : "";
	}

	private fieldMark(element: XmlElement, line: Line): void {
		const kind = element.attributes["w:fldCharType"];
		const field = this.fields.at(-1);
		if (kind === "begin") {
			this.fields.push(this.openField("", "code", element, line));
		} else if (kind === "separate" && field !== undefined) field.phase = "result";
		else if (kind === "end" && field !== undefined) {
			this.fields.pop();
			const around = this.fields.at(-1);
			if (around?.phase === "code") around.code += `{${field.code.trim()}}`;
			this.closeField(field, line, false);
		}
	}

	private openField(
		code: string,
		phase: OpenField["phase"],
		element: XmlElement,
		line: Line,
	): OpenField {
		const from = this.at(line);
		const field = { code, result: "", locked: isLocked(element) };
		const slot = this.shared.fields.push({ ...field, simple: false, ...rangeOf(from, from) }) - 1;
		return { ...field, phase, from, slot };
	}

	private closeField(field: OpenField, line: Line, simple: boolean): void {
		const { code, result, locked, from, slot } = field;
		const range = rangeOf(from, this.at(line));
		this.shared.fields[slot] = { code: code.trim(), result, simple, locked, ...range };
	}

	private simpleField(element: XmlElement, line: Line, within: Within): void {
		const field = this.openField(element.attributes["w:instr"] ?? "", "result", element, line);
		this.fields.push(field);
		this.inline(element, line, within);
		this.fields.pop();
		this.closeField(field, line, true);
	}
}

/** Whether an element's w:fldLock is on. */
function isLocked(element: XmlElement): boolean {
	const lock = element.attributes["w:fldLock"];
	return lock !== undefined && isOn({ ...element, attributes: { "w:val": lock } });
}
