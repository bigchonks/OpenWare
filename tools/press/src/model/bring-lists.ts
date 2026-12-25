import { type Brought, bringRelations } from "./bring-relations.ts";
import type { StyleBringer } from "./bring-styles.ts";
import { ensurePart } from "./ensure-part.ts";
import { freeListId, withListElement } from "./new-list.ts";
import type { OpenDocument } from "./open-document.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { withoutProperties } from "./properties.ts";
import { rebuilt } from "./rebuilt.ts";
import { childrenNamed, findChild, type XmlElement } from "./xml.ts";

/** What tells a list from others and what ties it to a style, which a copy of it has not. */
const OWN = ["w:nsid", "w:tmpl", "w:styleLink"];

const ABSTRACT = { name: "w:abstractNum", attribute: "w:abstractNumId", from: 0 };
const LIST = { name: "w:num", attribute: "w:numId", from: 1 };
const BULLET = { name: "w:numPicBullet", attribute: "w:numPicBulletId", from: 0 };

type Kind = typeof ABSTRACT;

/** A list, a w:num, and the w:abstractNum that describes it. */
interface WrittenList {
	readonly list: XmlElement;
	readonly described: XmlElement;
}

function writtenValue(element: XmlElement | undefined): string {
	return element?.attributes["w:val"] ?? "";
}

function withAttribute(element: XmlElement, name: string, value: string | number): XmlElement {
	return { ...element, attributes: { ...element.attributes, [name]: String(value) } };
}

function elementWith(root: XmlElement | undefined, { name, attribute }: Kind, id: string) {
	return childrenNamed(root, name).find((each) => each.attributes[attribute] === id);
}

function listIn(root: XmlElement | undefined, id: string): WrittenList | undefined {
	const list = elementWith(root, LIST, id);
	const described = elementWith(root, ABSTRACT, writtenValue(findChild(list, "w:abstractNumId")));
	return list === undefined || described === undefined ? undefined : { list, described };
}

/** Finds the lists that what comes from another document is in, and brings those that this one lacks. */
class ListBringer {
	pack: OfficePackage;
	private readonly path: string;
	private readonly origin: OpenDocument;
	private readonly other: string;
	private readonly styles: StyleBringer;
	private readonly ids = new Map<string, string>();
	private readonly bullets = new Map<string, string>();

	constructor(
		{ pack, path }: ReturnType<typeof ensurePart>,
		origin: OpenDocument,
		other: string,
		styles: StyleBringer,
	) {
		this.pack = pack;
		this.path = path;
		this.origin = origin;
		this.other = other;
		this.styles = styles;
	}

	idOf(id: string): string {
		const known = this.ids.get(id);
		if (known !== undefined) return known;
		const written = listIn(findPart(this.origin.pack, this.other), id);
		const found = written === undefined || this.has(written, id) ? id : this.add(written);
		this.ids.set(id, found);
		return found;
	}

	/** Whether this document has the same list by the same id, which copied items then go on with. */
	private has(written: WrittenList, id: string): boolean {
		const own = listIn(readPart(this.pack, this.path), id);
		return own !== undefined && JSON.stringify(own) === JSON.stringify(written);
	}

	private add({ list, described }: WrittenList): string {
		const abstract = this.put(ABSTRACT, withoutProperties(this.levels(described), ...OWN));
		const [copy = list] = [this.levels(list)].map((own) => ({
			...own,
			children: own.children.map((child) =>
				typeof child !== "string" && child.name === "w:abstractNumId"
					? withAttribute(child, "w:val", abstract)
					: child,
			),
		}));
		return this.put(LIST, copy);
	}

	/** Puts an element among those of its kind by an id of its own, and returns that. */
	private put(kind: Kind, element: XmlElement): string {
		const root = readPart(this.pack, this.path);
		const id = freeListId(root, kind);
		const added = withAttribute(element, kind.attribute, id);
		this.pack = withPart(this.pack, this.path, withListElement(root, added));
		return String(id);
	}

	/** The levels of a list with the bullets of this document, and with the styles that came with it alone: the others have lists here already. */
	private levels(holder: XmlElement): XmlElement {
		const [levels = holder] = rebuilt([holder], (each) => {
			if (each.name === "w:pStyle") {
				return this.styles.isBrought(writtenValue(each)) ? this.styles.named(each) : [];
			}
			if (each.name !== "w:lvlPicBulletId") return each;
			const bullet = this.bulletOf(writtenValue(each));
			return bullet === undefined ? [] : withAttribute(each, "w:val", bullet);
		});
		return levels;
	}

	/** The id that a picture bullet of the other document has in this one. */
	private bulletOf(id: string): string | undefined {
		const known = this.bullets.get(id);
		const written = elementWith(readPart(this.origin.pack, this.other), BULLET, id);
		if (known !== undefined || written === undefined) return known;
		const target = { pack: this.pack, path: this.path };
		const brought = bringRelations(target, { pack: this.origin.pack, path: this.other }, [written]);
		const [bullet] = brought.elements;
		if (bullet === undefined) return undefined;
		this.pack = brought.pack;
		const added = this.put(BULLET, bullet);
		this.bullets.set(id, added);
		return added;
	}
}

/** Elements of another document in lists of this one, which gets those that it lacks. */
export function bringLists(
	pack: OfficePackage,
	main: string,
	{
		origin,
		styles,
		elements,
	}: {
		readonly origin: OpenDocument;
		readonly styles: StyleBringer;
		readonly elements: readonly XmlElement[];
	},
): Brought {
	const other = relatedPart(origin.pack, origin.main, "numbering");
	if (other === undefined || !origin.pack.parts.has(other)) return { pack, elements };
	const lists = new ListBringer(ensurePart(pack, main, "numbering"), origin, other, styles);
	const listed = rebuilt(elements, (each) => {
		const isListed = each.name === "w:numId" && writtenValue(each) !== "0";
		return isListed ? withAttribute(each, "w:val", lists.idOf(writtenValue(each))) : each;
	});
	return { pack: lists.pack, elements: listed };
}
