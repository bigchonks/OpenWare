import { relationshipIds } from "./copy-related.ts";
import { findPart, type OfficePackage, readPart, relationshipsPath, withPart } from "./package.ts";
import { withoutUnusedParts } from "./remove-slides.ts";
import { withoutElements, type XmlElement } from "./xml.ts";

/** The package with `root` as the slide at `path`, without the relationships that only what it lost used, and the parts that only those led to. */
export function withSlideRoot(start: OfficePackage, path: string, root: XmlElement): OfficePackage {
	const pack = withPart(start, path, root);
	const relationships = findPart(pack, relationshipsPath(path));
	const used = relationshipIds(root);
	const unused = new Set([...relationshipIds(readPart(start, path))].filter((id) => !used.has(id)));
	if (relationships === undefined || unused.size === 0) return pack;
	const left = withoutElements(relationships, ({ attributes }) => unused.has(attributes.Id ?? ""));
	return withoutUnusedParts(withPart(pack, relationshipsPath(path), left), start);
}
