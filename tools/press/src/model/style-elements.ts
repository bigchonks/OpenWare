import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import type { StyleFormat } from "./own-format.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { layered, propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import { basesOf } from "./style-bases.ts";
import { readStyles } from "./styles.ts";
import { childrenNamed, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** A document as far as its styles are changed. */
type StyledPackage = Pick<OpenDocument, "pack" | "main">;

/** What a change makes of a style, undefined for one that goes. */
type StyleChange = (style: XmlElement) => XmlElement | undefined;

/** The document's package with each of its styles, a w:style, changed. */
export function changeStyles({ pack, main }: StyledPackage, change: StyleChange): OfficePackage {
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const root = readPart(holder, path);
	const children = root.children.flatMap((child) => {
		if (typeof child === "string" || child.name !== "w:style") return [child];
		return change(child) ?? [];
	});
	return withPart(holder, path, withChildren(root, children));
}

/** The document's package with the style with an id changed. */
export function changeStyle(
	document: StyledPackage,
	id: string,
	change: (style: XmlElement) => XmlElement,
): OfficePackage {
	return changeStyles(document, (style) =>
		style.attributes["w:styleId"] === id ? change(style) : style,
	);
}

/** The document's package with styles after those it has. */
export function addStyles(
	{ pack, main }: StyledPackage,
	added: readonly XmlElement[],
): OfficePackage {
	if (added.length === 0) return pack;
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const root = readPart(holder, path);
	return withPart(holder, path, withChildren(root, [...root.children, ...added]));
}

/** The styles of a document, a w:style each. */
export function styleElements({ pack, main }: StyledPackage): XmlElement[] {
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	return childrenNamed(readPart(holder, path), "w:style");
}

/** A style with an element that holds one value, or without it where that is undefined. */
export function withStyleValue(
	style: XmlElement,
	name: string,
	value: string | undefined,
): XmlElement {
	if (value === undefined) return withoutProperties(style, name);
	return withProperty(style, element(name, { "w:val": value }));
}

/** A style with an element that switches something on, or without it. */
export function withStyleSwitch(style: XmlElement, name: string, on: boolean): XmlElement {
	return on ? withProperty(style, element(name)) : withoutProperties(style, name);
}

/** What a style sets of paragraphs and of text. */
export function formatOf(style: XmlElement | undefined): StyleFormat {
	return {
		paragraph: findChild(style, "w:pPr") ?? element("w:pPr"),
		text: findChild(style, "w:rPr") ?? element("w:rPr"),
	};
}

function withHolder(style: XmlElement, holder: XmlElement): XmlElement {
	const isEmpty = holder.children.length === 0;
	return isEmpty ? withoutProperties(style, holder.name) : withProperty(style, holder);
}

/** A style that sets other formatting. */
export function withFormat(style: XmlElement, { paragraph, text }: StyleFormat): XmlElement {
	return withHolder(withHolder(style, paragraph), text);
}

/**
 * The document's package with the character styles that go with a style and with those based on it
 * looking as they do. What all paragraphs have from the default style is not among that.
 */
export function withTwinsLike(document: StyledPackage, id: string): OfficePackage {
	return withAllTwinsLike(document, new Set([id]));
}

/** The document's package with the character styles that go with some styles, by their ids, and with those based on them, looking as they do. */
export function withAllTwinsLike(document: StyledPackage, ids: ReadonlySet<string>): OfficePackage {
	const { pack, path } = ensurePart(document.pack, document.main, "styles");
	const { entries, paragraphDefault } = readStyles(readPart(pack, path));
	const changed = new Set([...ids].filter((id) => id !== paragraphDefault));
	if (changed.size === 0) return pack;
	const written = new Map(
		styleElements({ ...document, pack }).map((style) => [style.attributes["w:styleId"], style]),
	);
	const textOf = (each: string) => propertiesOf(findChild(written.get(each), "w:rPr"));
	const looks = new Map<string | undefined, XmlElement>();
	for (const entry of entries) {
		const bases = [...basesOf(entries, entry.id)];
		const isBasedOnOne = bases.some((each) => changed.has(each));
		if (entry.type !== "paragraph" || entry.link === undefined || !isBasedOnOne) continue;
		const layers = bases.filter((each) => each !== paragraphDefault).reverse();
		const together = layered(...layers.map(textOf)).values();
		looks.set(entry.link, [...together].reduce(withProperty, element("w:rPr")));
	}
	return changeStyles({ ...document, pack }, (style) => {
		const text = looks.get(style.attributes["w:styleId"]);
		const isTwin = text !== undefined && style.attributes["w:type"] === "character";
		return isTwin ? withHolder(style, text) : style;
	});
}
