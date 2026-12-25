import type { PressPlace } from "@openware/tool-sdk/headless";
import { carrySelection } from "./carry-selection.ts";
import { withNodes } from "./change-paragraphs.ts";
import { isKept, joinRuns } from "./edit-inline.ts";
import { keepShownHeaders } from "./edit-sections.ts";
import { contentOf, readInline } from "./inline.ts";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import {
	markChanges,
	NO_PROPERTIES,
	paragraphWith,
	propertiesIn,
	withMarkChanges,
} from "./paragraph-parts.ts";
import { readingOrder } from "./passages.ts";
import { isCell, lengthOf, sameWhere, storyAt, type Where } from "./places.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { cursorAt, type Selection, type Spot } from "./selection.ts";
import {
	lengthLeft,
	type Settlement,
	settledContent,
	settledFont,
	takesAway,
} from "./settle-inline.ts";
import { type Block, paragraphsWithin, type Story } from "./stories.ts";
import { isWhole, type TextPart, wholePart } from "./text-parts.ts";
import { joinedParagraph } from "./tracked-text.ts";
import { findChild, type XmlElement, type XmlNode } from "./xml.ts";

/** What a command accepts or rejects: the tracked changes that it settles in parts of the text. */
export interface Settling extends Settlement {
	/** The parts, read anew of the document as it is by then. */
	parts(document: OpenDocument): readonly TextPart[];
}

/** All the changes of a document, whichever way they are settled. */
export function everyChange(): Omit<Settling, "accept"> {
	return {
		settles: () => true,
		parts: (document) =>
			readingOrder(document)
				.filter((story) => !isBlank(story))
				.flatMap(paragraphsWithin)
				.map(wholePart),
	};
}

type Parts = ReadonlyMap<XmlElement, TextPart>;

/** Parts by their paragraphs' elements, those of one paragraph as one. */
function byParagraph(parts: readonly TextPart[]): Parts {
	const together = new Map<XmlElement, TextPart>();
	for (const part of parts) {
		const { element } = part.paragraph;
		const { from, to, mark } = together.get(element) ?? part;
		together.set(element, {
			paragraph: part.paragraph,
			from: Math.min(from, part.from),
			to: Math.max(to, part.to),
			mark: mark || part.mark,
		});
	}
	return together;
}

/** Whether a paragraph's mark goes, so that the next one joins it. */
function losesMark(paragraph: XmlElement, part: TextPart, settlement: Settlement): boolean {
	const goes = (record: XmlElement) => settlement.settles(record) && takesAway(record, settlement);
	return part.mark && markChanges(propertiesIn(paragraph)).some(goes);
}

// Paragraphs

/** A paragraph's properties with the change of its formatting settled. */
function settledFormatting(own: XmlElement, { accept }: Settlement): XmlElement {
	if (accept) return withoutProperties(own, "w:pPrChange");
	const before = findChild(own, "w:pPrChange/w:pPr") ?? NO_PROPERTIES;
	// The record leaves out what is not the paragraph's formatting: its mark's, and its section.
	const kept = ["w:rPr", "w:sectPr"].flatMap((name) => findChild(own, name) ?? []);
	return kept.reduce(withProperty, before);
}

/** A paragraph's properties with the changes of its mark settled. */
function settledMark(own: XmlElement, settlement: Settlement): XmlElement {
	const font = findChild(own, "w:rPr");
	if (font === undefined) return own;
	const left = markChanges(own).filter((record) => !settlement.settles(record));
	const record = findChild(font, "w:rPrChange");
	if (record === undefined || !settlement.settles(record)) return withMarkChanges(own, left);
	const settled = settledFont(font, settlement);
	const formatted =
		settled === undefined ? withoutProperties(own, "w:rPr") : withProperty(own, settled);
	return withMarkChanges(formatted, left);
}

function settledProperties(own: XmlElement, part: TextPart, settlement: Settlement): XmlElement {
	const record = findChild(own, "w:pPrChange");
	const isSettled =
		record !== undefined && settlement.settles(record) && (part.mark || isWhole(part));
	const formatted = isSettled ? settledFormatting(own, settlement) : own;
	return part.mark ? settledMark(formatted, settlement) : formatted;
}

function hasSettled(paragraph: XmlElement, settlement: Settlement): boolean {
	const own = propertiesIn(paragraph);
	const formats = [findChild(own, "w:pPrChange"), findChild(own, "w:rPr/w:rPrChange")];
	const records = [...markChanges(own), ...formats.flatMap((record) => record ?? [])];
	return records.some((record) => settlement.settles(record));
}

/** A paragraph with the changes in a part of it settled, itself where there are none. One whose mark goes still ends in it. */
function settledParagraph(
	paragraph: XmlElement,
	part: TextPart,
	settlement: Settlement,
): XmlElement {
	const own = propertiesIn(paragraph);
	const properties = hasSettled(paragraph, settlement)
		? settledProperties(own, part, settlement)
		: own;
	const content = settledContent(readInline(paragraph).spans, part, settlement);
	const before = contentOf(paragraph);
	const isSame = properties === own && content.every((each, at) => each === before[at]);
	if (isSame && content.length === before.length) return paragraph;
	return paragraphWith(paragraph.attributes, properties, content);
}

/** Puts the children of an element one after another, joining the paragraphs whose marks go to the next ones. */
class Row {
	readonly nodes: XmlNode[] = [];
	/** The last paragraph and its place, while its mark is gone and the next one is to join it. */
	private open: { readonly at: number; readonly paragraph: XmlElement } | undefined;

	paragraph(paragraph: XmlElement, isOpen: boolean): void {
		const { at, paragraph: before } = this.open ?? { at: this.nodes.length };
		const joined = before === undefined ? paragraph : joinedParagraph(before, paragraph, joinRuns);
		this.nodes[at] = joined;
		this.open = isOpen ? { at, paragraph: joined } : undefined;
	}

	other(node: XmlNode): void {
		if (typeof node !== "string" && !isKept(node)) this.close(node);
		this.nodes.push(node);
	}

	/** Ends what no paragraph joins. Before a table, a paragraph that nothing is left of goes with its mark. */
	private close(next: XmlElement): void {
		if (this.open === undefined) return;
		const { at, paragraph } = this.open;
		const endsSection = findChild(paragraph, "w:pPr/w:sectPr") !== undefined;
		const isEmpty = contentOf(paragraph).length === 0;
		if (next.name === "w:tbl" && isEmpty && !endsSection) this.nodes.splice(at, 1);
		this.open = undefined;
	}
}

/** An element with the changes settled in the paragraphs inside it, and in the texts inside those. */
function settledTree(parent: XmlElement, parts: Parts, settlement: Settlement): XmlElement {
	const row = new Row();
	for (const child of parent.children) {
		if (typeof child === "string") {
			row.other(child);
			continue;
		}
		const part = parts.get(child);
		const settled = part === undefined ? child : settledParagraph(child, part, settlement);
		const inside = settledTree(settled, parts, settlement);
		if (child.name === "w:p") {
			row.paragraph(inside, part !== undefined && losesMark(child, part, settlement));
		} else row.other(inside);
	}
	return withNodes(parent, row.nodes);
}

// Documents

/** The document with the headers kept of the sections whose ends go. */
function withHeadersKept(document: OpenDocument, settling: Settling): OpenDocument {
	const lost = settling.parts(document).filter((part) => {
		const { element, story } = part.paragraph;
		const endsSection = findChild(element, "w:pPr/w:sectPr") !== undefined;
		return story.where === null && endsSection && losesMark(element, part, settling);
	});
	return lost.reduce((kept, { paragraph: { number } }) => {
		const range = { in: null, paragraph: number, start: 0, to: number + 1, end: 0 };
		return keepShownHeaders(kept, range);
	}, document);
}

/** The document's package with tracked changes accepted or rejected, its own where there are none to settle. */
export function settleChanges(before: OpenDocument, settling: Settling): OfficePackage {
	const document = withHeadersKept(before, settling);
	const byPart = Map.groupBy(settling.parts(document), ({ paragraph }) => paragraph.story.part);
	return [...byPart].reduce((pack, [path, parts]) => {
		const root = readPart(pack, path);
		const settled = settledTree(root, byParagraph(parts), settling);
		return settled === root ? pack : withPart(pack, path, settled);
	}, document.pack);
}

// The selection

/** The outermost text that a text is in, itself unless it is a cell. */
function textAround(where: Where): Where {
	return isCell(where) ? textAround(where.in ?? null) : where;
}

/** Follows the paragraphs of a text as those whose marks go are joined. */
class Follower {
	/** The paragraph read last, by its number once the changes are settled, and how long it is by then. */
	private paragraph = 0;
	private length = 0;
	private isOpen = false;
	private readonly parts: Parts;
	private readonly settlement: Settlement;

	constructor(parts: Parts, settlement: Settlement) {
		this.parts = parts;
		this.settlement = settlement;
	}

	/** Where an offset of the next block is. */
	next(block: Block, offset: number): Spot {
		if (block.kind === "table") {
			if (this.isOpen && this.length === 0) this.paragraph -= 1;
			this.isOpen = false;
			return { paragraph: this.paragraph, offset: 0 };
		}
		const part = this.parts.get(block.element);
		const { spans } = readInline(block.element);
		const left = (upTo: number) =>
			part === undefined ? upTo : lengthLeft(spans, upTo, part, this.settlement);
		const start = this.isOpen ? this.length : 0;
		if (!this.isOpen) this.paragraph += 1;
		this.length = start + left(lengthOf(block));
		this.isOpen = part !== undefined && losesMark(block.element, part, this.settlement);
		return { paragraph: this.paragraph, offset: start + left(offset) };
	}
}

/** Where a spot of a text is once changes in it are settled. */
function settledSpot(
	story: Story,
	after: Story,
	spot: Spot,
	settling: Settling & { found: Parts },
) {
	const follower = new Follower(settling.found, settling);
	let settled: Spot = spot;
	for (const block of story.blocks) {
		settled = follower.next(block, spot.offset);
		if (block.kind === "paragraph" && block.number === spot.paragraph) break;
	}
	const paragraph = Math.min(Math.max(1, settled.paragraph), after.paragraphs.length);
	const block = after.paragraphs[paragraph - 1];
	return { paragraph, offset: Math.min(settled.offset, block === undefined ? 0 : lengthOf(block)) };
}

/** What is selected once changes are settled: what is left of the same, or the document's start where its text is gone. */
export function settledSelection(
	before: OpenDocument,
	after: OpenDocument,
	selected: Selection,
	settling: Settling,
): Selection {
	if (selected.kind !== "text") return carrySelection(before, after, selected);
	const around = textAround(selected.in);
	const start: PressPlace = { in: null, paragraph: 1, offset: 0 };
	if (!after.stories.some(({ where }) => sameWhere(where, around))) return cursorAt(start);
	const found = byParagraph(settling.parts(before));
	const texts = [storyAt(before, selected.in), storyAt(after, selected.in)] as const;
	const carried = (spot: Spot) => settledSpot(...texts, spot, { ...settling, found });
	const { in: where, anchor, head } = selected;
	return { kind: "text", in: where, anchor: carried(anchor), head: carried(head) };
}
