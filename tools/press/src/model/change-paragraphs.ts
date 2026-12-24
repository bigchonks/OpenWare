import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { ParagraphBlock } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What a command makes of a paragraph. */
export type ParagraphChange = (paragraph: XmlElement) => XmlElement;

/** A paragraph with its own properties, a w:pPr, changed, or a cell with its w:tcPr. */
export function changeProperties(
	holder: XmlElement,
	change: (own: XmlElement) => XmlElement,
	name: "w:pPr" | "w:tcPr" = "w:pPr",
): XmlElement {
	const own = change(findChild(holder, name) ?? element(name));
	const content = childElements(holder).filter((each) => each.name !== name);
	return withChildren(holder, own.children.length === 0 ? content : [own, ...content]);
}

/**
 * An element with some of those inside it changed, the innermost first. An alternative whose
 * content changes loses its fallback, which shows it as it was.
 */
function rewritten(
	parent: XmlElement,
	changes: ReadonlyMap<XmlElement, ParagraphChange>,
): XmlElement {
	const children = parent.children.map((child) =>
		typeof child === "string" ? child : rewritten(child, changes),
	);
	const isSame = children.every((child, at) => child === parent.children[at]);
	const kept = children.filter(
		(child) => typeof child === "string" || child.name !== "mc:Fallback",
	);
	const inside = isSame ? parent : withChildren(parent, kept);
	return changes.get(parent)?.(inside) ?? inside;
}

/** The document's package with some of its paragraphs or cells changed, whichever texts they are in. */
export function changeParagraphs(
	{ pack }: OpenDocument,
	changes: ReadonlyMap<Pick<ParagraphBlock, "element" | "story">, ParagraphChange>,
): OfficePackage {
	const byPart = Map.groupBy(changes, ([{ story }]) => story.part);
	return [...byPart].reduce((changed, [part, each]) => {
		const inPart = new Map(each.map(([{ element }, change]) => [element, change]));
		return withPart(changed, part, rewritten(readPart(changed, part), inPart));
	}, pack);
}
