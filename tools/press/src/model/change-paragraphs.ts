import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import type { Story } from "./stories.ts";
import {
	childElements,
	element,
	findChild,
	withChildren,
	type XmlElement,
	type XmlNode,
} from "./xml.ts";

/** What a command makes of a paragraph. */
export type ParagraphChange = (paragraph: XmlElement) => XmlElement;

/** What a command puts in the place of a paragraph: another one, several or none. */
type ParagraphReplacement = (paragraph: XmlElement) => XmlElement | readonly XmlElement[];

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

/** An element of a package that changes, and the text whose part holds it. */
interface Changed {
	readonly element: XmlElement;
	readonly story: Pick<Story, "part">;
}

/**
 * An element with other children, or itself where they are its own. An alternative whose content
 * changes loses its fallback, which shows it as it was.
 */
export function withNodes(parent: XmlElement, children: readonly XmlNode[]): XmlElement {
	const isSame =
		children.length === parent.children.length &&
		children.every((child, at) => child === parent.children[at]);
	if (isSame) return parent;
	return withChildren(
		parent,
		children.filter((child) => typeof child === "string" || child.name !== "mc:Fallback"),
	);
}

/** What stands in the place of an element once some of those inside it are changed, the innermost first, and then itself. */
function rewritten(
	parent: XmlElement,
	changes: ReadonlyMap<XmlElement, ParagraphReplacement>,
): XmlElement[] {
	const children = parent.children.flatMap<XmlNode>((child) =>
		typeof child === "string" ? [child] : rewritten(child, changes),
	);
	const inside = withNodes(parent, children);
	return [changes.get(parent)?.(inside) ?? inside].flat();
}

/** The document's package with some of its paragraphs or cells changed, whichever texts they are in. */
export function changeParagraphs(
	{ pack }: Pick<OpenDocument, "pack">,
	changes: ReadonlyMap<Changed, ParagraphReplacement>,
): OfficePackage {
	const byPart = Map.groupBy(changes, ([{ story }]) => story.part);
	return [...byPart].reduce((changed, [part, each]) => {
		const inPart = new Map(each.map(([{ element }, change]) => [element, change]));
		const before = readPart(changed, part);
		const [after = before] = rewritten(before, inPart);
		return withPart(changed, part, after);
	}, pack);
}
