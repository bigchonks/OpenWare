import { ensurePart } from "./ensure-part.ts";
import { freeId } from "./ensure-style.ts";
import type { OpenDocument } from "./open-document.ts";
import { findPart, type OfficePackage, readPart, relatedPart } from "./package.ts";
import { readStyles, type StyleSheet } from "./styles.ts";
import { childrenNamed, type XmlElement } from "./xml.ts";

/** The elements that name a style in what a document holds, and in a style itself. */
const NAMES = new Set(["w:pStyle", "w:rStyle", "w:tblStyle"]);
const RELATED = new Set(["w:basedOn", "w:next", "w:link"]);

function withValue(element: XmlElement, value: string): XmlElement {
	return { ...element, attributes: { ...element.attributes, "w:val": value } };
}

/** Finds the styles that what comes from another document has in this one, and brings those that it lacks. */
export class StyleBringer {
	/** The styles brought so far, a w:style each. */
	readonly added: XmlElement[] = [];
	private readonly styles: readonly XmlElement[];
	private readonly own: StyleSheet;
	private readonly others: StyleSheet;
	private readonly written: ReadonlyMap<string, XmlElement>;
	private readonly ids = new Map<string, string>();

	constructor(pack: OfficePackage, main: string, origin: OpenDocument) {
		const holder = ensurePart(pack, main, "styles");
		const root = readPart(holder.pack, holder.path);
		const path = relatedPart(origin.pack, origin.main, "styles");
		const other = path === undefined ? undefined : findPart(origin.pack, path);
		this.styles = childrenNamed(root, "w:style");
		this.own = readStyles(root);
		this.others = origin.looks.styles;
		this.written = new Map(
			childrenNamed(other, "w:style").map((style) => [style.attributes["w:styleId"] ?? "", style]),
		);
	}

	/** An element that names a style, naming it as this document does. Any other stays as it is. */
	named(element: XmlElement): XmlElement {
		if (!NAMES.has(element.name)) return element;
		return withValue(element, this.idOf(element.attributes["w:val"] ?? ""));
	}

	/** Whether a style of the other document was brought from there. */
	isBrought(id: string): boolean {
		const own = this.ids.get(id);
		return this.added.some((style) => style.attributes["w:styleId"] === own);
	}

	/** The id that a style of the other document has in this one, the style with the same name serving for it. */
	private idOf(id: string): string {
		const known = this.ids.get(id);
		if (known !== undefined) return known;
		const name = this.others.nameOf(id);
		const same = this.own.nameOf(id) === name ? id : this.own.idNamed(name ?? "");
		const style = this.written.get(id);
		if (name === undefined || style === undefined || same !== undefined) {
			this.ids.set(id, same ?? id);
			return same ?? id;
		}
		return this.bring(style, id, name);
	}

	private bring(style: XmlElement, id: string, name: string): string {
		const added = freeId([...this.styles, ...this.added], name);
		// Styles may name one another in a circle, so this one is known before those that it names.
		this.ids.set(id, added);
		const at = this.added.push(style) - 1;
		const { "w:default": _, ...attributes } = style.attributes;
		this.added[at] = { ...style, attributes: { ...attributes, "w:styleId": added } };
		const children = style.children.map((child) => {
			if (typeof child === "string" || !RELATED.has(child.name)) return child;
			return withValue(child, this.idOf(child.attributes["w:val"] ?? ""));
		});
		this.added[at] = { ...style, attributes: { ...attributes, "w:styleId": added }, children };
		return added;
	}
}
