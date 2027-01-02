import {
	findPart,
	type OfficePackage,
	relatedPart,
	relateParts,
	relationshipsOf,
	withContentType,
	withPart,
} from "./package.ts";
import { childElements, element, textInside, withChildren, type XmlElement } from "./xml.ts";

/** A part that holds properties of the document as a whole, each in an element of its own. */
export interface PropertyPart {
	/** The last word of its relationship's type. */
	readonly kind: string;
	/** Where a document that has none gets it, and its content type. */
	readonly path: string;
	readonly type: string;
	/** Its root element while it is empty, with the namespaces that its properties need. */
	readonly root: XmlElement;
}

/** Properties by the names of their elements, such as dc:title. One that is "" is taken out. */
export type Properties = Readonly<Record<string, string>>;

/** A name without its prefix, which files choose for themselves. */
function localName(name: string): string {
	return name.slice(name.indexOf(":") + 1);
}

/** The path and the root element of the part, or undefined where the package has none that can be read. */
function findProperties(pack: OfficePackage, { kind, root }: PropertyPart) {
	for (const { kind: own, target } of relationshipsOf(pack, "")) {
		if (own !== kind) continue;
		try {
			const found = findPart(pack, target);
			if (found !== undefined && localName(found.name) === localName(root.name)) {
				return { path: target, root: found };
			}
		} catch {
			// A damaged part tells nothing, and the document opens without it.
		}
	}
	return undefined;
}

function isNamed(name: string) {
	return (child: XmlElement) => localName(child.name) === localName(name);
}

/** A property of the document as a whole, or "" where it has none. */
export function propertyIn(pack: OfficePackage, part: PropertyPart, name: string): string {
	const found = childElements(findProperties(pack, part)?.root).find(isNamed(name));
	return textInside(found).trim();
}

/** An element for a property that a part does not have yet. */
function newProperty(name: string): XmlElement {
	return element(name, name.startsWith("dcterms:") ? { "xsi:type": "dcterms:W3CDTF" } : {});
}

/** A root element with a property set or taken out, in the place that it has. */
function withProperty(
	root: XmlElement,
	part: PropertyPart,
	[name, value]: [string, string],
): XmlElement {
	const children = childElements(root);
	const at = children.findIndex(isNamed(name));
	const own = children[at];
	if (textInside(own).trim() === value) return root;
	const set = value === "" ? [] : [withChildren(own ?? newProperty(name), [value])];
	const place = at < 0 ? children.length : at;
	const attributes = { ...part.root.attributes, ...root.attributes };
	return { ...root, attributes, children: children.toSpliced(place, 1, ...set) };
}

/** The package with properties set, and all that the part has besides them. */
export function withPropertiesIn(
	pack: OfficePackage,
	part: PropertyPart,
	properties: Properties,
): OfficePackage {
	const found = findProperties(pack, part);
	const before = found?.root ?? part.root;
	const root = Object.entries(properties).reduce(
		(changed, each) => withProperty(changed, part, each),
		before,
	);
	if (root === before) return pack;
	if (found !== undefined) return withPart(pack, found.path, root);
	const held = withContentType(withPart(pack, part.path, root), part.path, part.type);
	const isRelated = relatedPart(pack, "", part.kind) === part.path;
	return isRelated ? held : relateParts(held, "", part.kind, part.path).pack;
}
