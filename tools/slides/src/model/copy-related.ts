import { copyTarget, type PartOrigin } from "./copy-parts.ts";
import {
	addRelationship,
	type OfficePackage,
	type Relationship,
	readPart,
	relationshipsOf,
	withPart,
} from "./package.ts";
import { childElements, withChildren, withoutElements, type XmlElement } from "./xml.ts";

/** The slide that elements were copied from. */
export interface ElementOrigin extends PartOrigin {
	/** The path of its part. */
	readonly path: string;
}

/** The attributes of an element that name relationships of its part, such as r:embed. */
function relationshipAttributes({ attributes }: XmlElement): [name: string, id: string][] {
	return Object.entries(attributes).filter(([name, id]) => name.startsWith("r:") && id !== "");
}

/** The ids of the relationships that an element and those inside it use. */
export function relationshipIds(parent: XmlElement): Set<string> {
	const own = relationshipAttributes(parent).map(([, id]) => id);
	const inside = childElements(parent).flatMap((each) => [...relationshipIds(each)]);
	return new Set([...own, ...inside]);
}

/** An element, and those inside it, using the relationships that `ids` gives in place of their own. */
function withRelationshipIds(parent: XmlElement, ids: ReadonlyMap<string, string>): XmlElement {
	const own = relationshipAttributes(parent).map(([name, id]) => [name, ids.get(id) ?? id]);
	const children = parent.children.map((node) =>
		typeof node === "string" ? node : withRelationshipIds(node, ids),
	);
	const attributes = { ...parent.attributes, ...Object.fromEntries(own) };
	return { ...withChildren(parent, children), attributes };
}

/** Gives the part at `path` a relationship to what one of the slide copied from leads to, unless it has that already. Its id is undefined where there is nothing to lead to. */
function relate(
	start: OfficePackage,
	path: string,
	origin: ElementOrigin,
	relationship: Relationship,
): { pack: OfficePackage; id: string | undefined } {
	const { pack, path: target } = copyTarget(start, origin, relationship);
	if (target === undefined) return { pack, id: undefined };
	const { type, isExternal } = relationship;
	const known = relationshipsOf(pack, path).find(
		(each) => each.type === type && each.target === target && each.isExternal === isExternal,
	);
	if (known !== undefined) return { pack, id: known.id };
	return addRelationship(pack, path, { type, target, isExternal });
}

/** The package with the prefixes that the slide copied from declares, declared by the part at `path` too. */
function withPrefixes(pack: OfficePackage, path: string, origin: ElementOrigin): OfficePackage {
	const root = readPart(pack, path);
	const declared = Object.entries(readPart(origin.pack, origin.path).attributes);
	const missing = declared.filter(
		([name]) => name.startsWith("xmlns:") && root.attributes[name] === undefined,
	);
	if (missing.length === 0) return pack;
	const attributes = { ...root.attributes, ...Object.fromEntries(missing) };
	return withPart(pack, path, { ...root, attributes });
}

/** Makes elements copied from a slide ready for the slide at `path`, which gets relationships to the pictures, links and other parts that they use. */
export function copyRelated(
	start: OfficePackage,
	path: string,
	origin: ElementOrigin,
	elements: readonly XmlElement[],
): { pack: OfficePackage; elements: XmlElement[] } {
	let pack = withPrefixes(start, path, origin);
	const relationships = new Map(
		relationshipsOf(origin.pack, origin.path).map((each) => [each.id, each]),
	);
	const ids = new Map<string, string>();
	const lost = new Set<string>();
	for (const used of new Set(elements.flatMap((each) => [...relationshipIds(each)]))) {
		const relationship = relationships.get(used);
		const related =
			relationship === undefined ? undefined : relate(pack, path, origin, relationship);
		pack = related?.pack ?? pack;
		if (related?.id === undefined) lost.add(used);
		else ids.set(used, related.id);
	}
	const isLost = (each: XmlElement) => relationshipAttributes(each).some(([, id]) => lost.has(id));
	const copied = elements.map((each) => withRelationshipIds(withoutElements(each, isLost), ids));
	return { pack, elements: copied };
}
