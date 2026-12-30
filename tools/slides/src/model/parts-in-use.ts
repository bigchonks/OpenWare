import { listMaster } from "./change-masters.ts";
import {
	contentTypeOf,
	type OfficePackage,
	type Relationship,
	relationshipsOf,
	relationshipsPath,
	withContentType,
	withPart,
} from "./package.ts";
import { withoutLinks } from "./remove-slides.ts";

/** Adds the part at `path` as `source` has it, with its relationships and content type. */
function takePart(start: OfficePackage, source: OfficePackage, path: string): OfficePackage {
	let pack = start;
	for (const each of [path, relationshipsPath(path)]) {
		const content = source.parts.get(each);
		if (content !== undefined) pack = withPart(pack, each, content);
	}
	const type = contentTypeOf(source, path);
	return contentTypeOf(pack, path) === type ? pack : withContentType(pack, path, type);
}

/** The package with what a relationship of the part at `owner` leads to, taken from `source`. A slide that was deleted stays so, and the relationship goes. */
function withTarget(
	pack: OfficePackage,
	source: OfficePackage,
	owner: string,
	{ kind, target }: Relationship,
): OfficePackage {
	if (kind === "slide") return withoutLinks(pack, owner, new Set([target]));
	const taken = takePart(pack, source, target);
	return kind === "slideMaster" ? listMaster(taken, target) : taken;
}

/**
 * A merged package with every part that is in use. One person may have taken out a part, such as
 * the picture of a slide they deleted, that another began to use at the same moment. It comes from
 * the first of `sources` that has it. What none of them has was missing before.
 */
export function withPartsInUse(
	start: OfficePackage,
	sources: readonly OfficePackage[],
): OfficePackage {
	let pack = start;
	const used = new Set([""]);
	// A set goes on to the parts added while it is gone through.
	for (const owner of used) {
		for (const relationship of relationshipsOf(pack, owner)) {
			const { target, isExternal } = relationship;
			const source = isExternal ? undefined : sources.find(({ parts }) => parts.has(target));
			if (source !== undefined && !pack.parts.has(target))
				pack = withTarget(pack, source, owner, relationship);
			if (pack.parts.has(target)) used.add(target);
		}
	}
	return pack;
}
