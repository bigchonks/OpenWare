import {
	contentTypeOf,
	findPart,
	freePartPath,
	type OfficePackage,
	type Relationship,
	readPart,
	relationshipsOf,
	relationshipsPath,
	withContentType,
	withPart,
} from "./package.ts";
import {
	childrenNamed,
	withAttribute,
	withChildren,
	withoutElements,
	type XmlElement,
} from "./xml.ts";

/** The presentation that parts are copied from, as it was when they were copied. */
export interface PartOrigin {
	readonly pack: OfficePackage;
	/** Whether it is the presentation they are copied to, whose slides the links among them then lead to. */
	readonly isSame: boolean;
}

/**
 * The kinds of part that a part and its copy both use. Any other, such as a slide's notes or a chart
 * with its data, belongs to the one part, so the copy gets its own.
 */
const SHARED: ReadonlySet<string> = new Set([
	"slideLayout",
	"slideMaster",
	"notesMaster",
	"slide",
	"image",
	"audio",
	"video",
	"media",
	"hyperlink",
]);

/** A package that a part was added to, and where it is, or undefined where there is nothing to lead to. */
interface Placed {
	readonly pack: OfficePackage;
	readonly path: string | undefined;
}

/** The part at `path`, then those that belong to it, and to them, and so on. */
function ownedParts(pack: OfficePackage, path: string): Set<string> {
	const owned = new Set([path]);
	// A set goes on to the parts added while it is gone through.
	for (const owner of owned) {
		for (const { kind, target } of relationshipsOf(pack, owner)) {
			if (!SHARED.has(kind) && pack.parts.has(target)) owned.add(target);
		}
	}
	return owned;
}

/** Adds the part at `source` of `from`, without its relationships, under a free path like its own. */
function copyContent(pack: OfficePackage, from: OfficePackage, source: string): Placed {
	const content = from.parts.get(source);
	if (content === undefined) return { pack, path: undefined };
	const [, prefix = source, extension = ""] = /^(.*?)\d*(\.[^./]*)?$/.exec(source) ?? [];
	const path = freePartPath(pack, prefix, extension);
	const copied = withPart(pack, path, content);
	return { pack: withContentType(copied, path, contentTypeOf(from, source)), path };
}

/** The part that a copy shares with others: the one the package holds already, or a copy of it. A link leads to no slide of another presentation. */
function sharedPart(
	pack: OfficePackage,
	origin: PartOrigin,
	{ kind, target }: Relationship,
): Placed {
	if (kind === "slide") {
		return { pack, path: origin.isSame && pack.parts.has(target) ? target : undefined };
	}
	const content = origin.pack.parts.get(target);
	if (content === undefined || pack.parts.get(target) === content) return { pack, path: target };
	const known = [...pack.parts].find(([, each]) => each === content)?.[0];
	return known === undefined ? copyContent(pack, origin.pack, target) : { pack, path: known };
}

/** Finds or adds what the relationships of the part at `source` lead to from its copy, by their ids: the copies of the parts that have one, and else the shared parts. */
function placeTargets(
	start: OfficePackage,
	origin: PartOrigin,
	source: string,
	copies: ReadonlyMap<string, string>,
): { pack: OfficePackage; targets: Map<string, string | undefined> } {
	let pack = start;
	const targets = new Map<string, string | undefined>();
	for (const each of relationshipsOf(origin.pack, source)) {
		if (each.isExternal) continue;
		const path = copies.get(each.target);
		const placed = path === undefined ? sharedPart(pack, origin, each) : { pack, path };
		pack = placed.pack;
		targets.set(each.id, placed.path);
	}
	return { pack, targets };
}

/** The part at `path` without what uses one of the relationships `ids`, such as a link. */
function withoutUses(
	pack: OfficePackage,
	path: string,
	ids: ReadonlyMap<string, string | undefined>,
): OfficePackage {
	const isLost = ({ attributes }: XmlElement) => {
		const id = attributes["r:id"] ?? "";
		return ids.has(id) && ids.get(id) === undefined;
	};
	return withPart(pack, path, withoutElements(readPart(pack, path), isLost));
}

/** Gives the copy of the part at `source` its relationships. What used one that leads nowhere now goes with it. */
function copyRelationships(
	start: OfficePackage,
	origin: PartOrigin,
	source: string,
	copies: ReadonlyMap<string, string>,
): OfficePackage {
	const root = findPart(origin.pack, relationshipsPath(source));
	const copy = copies.get(source);
	if (root === undefined || copy === undefined) return start;
	const { pack, targets } = placeTargets(start, origin, source, copies);
	const copied = childrenNamed(root, "Relationship").flatMap((each) => {
		const { Id: id = "" } = each.attributes;
		const target = targets.get(id);
		if (target !== undefined) return [withAttribute(each, "Target", `/${target}`)];
		return targets.has(id) ? [] : [each];
	});
	const related = withPart(pack, relationshipsPath(copy), withChildren(root, copied));
	const isWhole = [...targets.values()].every((target) => target !== undefined);
	return isWhole ? related : withoutUses(related, copy, targets);
}

/** Adds a copy of the part at `source` of another package, or of this one, with the parts that belong to it. `substitutes` are the paths of parts to use in place of some that it shares, by the paths of those. */
export function copyPart(
	start: OfficePackage,
	origin: PartOrigin,
	source: string,
	substitutes: ReadonlyMap<string, string> = new Map(),
): { pack: OfficePackage; path: string } {
	let pack = start;
	const copies = new Map(substitutes);
	const owned = ownedParts(origin.pack, source);
	for (const part of owned) {
		const copied = copyContent(pack, origin.pack, part);
		pack = copied.pack;
		if (copied.path !== undefined) copies.set(part, copied.path);
	}
	for (const part of owned) pack = copyRelationships(pack, origin, part, copies);
	return { pack, path: copies.get(source) ?? source };
}

/** Adds what a relationship leads to: a copy for a part that belongs to the one place, and else the shared part. */
export function copyTarget(
	pack: OfficePackage,
	origin: PartOrigin,
	relationship: Relationship,
): Placed {
	const { kind, target, isExternal } = relationship;
	if (isExternal) return { pack, path: target };
	if (SHARED.has(kind)) return sharedPart(pack, origin, relationship);
	return origin.pack.parts.has(target) ? copyPart(pack, origin, target) : { pack, path: undefined };
}
