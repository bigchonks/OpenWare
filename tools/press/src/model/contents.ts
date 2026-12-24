import { type DocumentField, fieldsIn } from "./fields.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt } from "./places.ts";
import { remembered } from "./remembered.ts";
import { cursorPlace, type Selection } from "./selection.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** What files call the kind of content control that a table of contents is in. */
export const CONTENTS_GALLERY = "Table of Contents";

/** A table of contents: a content control with its heading and entries, or a field of entries alone. */
export interface ContentsTable {
	/** The w:sdt that holds it, or undefined for a field in no control. */
	readonly control: XmlElement | undefined;
	/** Its paragraphs, one at least. */
	readonly paragraphs: readonly ParagraphBlock[];
	/** The field whose result its entries are, or undefined for one typed by hand. */
	readonly field: DocumentField | undefined;
}

function isContentsControl(holder: XmlElement): boolean {
	const gallery = findChild(holder, "w:sdtPr/w:docPartObj/w:docPartGallery");
	return holder.name === "w:sdt" && gallery?.attributes["w:val"] === CONTENTS_GALLERY;
}

/** Whether a field lists the document's headings. One with \a or \c lists its captions. */
function isContentsField({ code }: DocumentField): boolean {
	return /^TOC\b/i.test(code) && !/\\[ac]\b/i.test(code);
}

/** The elements that pass a test in one that holds blocks, without those in others that pass and in paragraphs. */
function blocksPassing(parent: XmlElement, test: (element: XmlElement) => boolean): XmlElement[] {
	return childElements(parent).flatMap((child) => {
		if (test(child)) return [child];
		return child.name === "w:p" ? [] : blocksPassing(child, test);
	});
}

function controlsIn({ stories }: OpenDocument): XmlElement[] {
	const holders = new Set(stories.flatMap(({ trail }) => trail.at(-1) ?? []));
	return [...holders].flatMap((holder) => blocksPassing(holder, isContentsControl));
}

/** The paragraphs of a control that are of one text with its first. */
function paragraphsOf(
	control: XmlElement,
	blocks: ReadonlyMap<XmlElement, ParagraphBlock>,
): ParagraphBlock[] {
	const inside = blocksPassing(control, ({ name }) => name === "w:p");
	const paragraphs = inside.flatMap((each) => blocks.get(each) ?? []);
	return paragraphs.filter(({ story }) => story === paragraphs[0]?.story);
}

function readTables(document: OpenDocument): ContentsTable[] {
	const controls = controlsIn(document);
	const fields = fieldsIn(document).filter(isContentsField);
	if (controls.length === 0 && fields.length === 0) return [];
	const all = document.stories.flatMap(paragraphsWithin);
	const blocks = new Map(all.map((block) => [block.element, block]));
	const controlled = controls.flatMap((control): ContentsTable[] => {
		const paragraphs = paragraphsOf(control, blocks);
		const inside = new Set(paragraphs.map(({ element }) => element));
		const field = fields.find(({ paragraph }) => inside.has(paragraph.element));
		return paragraphs.length === 0 ? [] : [{ control, paragraphs, field }];
	});
	const taken = new Set(controlled.map(({ field }) => field));
	const bare = fields
		.filter((field) => !taken.has(field))
		.map((field): ContentsTable => {
			const { story, number } = field.paragraph;
			const paragraphs = story.paragraphs.slice(number - 1, field.to.number);
			return { control: undefined, paragraphs, field };
		});
	const places = new Map(all.map(({ element }, at) => [element, at]));
	const placeOf = ({ paragraphs: [first] }: ContentsTable) =>
		(first && places.get(first.element)) ?? 0;
	return [...controlled, ...bare].sort((one, other) => placeOf(one) - placeOf(other));
}

/** The tables of contents of a document in the order of its texts. */
export const contentsTables: (document: OpenDocument) => readonly ContentsTable[] =
	remembered(readTables);

/** The table of contents that the cursor is in. */
export function contentsAt(document: OpenDocument, selected: Selection): ContentsTable | undefined {
	const all = contentsTables(document);
	const cursor = cursorPlace(selected);
	if (all.length === 0 || cursor === undefined) return undefined;
	const { element } = paragraphAt(document, cursor);
	return all.find(({ paragraphs }) => paragraphs.some((each) => each.element === element));
}
