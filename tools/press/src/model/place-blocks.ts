import type { PressPlace } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import { splitSpans } from "./edit-inline.ts";
import { contentOf, readElements, readInline } from "./inline.ts";
import { insertedAt } from "./insert-runs.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import {
	markChanges,
	paragraphWith,
	propertiesIn,
	withMarkChanges,
	withSectionOf,
} from "./paragraph-parts.ts";
import { paragraphAt } from "./places.ts";
import { withoutProperties } from "./properties.ts";
import { rebuilt } from "./rebuilt.ts";
import type { ParagraphBlock } from "./stories.ts";
import { asInserted, changeElement } from "./tracked-inline.ts";
import { insertedParagraphs } from "./tracked-text.ts";
import { currentStamp } from "./tracking.ts";
import { element, type XmlElement } from "./xml.ts";

/** Paragraphs and tables to put into a text. */
interface PlacedBlocks {
	readonly blocks: readonly XmlElement[];
	/** Whether what comes after them starts a paragraph, rather than go on in the last of theirs. */
	readonly endsInMark: boolean;
}

/** The document's package with blocks in it, and the places that they start and end at. */
export interface Placed {
	readonly pack: OfficePackage;
	readonly start: PressPlace;
	readonly end: PressPlace;
}

function lengthIn(content: readonly XmlElement[]): number {
	return readElements(content).text.length;
}

/** Puts elements into a paragraph, as insertions while changes are tracked. */
function placeInline(
	document: OpenDocument,
	place: PressPlace,
	added: readonly XmlElement[],
): Placed {
	const change = new Map([[paragraphAt(document, place), insertedAt(place.offset, added)]]);
	const end = { ...place, offset: place.offset + lengthIn(added) };
	return { pack: changeParagraphs(document, change), start: place, end };
}

/** What stands before and after an offset of a paragraph. At its start all that it holds is after it. */
function halvesOf({ element: paragraph }: ParagraphBlock, offset: number) {
	if (offset === 0) return { before: [], after: contentOf(paragraph) };
	const [before, after] = splitSpans(readInline(paragraph).spans, offset);
	return { before, after };
}

/** The paragraph that is parted, up to the place, with the content of a first block after it. */
function headParagraph(
	{ element: paragraph }: ParagraphBlock,
	before: readonly XmlElement[],
	first: XmlElement | undefined,
): XmlElement {
	const stamp = currentStamp();
	const own = withoutProperties(propertiesIn(paragraph), "w:sectPr");
	const marked = withMarkChanges(own, stamp === undefined ? [] : [changeElement("w:ins", stamp)]);
	const added = first === undefined ? [] : asInserted(contentOf(first));
	return paragraphWith(paragraph.attributes, marked, [...before, ...added]);
}

/** The paragraph that is parted, from the place on, with the content of a last block that has no mark before it. It is formatted as that block where nothing else is in it. */
function tailParagraph(
	{ element: paragraph }: ParagraphBlock,
	after: readonly XmlElement[],
	last: XmlElement | undefined,
): XmlElement {
	const own = propertiesIn(paragraph);
	if (last === undefined) return paragraphWith({}, own, after);
	const isAlone = lengthIn(after) === 0;
	const taken = withMarkChanges(withSectionOf(propertiesIn(last), own), markChanges(own));
	const content = [...asInserted(contentOf(last)), ...after];
	return paragraphWith({}, isAlone ? taken : own, content);
}

function isTable(block: XmlElement | undefined): boolean {
	return block?.name === "w:tbl";
}

/** Blocks with an empty paragraph between a table and one right before the first of them, as the two would be one. */
function apartFrom({ element: own, story }: ParagraphBlock, blocks: readonly XmlElement[]) {
	const at = story.blocks.findIndex((block) => block.element === own);
	const isBeside = isTable(blocks[0]) && story.blocks[at - 1]?.kind === "table";
	return isBeside ? [element("w:p"), ...blocks] : blocks;
}

/** The blocks without the ends of sections, which only the body has. */
function withoutSections(blocks: readonly XmlElement[]): XmlElement[] {
	return blocks.map((block) => {
		if (block.name !== "w:p") return block;
		const own = withoutProperties(propertiesIn(block), "w:sectPr");
		return paragraphWith(block.attributes, own, contentOf(block));
	});
}

/** A block as an insertion while changes are tracked: a paragraph with its mark, and of a table the text in its cells. */
function insertedBlock(block: XmlElement): XmlElement {
	if (currentStamp() === undefined) return block;
	if (block.name === "w:p") return insertedParagraphs([block])[0] ?? block;
	const [inserted = block] = rebuilt([block], (each) => {
		if (each.name !== "w:p") return each;
		return paragraphWith(each.attributes, propertiesIn(each), asInserted(contentOf(each)));
	});
	return inserted;
}

/** Puts blocks into a text at a place, parting the paragraph there. Text without a mark goes on in that paragraph. */
export function placeBlocks(
	document: OpenDocument,
	place: PressPlace,
	{ blocks: given, endsInMark }: PlacedBlocks,
): Placed {
	const block = paragraphAt(document, place);
	const blocks = place.in === null ? [...given] : withoutSections(given);
	const [first, ...others] = blocks;
	const goesOn = !endsInMark && !isTable(blocks.at(-1));
	if (goesOn && first !== undefined && others.length === 0) {
		return placeInline(document, place, contentOf(first));
	}
	const last = goesOn ? blocks.pop() : undefined;
	const { before, after } = halvesOf(block, place.offset);
	const isParted = place.offset > 0;
	const joining = isParted && !isTable(first) ? blocks.shift() : undefined;
	const inserted = blocks.map(insertedBlock);
	const placed = isParted
		? [headParagraph(block, before, joining), ...inserted]
		: apartFrom(block, inserted);
	const change = new Map([[block, () => [...placed, tailParagraph(block, after, last)]]]);
	const paragraph = place.paragraph + placed.filter((each) => !isTable(each)).length;
	const offset = last === undefined ? 0 : lengthIn(contentOf(last));
	return {
		pack: changeParagraphs(document, change),
		start: place,
		end: { in: place.in, paragraph, offset },
	};
}
