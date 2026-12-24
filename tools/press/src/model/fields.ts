import { readInline, type Span } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { remembered } from "./remembered.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";
import { booleanAttribute, textInside, type XmlElement } from "./xml.ts";

/** A field and the characters of its result, all in one text. */
export interface DocumentField {
	/** Its code without the spaces at its ends, a field in it standing in braces. */
	readonly code: string;
	readonly locked: boolean;
	/** The paragraph and the offset that its result starts at. */
	readonly paragraph: ParagraphBlock;
	readonly start: number;
	/** The paragraph and the offset that its result ends at. */
	readonly to: ParagraphBlock;
	readonly end: number;
}

/** What a paragraph holds of its fields, in the order of the text. */
type FieldMark =
	| { readonly kind: "begin"; readonly locked: boolean }
	| { readonly kind: "code"; readonly text: string }
	| { readonly kind: "separate" | "end"; readonly offset: number };

function markOf({ element, start }: Span): FieldMark[] {
	if (element.name === "w:instrText") return [{ kind: "code", text: textInside(element) }];
	if (element.name !== "w:fldChar") return [];
	const kind = element.attributes["w:fldCharType"];
	if (kind === "begin") return [{ kind, locked: booleanAttribute(element, "w:fldLock") ?? false }];
	return kind === "separate" || kind === "end" ? [{ kind, offset: start }] : [];
}

function marksIn(spans: readonly Span[]): FieldMark[] {
	return spans.flatMap((span) => {
		const { element, start, end, children } = span;
		if (element.name !== "w:fldSimple") return [...markOf(span), ...marksIn(children)];
		return [
			{ kind: "begin", locked: booleanAttribute(element, "w:fldLock") ?? false },
			{ kind: "code", text: element.attributes["w:instr"] ?? "" },
			{ kind: "separate", offset: start },
			...marksIn(children),
			{ kind: "end", offset: end },
		];
	});
}

/** The marks of a paragraph's fields. Most changes leave most paragraphs as they are, so they are read once. */
const marksOf = remembered((paragraph: XmlElement) => marksIn(readInline(paragraph).spans));

/** A field as far as it is read. */
interface Draft {
	code: string;
	readonly locked: boolean;
	/** Whether it stands in the code of another field, which it is then a part of. */
	readonly isCode: boolean;
	from?: { readonly paragraph: ParagraphBlock; readonly start: number };
	until?: { readonly to: ParagraphBlock; readonly end: number };
}

/** Reads the fields of one text, which may go on from one paragraph to another. */
class FieldReader {
	private readonly drafts: Draft[] = [];
	/** The fields around the place read, the innermost last. */
	private readonly open: Draft[] = [];

	/** Reads the next paragraph, and returns the fields that begin in it. */
	read(paragraph: ParagraphBlock): readonly Draft[] {
		const before = this.drafts.length;
		for (const mark of marksOf(paragraph.element)) this.mark(mark, paragraph);
		return this.drafts.slice(before);
	}

	private mark(mark: FieldMark, paragraph: ParagraphBlock): void {
		if (mark.kind === "begin") {
			this.begin(mark.locked);
			return;
		}
		const field = this.open.at(-1);
		if (field === undefined) return;
		if (mark.kind === "code") field.code += field.from === undefined ? mark.text : "";
		else if (mark.kind === "separate") field.from = { paragraph, start: mark.offset };
		else this.end(field, paragraph, mark.offset);
	}

	private begin(locked: boolean): void {
		const around = this.open.at(-1);
		const isCode = around !== undefined && around.from === undefined;
		const field: Draft = { code: "", locked, isCode };
		this.open.push(field);
		if (!isCode) this.drafts.push(field);
	}

	private end(field: Draft, paragraph: ParagraphBlock, offset: number): void {
		this.open.pop();
		field.from ??= { paragraph, start: offset };
		field.until = { to: paragraph, end: offset };
		const around = this.open.at(-1);
		if (field.isCode && around !== undefined) around.code += `{${field.code.trim()}}`;
	}
}

function readFields(document: OpenDocument): DocumentField[] {
	const readers = new Map<Story, FieldReader>();
	const drafts = document.stories.flatMap(paragraphsWithin).flatMap((paragraph) => {
		const reader = readers.get(paragraph.story) ?? new FieldReader();
		readers.set(paragraph.story, reader);
		return reader.read(paragraph);
	});
	return drafts.flatMap(({ code, locked, from, until }) =>
		from === undefined || until === undefined
			? []
			: [{ code: code.trim(), locked, ...from, ...until }],
	);
}

/** The fields of a document by the places they begin at. One in the result of another comes after that one, and one in a code is a part of that. */
export const fieldsIn: (document: OpenDocument) => readonly DocumentField[] =
	remembered(readFields);

/** The text of a field's result, its paragraphs joined by line ends. */
export function fieldResult({ paragraph, start, to, end }: DocumentField): string {
	const { paragraphs } = paragraph.story;
	return paragraphs
		.slice(paragraph.number - 1, to.number)
		.map((block) => {
			const { text } = readInline(block.element);
			return text.slice(block === paragraph ? start : 0, block === to ? end : text.length);
		})
		.join("\n");
}
