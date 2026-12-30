import { ADDED_PARTS, addedPath, emptyPart } from "./ensure-part.ts";
import { findPart, type OfficePackage, relatedPart, withPart } from "./package.ts";

/** The kinds of part that a document may get but has not yet. */
function missingKinds(pack: OfficePackage, main: string) {
	return ADDED_PARTS.filter((kind) => relatedPart(pack, main, kind) === undefined);
}

/**
 * The package with an empty part, which nothing leads to, for each kind that its document lacks.
 * Two people who each add the first comment, note or list then add to the same part, and what they
 * add comes together.
 */
export function withCommonParts(pack: OfficePackage, main: string): OfficePackage {
	return missingKinds(pack, main).reduce((filled, kind) => {
		const path = addedPath(kind);
		return filled.parts.has(path) ? filled : withPart(filled, path, emptyPart(filled, main, kind));
	}, pack);
}

/** The package without the empty parts that nothing leads to. */
export function withoutCommonParts(pack: OfficePackage, main: string): OfficePackage {
	const parts = new Map(pack.parts);
	for (const path of missingKinds(pack, main).map(addedPath)) {
		if (findPart(pack, path)?.children.length === 0) parts.delete(path);
	}
	return parts.size === pack.parts.size ? pack : { parts };
}
