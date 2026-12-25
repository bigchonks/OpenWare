import { WORD_TYPE } from "./new-document.ts";
import {
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { element, type XmlElement } from "./xml.ts";

/** The kinds of part whose root is named after them. */
type PartKind = "settings" | "styles" | "numbering" | "footnotes" | "endnotes" | "comments";

/** The path of a part, and the package that has it. */
interface HeldPart {
	readonly pack: OfficePackage;
	readonly path: string;
}

/** The path of the part of a kind that the document at `main` is related to, one with `root` where it has none yet. */
export function ensurePartWith(
	pack: OfficePackage,
	main: string,
	kind: PartKind | "commentsExtended",
	root: XmlElement,
): HeldPart {
	const known = relatedPart(pack, main, kind);
	if (known !== undefined && pack.parts.has(known)) return { pack, path: known };
	const path = `word/${kind}.xml`;
	const typed = withContentType(withPart(pack, path, root), path, `${WORD_TYPE}.${kind}+xml`);
	return { pack: relateParts(typed, main, kind, path).pack, path };
}

/**
 * The path of the part that holds the settings, the styles, the lists, the notes or the comments of the document at
 * `main`, in the package itself or, when that has none, in one with an empty part for them in that part's namespace.
 */
export function ensurePart(pack: OfficePackage, main: string, kind: PartKind): HeldPart {
	const namespace = readPart(pack, main).attributes["xmlns:w"];
	return ensurePartWith(pack, main, kind, element(`w:${kind}`, { "xmlns:w": namespace }));
}
