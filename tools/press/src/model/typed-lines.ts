import { readElements } from "./inline.ts";
import type { ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import {
	markChanges,
	NO_PROPERTIES,
	paragraphWith,
	propertiesIn,
	withMarkChanges,
	withSectionOf,
} from "./paragraph-parts.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import type { Spot } from "./selection.ts";
import type { Block, ParagraphBlock } from "./stories.ts";
import { element, type XmlElement } from "./xml.ts";

/** A stretch of a text, from an offset of its first block to one of its last, both of them paragraphs. */
export interface TextStretch {
	readonly blocks: readonly Block[];
	readonly start: number;
	readonly end: number;
}

/** What typing in place of a stretch makes of it. */
export interface Typed {
	/** What takes the place of each of its blocks. */
	readonly replaced: readonly (readonly XmlElement[])[];
	/** Where the cursor goes, the paragraph counted from the stretch's first one, which is 0. */
	readonly caret: Spot;
}

/** What is left of the first and the last paragraph of a stretch without the text in it. */
export interface Ends {
	readonly first: ParagraphBlock;
	readonly last: ParagraphBlock;
	/** What stands before the stretch in the first one, and after it in the last one. */
	readonly before: readonly XmlElement[];
	readonly after: readonly XmlElement[];
}

/** The properties of the paragraph that Enter at the end of one starts. */
function followingProperties(properties: XmlElement, data: ParagraphData, document: OpenDocument) {
	const { styles } = document.looks;
	const next = styles.nextOf(data.styleId);
	if (next === data.styleId) return withoutProperties(properties, "w:pageBreakBefore");
	if (next === undefined || next === styles.paragraphDefault) return NO_PROPERTIES;
	return element("w:pPr", {}, [element("w:pStyle", { "w:val": next })]);
}

/** A paragraph's properties with a mark formatted as the text before it, so that typing goes on in that. */
function withMarkOf(properties: XmlElement, text: XmlElement | undefined): XmlElement {
	return text === undefined
		? withoutProperties(properties, "w:rPr")
		: withProperty(properties, text);
}

/** The paragraphs that lines, two at least and each its runs, make between the ends of a stretch. The mark of the last end stays the last one's. */
export function paragraphsOfLines(
	document: OpenDocument,
	{ first, last, before, after }: Ends,
	lines: readonly (readonly XmlElement[])[],
	runProperties: XmlElement | undefined,
): XmlElement[] {
	const own = withMarkChanges(propertiesIn(first.element), []);
	const ending = propertiesIn(last.element);
	const isAtEnd = readElements(after).text === "";
	const plain = withoutProperties(own, "w:sectPr", "w:pageBreakBefore");
	const data = document.looks.paragraph(first);
	const following = isAtEnd
		? followingProperties(withMarkOf(plain, runProperties), data, document)
		: plain;
	const middle = lines.slice(1, -1).map((line) => paragraphWith({}, { ...following }, line));
	const lastOne = withMarkChanges(withSectionOf(following, ending), markChanges(ending));
	return [
		paragraphWith(first.element.attributes, withoutProperties(own, "w:sectPr"), [
			...before,
			...(lines[0] ?? []),
		]),
		...middle,
		paragraphWith({}, lastOne, [...(lines.at(-1) ?? []), ...after]),
	];
}
