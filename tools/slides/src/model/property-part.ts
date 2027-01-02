import {
	findPart,
	type OfficePackage,
	relatedPart,
	relationshipTo,
	withContentType,
	withPart,
} from "./package.ts";
import {
	element,
	findChild,
	textInside,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** A part that tells of the package as a whole, as a package without one gets it. */
export interface PropertyPart {
	readonly path: string;
	readonly contentType: string;
	/** The type of the package's relationship to it. */
	readonly relationship: string;
	readonly root: XmlElement;
}

/** A property that such a part holds as an element with text. */
export interface Property {
	/** Its name with the usual prefix of its namespace, such as dc:title. */
	readonly name: string;
	readonly namespace: string;
}

/** The path of a package's part of a kind, and its root element, or undefined while it has none that can be read. */
function foundPart(pack: OfficePackage, { relationship }: PropertyPart) {
	const path = relatedPart(pack, "", relationship.split("/").at(-1) ?? "");
	if (path === undefined) return { path, root: undefined };
	try {
		return { path, root: findPart(pack, path) };
	} catch {
		// It is not well formed.
		return { path, root: undefined };
	}
}

/** The name that a property has in a part, whose file may give its namespace another prefix, or none. */
function nameIn({ attributes }: XmlElement, { name, namespace }: Property): string {
	const [usual = "", local = name] = name.includes(":") ? name.split(":") : ["", name];
	const declared = Object.entries(attributes)
		.filter(([key, value]) => value === namespace && /^xmlns(:|$)/.test(key))
		.map(([key]) => key.slice("xmlns:".length));
	const prefix = declared.includes(usual) ? usual : (declared[0] ?? usual);
	return prefix === "" ? local : `${prefix}:${local}`;
}

function valueIn(root: XmlElement, property: Property): string | undefined {
	const found = findChild(root, nameIn(root, property));
	return found && textInside(found);
}

/** What the package's part holds as a property, or an empty text where it holds nothing. */
export function readProperty(pack: OfficePackage, part: PropertyPart, property: Property): string {
	const { root } = foundPart(pack, part);
	return (root && valueIn(root, property))?.trim() ?? "";
}

/** A part's root element that declares the prefix of a property's name. */
function withPrefix(root: XmlElement, property: Property): XmlElement {
	const [prefix, local] = property.name.split(":");
	const isDeclared = Object.values(root.attributes).includes(property.namespace);
	if (local === undefined || isDeclared) return root;
	return withAttribute(root, `xmlns:${prefix}`, property.namespace);
}

/** A part's root element with a property set, in the place it had. */
function withValue(start: XmlElement, property: Property, value: string): XmlElement {
	const root = withPrefix(start, property);
	const name = nameIn(root, property);
	const own = findChild(root, name);
	const written = { ...(own ?? element(name)), children: value === "" ? [] : [value] };
	return withChildren(
		root,
		own === undefined
			? [...root.children, written]
			: root.children.map((each) => (each === own ? written : each)),
	);
}

/** The package with properties set in one of its parts, which it gets where it has none. What the part holds besides stays. The same package when nothing changes. */
export function withPropertyValues(
	pack: OfficePackage,
	part: PropertyPart,
	values: ReadonlyMap<Property, string>,
): OfficePackage {
	const { path: known, root } = foundPart(pack, part);
	const start = root ?? part.root;
	const changed = [...values].filter(
		([property, value]) => (valueIn(start, property) ?? "") !== value,
	);
	if (changed.length === 0) return pack;
	const path = known ?? part.path;
	const written = withPart(
		pack,
		path,
		changed.reduce((current, [property, value]) => withValue(current, property, value), start),
	);
	if (known !== undefined && root !== undefined) return written;
	const typed = withContentType(written, path, part.contentType);
	return relationshipTo(typed, "", { type: part.relationship, target: path, isExternal: false })
		.pack;
}
