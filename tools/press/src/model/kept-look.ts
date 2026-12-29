import { changeProperties, changeWithin } from "./change-paragraphs.ts";
import { differingProperties, PLAIN } from "./differing-properties.ts";
import { readInline } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { readPart, withPart } from "./package.ts";
import { type Properties, propertiesOf, withProperty } from "./properties.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

type ElementChanges = Map<XmlElement, (element: XmlElement) => XmlElement>;

/** A paragraph with the document whose styles and theme give it its look. */
interface PlacedParagraph {
	readonly document: OpenDocument;
	readonly block: ParagraphBlock;
}

function ownProperties({ element: paragraph }: ParagraphBlock): Properties {
	return propertiesOf(findChild(paragraph, "w:pPr"));
}

/** The runs of a paragraph that show something, in order. */
function runsOf({ element: paragraph }: ParagraphBlock): XmlElement[] {
	const runs = readInline(paragraph).pieces.flatMap(({ run }) => (run === undefined ? [] : [run]));
	return [...new Set(runs)];
}

function paragraphOf({ document: { looks }, block }: PlacedParagraph) {
	return { properties: looks.propertiesIn(block, ownProperties(block)), theme: looks.theme };
}

function textOf({ document: { looks }, block }: PlacedParagraph, own: Properties) {
	const style = looks.paragraph(block).styleId;
	const properties = looks.styles.text(own, { table: block.story.tableStyle, style });
	return { properties, theme: looks.theme };
}

/** Gives a run its look in another document. */
function runKept(run: XmlElement, differing: readonly XmlElement[]): XmlElement {
	const own = differing.reduce(withProperty, findChild(run, "w:rPr") ?? element("w:rPr"));
	const content = childElements(run).filter(({ name }) => name !== "w:rPr");
	return withChildren(run, own.children.length === 0 ? content : [own, ...content]);
}

/** What makes a paragraph and its text look as they did in the document they come from. */
function changesOf(from: PlacedParagraph, to: PlacedParagraph): ElementChanges {
	const changes: ElementChanges = new Map();
	const sources = runsOf(from.block);
	for (const [at, run] of runsOf(to.block).entries()) {
		const [before, now] = [sources[at], run].map((each) => propertiesOf(findChild(each, "w:rPr")));
		if (before === undefined || now === undefined) continue;
		const differing = differingProperties(textOf(from, before), textOf(to, now), PLAIN.text);
		if (differing.length > 0) changes.set(run, (each) => runKept(each, differing));
	}
	const differing = differingProperties(paragraphOf(from), paragraphOf(to), PLAIN.paragraph);
	changes.set(to.block.element, (paragraph) =>
		changeProperties(paragraph, (own) => differing.reduce(withProperty, own)),
	);
	return changes;
}

/** A document whose body holds elements alone. */
function documentOf({ pack, main }: OpenDocument, elements: readonly XmlElement[]): OpenDocument {
	const root = readPart(pack, main);
	const children = childElements(root).map((each) =>
		each.name === "w:body" ? withChildren(each, elements) : each,
	);
	return openDocument(withPart(pack, main, withChildren(root, children)));
}

/** Blocks brought from another document, with formatting of their own wherever the styles and the theme of this one would give them another look. */
export function withLookKept(
	origin: OpenDocument,
	target: OpenDocument,
	elements: readonly XmlElement[],
): XmlElement[] {
	const placed = documentOf(target, elements);
	const sources = paragraphsWithin(origin.body);
	const changes = paragraphsWithin(placed.body).flatMap((block, at) => {
		const source = sources[at];
		if (source === undefined) return [];
		const from = { document: origin, block: source };
		return [...changesOf(from, { document: placed, block })];
	});
	return elements.map((each) => changeWithin(each, new Map(changes)));
}
