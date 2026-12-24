import {
	findPart,
	type OfficePackage,
	relationshipsOf,
	relationshipsPath,
	withoutParts,
	withPart,
} from "./package.ts";
import { mainPart } from "./presentation.ts";
import { slideEntries } from "./slide-list.ts";
import { withoutElements, type XmlElement } from "./xml.ts";

type Matches = (element: XmlElement) => boolean;

/** The parts that relationships lead to from the package itself, step by step. */
function reachableParts(pack: OfficePackage): Set<string> {
	const reached = new Set([""]);
	// A set goes on to the parts added while it is gone through.
	for (const source of reached) {
		for (const { target } of relationshipsOf(pack, source)) {
			if (pack.parts.has(target)) reached.add(target);
		}
	}
	return reached;
}

/** The package without the parts that relationships led to in `before` and no longer do. */
export function withoutUnusedParts(pack: OfficePackage, before: OfficePackage): OfficePackage {
	const left = reachableParts(pack);
	const unused = [...reachableParts(before)].filter((path) => !left.has(path));
	return withoutParts(pack, new Set(unused));
}

function withoutElementsIn(pack: OfficePackage, path: string, matches: Matches): OfficePackage {
	const root = findPart(pack, path);
	return root === undefined ? pack : withPart(pack, path, withoutElements(root, matches));
}

/** The package without the relationships from the part at `source` to the parts at `paths`, such as slides, and without what uses them there, such as a link. */
export function withoutLinks(
	pack: OfficePackage,
	source: string,
	paths: ReadonlySet<string>,
): OfficePackage {
	const links = relationshipsOf(pack, source).filter((each) => paths.has(each.target));
	if (links.length === 0) return pack;
	const ids = new Set(links.map((each) => each.id));
	const unlinked = withoutElementsIn(pack, source, ({ attributes }) =>
		ids.has(attributes["r:id"] ?? ""),
	);
	return withoutElementsIn(unlinked, relationshipsPath(source), ({ attributes }) =>
		ids.has(attributes.Id ?? ""),
	);
}

/** The package without the slides at `paths` in the lists of its sections, which name them by id. */
function withoutSectionSlides(pack: OfficePackage, paths: ReadonlySet<string>): OfficePackage {
	const removed = slideEntries(pack).filter((each) => paths.has(each.path));
	const ids = new Set(removed.map((each) => each.entry.attributes.id));
	return withoutElementsIn(
		pack,
		mainPart(pack),
		({ name, attributes }) => name === "p14:sldId" && ids.has(attributes.id),
	);
}

/** The package without the slides at `paths`, the links to them, and the parts that only they used. */
export function removeSlides(start: OfficePackage, paths: ReadonlySet<string>): OfficePackage {
	const used = reachableParts(start);
	let pack = withoutSectionSlides(start, paths);
	for (const source of used) {
		if (!paths.has(source)) pack = withoutLinks(pack, source, paths);
	}
	return withoutUnusedParts(pack, start);
}
