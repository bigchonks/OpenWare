import { relationshipIds } from "./copy-related.ts";
import { type OfficePackage, readPart, relationshipsOf, withoutRelationships } from "./package.ts";

/** The package without the relationships of `kinds` that the slide at `path` no longer uses. */
export function withoutUnusedRelationships(
	pack: OfficePackage,
	path: string,
	kinds: ReadonlySet<string>,
): OfficePackage {
	const used = relationshipIds(readPart(pack, path));
	const unused = relationshipsOf(pack, path).filter(
		({ id, kind }) => kinds.has(kind) && !used.has(id),
	);
	return withoutRelationships(pack, path, new Set(unused.map(({ id }) => id)));
}
