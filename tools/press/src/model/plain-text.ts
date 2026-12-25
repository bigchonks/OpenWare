import type { PressListItem } from "@openware/tool-sdk/headless";
import { textRuns } from "./edit-inline.ts";
import { OBJECT } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { shownPieces } from "./shown-pieces.ts";
import {
	type ParagraphBlock,
	paragraphsWithin,
	type TableBlock,
	type TableRow,
} from "./stories.ts";
import { element, type XmlElement } from "./xml.ts";

/** What ends each line of a plain text file. */
const LINE_END = "\r\n";

/** What stands for the bullet of a list whose bullet is a picture. */
const USUAL_BULLET = "•";

/** The characters that stand for something other than text, such as an object. */
const NO_TEXT = /[\uFFFC\u00AD]/g;

/** Writes a document's body as plain text, counting through its lists. */
class PlainTextWriter {
	private readonly document: OpenDocument;
	private readonly nextLabel: (place: { list: string; level: number }) => PressListItem;

	constructor(document: OpenDocument) {
		this.document = document;
		this.nextLabel = document.looks.lists.counter();
	}

	/** The lines of the body: one for each paragraph, line of it, and row of a table. */
	lines(): string[] {
		return this.document.body.blocks.flatMap((block) =>
			block.kind === "table" ? this.table(block) : this.paragraph(block).split(/[\v\f]/),
		);
	}

	/** A paragraph's text after the label of its bullet or number and a tab. */
	private paragraph(block: ParagraphBlock): string {
		const text = shownPieces(this.document, block)
			.map((piece) => piece.text)
			.join("")
			.replace(NO_TEXT, "");
		const { list } = this.document.looks.paragraph(block);
		if (list === undefined) return text;
		const label = this.nextLabel(list).label.replace(OBJECT, USUAL_BULLET);
		return label === "" ? text : `${label}\t${text}`;
	}

	private table({ rows }: TableBlock): string[] {
		return rows.map((row) => this.row(row));
	}

	/** A row as one line, in which only the cells are parted by tabs. */
	private row({ cells }: TableRow): string {
		const texts = cells.flatMap(({ continues, span, story }) => {
			const paragraphs = continues ? [] : paragraphsWithin(story);
			const text = paragraphs.map((each) => this.paragraph(each)).join(" ");
			return [text.replace(/[\t\v\f]/g, " "), ...Array.from({ length: span - 1 }, () => "")];
		});
		return texts.join("\t");
	}
}

/** What a document's body holds as plain text. */
export function plainTextOf(document: OpenDocument): string {
	return new PlainTextWriter(document)
		.lines()
		.map((line) => line + LINE_END)
		.join("");
}

/** A paragraph without formatting for each line of a text whose lines end with "\n". */
export function plainBlocks(text: string): XmlElement[] {
	// The end of the last line starts no other one.
	const lines = text.replace(/\n$/, "").split("\n");
	return lines.map((line) => element("w:p", {}, textRuns(line, undefined)));
}
