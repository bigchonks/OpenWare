import { changeWithin } from "./change-paragraphs.ts";
import { contentOf, OBJECT, type Piece, readInline } from "./inline.ts";
import type { LookedPiece } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphWith, withMarkChanges } from "./paragraph-parts.ts";
import { propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import type { TextLook } from "./text-look.ts";
import { switchElement } from "./text-properties.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What sets a part of a text off from the rest of it, and the property that does. */
const EMPHASES = {
	bold: { has: (look: TextLook) => look.bold, property: switchElement("w:b", true) },
	italic: { has: (look: TextLook) => look.italic, property: switchElement("w:i", true) },
	underline: {
		has: (look: TextLook) => look.underline !== "none",
		property: element("w:u", { "w:val": "single" }),
	},
} as const;

type Emphasis = keyof typeof EMPHASES;

const EMPHASIS_NAMES = Object.keys(EMPHASES) as readonly Emphasis[];

/** Text that is copied, with how its formatting sets it off from its paragraph. */
interface CopiedText {
	readonly run: XmlElement;
	readonly emphases: readonly Emphasis[];
}

/** Whether a piece is text of its own, as neither a link nor an object is. */
function isPlainText({ inLink, text }: Piece): boolean {
	return !inLink && text !== OBJECT;
}

function emphasesOf(own: TextLook, around: TextLook): Emphasis[] {
	return EMPHASIS_NAMES.filter((name) => EMPHASES[name].has(own) && !EMPHASES[name].has(around));
}

function textsOf({ looks }: OpenDocument, block: ParagraphBlock): CopiedText[] {
	const around = looks.textIn(block, propertiesOf(undefined));
	return looks
		.paragraph(block)
		.pieces.filter(isPlainText)
		.flatMap(({ run, look }: LookedPiece) =>
			run === undefined ? [] : [{ run, emphases: emphasesOf(look, around) }],
		);
}

/** A run with other properties, or with none. */
function runWith(run: XmlElement, properties: XmlElement): XmlElement {
	const content = childElements(run).filter(({ name }) => name !== "w:rPr");
	return withChildren(run, properties.children.length === 0 ? content : [properties, ...content]);
}

/** Copied blocks whose text has no formatting left but the bold, italic and underline that only a part of it has. */
export function withEmphasisAlone(
	origin: OpenDocument,
	blocks: readonly XmlElement[],
): XmlElement[] {
	const texts = paragraphsWithin(origin.body).flatMap((block) => textsOf(origin, block));
	const partial = EMPHASIS_NAMES.filter(
		(name) => !texts.every(({ emphases }) => emphases.includes(name)),
	);
	const changes = texts.map(({ run, emphases }) => {
		const kept = partial.filter((name) => emphases.includes(name));
		const own = kept.map((name) => EMPHASES[name].property).reduce(withProperty, element("w:rPr"));
		return [run, (each: XmlElement) => runWith(each, own)] as const;
	});
	return blocks.map((block) => changeWithin(block, new Map(changes)));
}

/** Whether each copied block is a paragraph of plain text, and no heading, list item or table. */
export function plainBlocks({ body, looks }: OpenDocument): boolean[] {
	return body.blocks.map((block) => {
		if (block.kind === "table") return false;
		const { look, list } = looks.paragraph(block);
		return look.outline === null && list === undefined;
	});
}

/** The formatting that text pasted at a place takes. */
export interface LookAround {
	/** The properties of the paragraph there. */
	readonly paragraph: XmlElement;
	/** Those of text typed there. */
	readonly text: XmlElement | undefined;
}

/** A paragraph in the formatting of the place that it goes to, its emphasis kept. */
export function mergedParagraph(paragraph: XmlElement, around: LookAround): XmlElement {
	const { pieces } = readInline(paragraph);
	const changes = pieces.filter(isPlainText).flatMap(({ run }) => {
		if (run === undefined) return [];
		const emphasis = childElements(findChild(run, "w:rPr"));
		const own = emphasis.reduce(withProperty, around.text ?? element("w:rPr"));
		return [[run, (each: XmlElement) => runWith(each, own)] as const];
	});
	const own = withMarkChanges(withoutProperties(around.paragraph, "w:sectPr", "w:pPrChange"), []);
	const { attributes } = paragraph;
	return paragraphWith(attributes, own, contentOf(changeWithin(paragraph, new Map(changes))));
}
