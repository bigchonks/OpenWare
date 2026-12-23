import {
	contentTypeOf,
	findPart,
	freePartPath,
	type OfficePackage,
	relationshipsOf,
	relationshipsPath,
	withContentType,
	withPart,
} from "./package.ts";
import { listSlide } from "./slide-list.ts";
import { childrenNamed, withChildren } from "./xml.ts";

/**
 * The kinds of part that a slide and its copy both use. Any other, such as its notes or a chart
 * with its data, belongs to the one slide, so the copy gets its own.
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

/** Adds a copy of the part at `source`, without its relationships, beside it. Gives its path too. */
function copyContent(
	pack: OfficePackage,
	source: string,
): { pack: OfficePackage; path: string } | undefined {
	const content = pack.parts.get(source);
	if (content === undefined) return undefined;
	const [, prefix = source, extension = ""] = /^(.*?)\d*(\.[^./]*)?$/.exec(source) ?? [];
	const path = freePartPath(pack, prefix, extension);
	const copied = withPart(pack, path, content);
	return { pack: withContentType(copied, path, contentTypeOf(pack, source)), path };
}

/** Gives the copy of the part at `source` its relationships, to the copies of the parts that have one. */
function copyRelationships(
	pack: OfficePackage,
	source: string,
	copies: ReadonlyMap<string, string>,
): OfficePackage {
	const root = findPart(pack, relationshipsPath(source));
	const copy = copies.get(source);
	if (root === undefined || copy === undefined) return pack;
	const targets = new Map(relationshipsOf(pack, source).map((each) => [each.id, each.target]));
	const copied = childrenNamed(root, "Relationship").map((each) => {
		const { attributes } = each;
		const target = targets.get(attributes.Id ?? "");
		if (attributes.TargetMode === "External" || target === undefined) return each;
		return { ...each, attributes: { ...attributes, Target: `/${copies.get(target) ?? target}` } };
	});
	return withPart(pack, relationshipsPath(copy), withChildren(root, copied));
}

/** Adds a copy of the slide part at `source` with the parts that belong to it. Gives its path too. */
function copySlide(start: OfficePackage, source: string): { pack: OfficePackage; path: string } {
	let pack = start;
	const copies = new Map<string, string>();
	for (const part of ownedParts(start, source)) {
		const copied = copyContent(pack, part);
		if (copied === undefined) continue;
		pack = copied.pack;
		copies.set(part, copied.path);
	}
	for (const part of copies.keys()) pack = copyRelationships(pack, part, copies);
	return { pack, path: copies.get(source) ?? source };
}

/** Copies the slides at `sources` so that the first copy is at `index`, counting from 0. Gives the copies' paths too, in order. */
export function copySlides(
	start: OfficePackage,
	sources: readonly string[],
	index: number,
): { pack: OfficePackage; paths: string[] } {
	let pack = start;
	const paths: string[] = [];
	for (const source of sources) {
		const copied = copySlide(pack, source);
		pack = listSlide(copied.pack, copied.path, index + paths.length);
		paths.push(copied.path);
	}
	return { pack, paths };
}
